import { runTaskMutation } from "./task-mutation-guard";
import { createSettingsSaver } from "@/features/reminders/settings-save";
import { getSchedulingOverview, subscribeSchedulingChanges, notificationQueueStatus } from '@/features/reminders/notification-service';
import { actionScreens, canLeaveAfterAction } from "@/features/reminders/action-navigation";
import { notificationOperations } from '@/features/reminders/operation-monitor';
import { projectReminder, schedulingIdentity } from '@/features/reminders/reminder-state';
import { permissionForReminderSave } from "@/features/reminders/notification-permission";
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
} from "react";
import { useSQLiteContext } from "expo-sqlite";
import { Alert, AppState, Text, View, Pressable } from "react-native";
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  setTaskStatus,
  updateTask,
} from "./task-repository";
import { Task, TaskInput, TaskStatus } from "./task-model";
import { prepareTaskInput, reminderRequiresReschedule } from "./task-utils";
import {
  getReminder,
  listReminders,
  saveReminder,
  history,
} from "@/features/reminders/reminder-repository";
import {
  getNotificationPermission,
  requestNotificationPermission,
  cancelReminder,
  completeReminderOccurrence,
  processReminderActionInApp,
  completeAssistantOccurrence,
  processReminderNotificationResponse,
  reconcileReminders,
  scheduleReminder,
  snoozeReminder,
  verifyScheduledNotification,
} from "@/features/reminders/notification-service";
import { settleNativeNotification } from "@/features/reminders/native-notification-timeout";
import {
  getFollowupSettings,
  listOccurrences,
  saveFollowupSettings,
} from "@/features/reminders/followup-repository";
import {
  defaultFollowupSettings,
  FollowupSettings,
} from "@/features/reminders/followup-policy";
import type {
  Reminder,
  ReminderInput,
} from "@/features/reminders/reminder-model";
import type { NotificationActionResult } from "@/features/reminders/notification-action-processor";
import * as Notifications from "expo-notifications";
import { router, usePathname } from "expo-router";

type CreationScheduling = "pending" | "scheduled" | "unverified" | "failed" | "disabled";
type TaskContextValue = {
  creationScheduling: Record<string,CreationScheduling>;
  tasks: Task[];
  error: string | null;
  loadState: "loading" | "loaded" | "empty" | "error";
  retryLoad: () => void;
  reminders: Record<string, Reminder>;
  followupSettings: FollowupSettings;
  settingsSchedulingStatus: string;
  updateFollowupSettings: (settings: FollowupSettings) => Promise<void>;
  saveTask: (
    input: TaskInput,
    id?: string,
    reminder?: ReminderInput | null,
    newTaskId?: string,
    options?: {backgroundScheduling?: boolean; expectedRevision?: number},
  ) => Promise<{ taskId: string; reminderScheduled: boolean | null; schedulingPending?: boolean; operationId?: string }>;
  changeStatus: (
    id: string,
    status: TaskStatus,
    occurrenceKey?: string,
    assistantRequest?: boolean,
    expectedRevision?: number,
  ) => Promise<void>;
  removeTask: (id: string, expectedRevision?: number) => Promise<void>;
  snooze: (taskId: string, option: "15m" | "1h" | "tomorrow", occurrenceKey?: string, expectedRevision?: number, until?: string) => Promise<void>;
  actOnReminder: (
    taskId: string,
    action: "done" | "snooze15" | "stillPending",
    occurrenceKey?: string,
  ) => Promise<NotificationActionResult>;
};

const TaskContext = createContext<TaskContextValue | null>(null);

// Hermes in Expo Go does not provide crypto.randomUUID(). IDs are local, not secrets.
function createTaskId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (character) => {
      const random = Math.floor(Math.random() * 16);
      const value = character === "x" ? random : (random & 0x3) | 0x8;
      return value.toString(16);
    },
  );
}

export function TaskProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const pathname = usePathname();
  const currentPath = useRef(pathname); currentPath.current = pathname;
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  useEffect(() => { if (!actionNotice) return; const timer = setTimeout(() => setActionNotice(null), 6000); return () => clearTimeout(timer); }, [actionNotice]);
  const [creationScheduling,setCreationScheduling]=useState<Record<string,CreationScheduling>>({});
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reminders, setReminders] = useState<Record<string, Reminder>>({});
  const [followupSettings, setFollowupSettings] = useState<FollowupSettings>(
    defaultFollowupSettings,
  );
  const [error, setError] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "empty" | "error">("loading");
  const verifiedSchedules = useRef<Record<string,{identity:string;reminder:Reminder}>>({});
  const saveSequence = useRef(0);
  const generation = useRef(0);
  const settingsVersion = useRef(0);
  const [settingsSchedulingStatus, setSettingsSchedulingStatus] = useState("");
  const mounted = useRef(true);
  const refresh = useCallback(async () => {
    const version = ++generation.current;
    const settingsAtStart = settingsVersion.current;
    const current = () => mounted.current && generation.current === version;
    let nextTasks: Task[];
    try {
      nextTasks = await listTasks(db);
      if (current()) {
        setTasks(nextTasks);
        setError(null);
        setLoadState(nextTasks.length ? "loaded" : "empty");
      }
    } catch (cause) {
      if (current()) {
        setLoadState("error");
        setError("Your tasks could not be loaded. Retry loading; your saved data has not been changed.");
        console.warn("Task hydration failed", __DEV__ ? cause : "Storage unavailable");
      }
      throw cause;
    }
    // Persisted projections and optional native metadata never gate task visibility.
    void (async () => {
      const [occurrences, savedReminders, settings] = await Promise.all([
        listOccurrences(db), listReminders(db), getFollowupSettings(db),
      ]);
      const identities:Record<string,string>={};
      const projected:Record<string,Reminder> = Object.fromEntries(savedReminders.map(item => {
        const projection=projectReminder(item,occurrences.find(o=>o.reminderId===item.id&&o.key===item.occurrenceKey));
        const identity=schedulingIdentity(projection,nextTasks.find(t=>t.id===item.taskId),settings);identities[item.taskId]=identity;
        const cached=verifiedSchedules.current[item.taskId];
        const previous=cached?.identity===identity?cached.reminder:null;
        return [item.taskId,{...projection,nextNotificationAt:previous?.nextNotificationAt??null,nextNotificationKind:previous?.nextNotificationKind??null,
          notificationRefreshing:!!previous&&!notificationQueueStatus().lastError,notificationVerifiedAt:previous?.notificationVerifiedAt,notificationVerification:previous?'stale' as const:'unverified' as const,
          notificationReason:previous?'Rechecking notification scheduling.':'Native scheduling has not been verified.'}];
      }));
      if (!current()) return;
      setReminders(projected);
      if (settingsVersion.current === settingsAtStart) setFollowupSettings(settings);
      const overview = await getSchedulingOverview(db).catch(() => null);
      if (!current()) return;
      setReminders(Object.fromEntries(Object.entries(projected).map(([id, item]) => {
        const saved = overview?.tasks.find(t => t.taskId === id);
        const proof=overview?.verification?.[id];
        const matchesTask=proof && proof.taskRevision===nextTasks.find(t=>t.id===id)?.revision && proof.reminder.id===item.id;
        const base=matchesTask?proof.reminder:item;
        const verified=!!saved&&(saved.occurrenceKey??null)===(base.occurrenceKey??null)&&(!proof||!!matchesTask);
        const next:Reminder = { ...base, notificationRefreshing:false, notificationVerification: verified ? 'verified' : item.notificationVerification,
          notificationVerifiedAt:verified?(proof?.verifiedAt??new Date().toISOString()):item.notificationVerifiedAt,
          nextNotificationAt: verified ? saved?.next?.at ?? null : item.nextNotificationAt,
          nextNotificationKind: verified ? saved?.next?.kind ?? null : item.nextNotificationKind,
          notificationReason: verified ? saved?.reason : 'Current scheduling is unverified. Retry in Settings.' };
        if(verified)verifiedSchedules.current[id]={identity:proof?.identity??identities[id],reminder:next};
        return [id,next];
      })));
    })().catch(cause => { if (current()) console.warn("Task scheduling details could not be loaded", __DEV__ ? cause : "Scheduling unavailable"); });
    return nextTasks;
  }, [db]);

  const loadAndReconcile = useCallback((reason:'startup'|'foreground'|'notification'|'retry'='startup') => {
    // A native stall cannot prevent this independent SQLite read or a retry.
    void refresh().then(loaded => {
      if (mounted.current) void reconcileReminders(db, loaded,reason).catch(() => undefined);
    }).catch(() => undefined);
  }, [db, refresh]);
  const retryLoad = useCallback(() => {
    setLoadState("loading");
    setError(null);
    loadAndReconcile('retry');
  }, [loadAndReconcile]);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeSchedulingChanges(() => {
      // Called on actual settlement, including settlement after the UI timeout.
      const queue = notificationQueueStatus();
      setSettingsSchedulingStatus(queue.pendingMutations ? "Notification update pending." : queue.lastError ? "Notification update failed; retry reconciliation." : "Notification work settled. Review the current scheduling status.");
      void refresh().catch(() => undefined);
    });
    loadAndReconcile();
    return () => { mounted.current = false; generation.current++; unsubscribe(); };
  }, [loadAndReconcile, refresh]);

  useEffect(() => {
    let previous=AppState.currentState??'active',wasBackground=previous==='background';
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='background')wasBackground=true;
      if(state==='active'&&previous!=='active'){
        if(wasBackground)loadAndReconcile('foreground');
        else void refresh().catch(()=>undefined); // Permission/alert return needs a read, not a full mutation pass.
        wasBackground=false;
      }
      previous=state;
    });
    return ()=>subscription.remove();
  },[loadAndReconcile,refresh]);

  useEffect(() => {
    const inFlight = new Set<string>();
    let cancelled = false;
    const handle = async (event: Notifications.NotificationResponse | null) => {
      if (!event) return;
      const requestKey = `${event.notification.request.identifier}:${event.actionIdentifier}`;
      if (inFlight.has(requestKey)) return;
      inFlight.add(requestKey);
      try {
        const result = await processReminderNotificationResponse(db, event);
        if (cancelled) return;
        if (!result) {
          const taskId = event.notification.request.content.data?.taskId;
          if (typeof taskId === "string") router.push(`/tasks/${taskId}`);
          return;
        }
        // Actual native settlement already requests the shared refresh.
        if (cancelled) return;
        const taskId = event.notification.request.content.data?.taskId;
        if (result.status === "processed" && (result.scheduled !== false || result.noScheduleRequired)) {
          const leave = canLeaveAfterAction(result.status, result.noScheduleRequired ? undefined : result.scheduled, currentPath.current, typeof taskId === 'string' ? taskId : undefined, actionScreens());
          if (leave) {
            router.dismissAll();
            router.replace('/(tabs)');
          }
          // Native form sheets cover root-level notices. Preserve their input and
          // give visible feedback without dismissing an unrelated or edited form.
          if (!leave && currentPath.current.startsWith('/tasks/')) Alert.alert("Reminder updated", result.message + "\nYour open form has been kept.");
          else setActionNotice(result.message);
        } else Alert.alert("Reminder status", result.message);

      } catch {
        if (!cancelled)
          Alert.alert(
            "Reminder not updated",
            "The action could not be saved. Open LifePilot and try again. No success has been recorded.",
          );
      } finally {
        inFlight.delete(requestKey);
      }
    };
    const received = Notifications.addNotificationReceivedListener(() => {
      loadAndReconcile('notification');
    });
    // Both paths feed the same durable processor; SQLite, not JS listener lifetime, is authoritative.
    void Notifications.getLastNotificationResponseAsync()
      .then(handle)
      .catch(() => {
        if (!cancelled)
          Alert.alert(
            "Reminder not updated",
            "The notification action could not be loaded. Reopen the task to review its reminder.",
          );
      });
    const response = Notifications.addNotificationResponseReceivedListener(
      (event) => {
        void handle(event);
      },
    );
    return () => {
      cancelled = true;
      response.remove();
      received.remove();
    };
  }, [db, refresh, loadAndReconcile]);

  const saveTaskUnlocked = useCallback(
    async (
      input: TaskInput,
      id?: string,
      reminderInput?: ReminderInput | null,
      newTaskId?: string,
      options?: {backgroundScheduling?: boolean; expectedRevision?: number},
    ) => {
      const cleanInput = prepareTaskInput(input);
      const timestamp = new Date().toISOString();
      const taskId = id ?? newTaskId ?? createTaskId();
      const saveId=`save-${Date.now()}-${++saveSequence.current}`;
      // New-reminder UI acknowledges both durable records, independently of native latency.
      // Editing retains the existing cancel-before-replace path and its scheduling safeguards.
      if (!id && options?.backgroundScheduling) {
        let savedReminder:Reminder|null=null, created=false;
        await notificationOperations.run(`${saveId}.sqlite.persist`,()=>db.withExclusiveTransactionAsync(async tx=>{
          if(!await getTask(tx,taskId)){
            await createTask(tx,taskId,cleanInput,timestamp);
            savedReminder=reminderInput?await saveReminder(tx,taskId,reminderInput):null;
            created=true;
          }else savedReminder=await getReminder(tx,taskId);
          if(!await getTask(tx,taskId)||(reminderInput&&!savedReminder))throw new Error('The reminder could not be verified after saving.');
        }));
        await notificationOperations.run(`${saveId}.sqlite.hydrate`,refresh);
        const publishScheduling=(status:CreationScheduling)=>{if(mounted.current)setCreationScheduling(previous=>({...previous,[taskId]:status}));};
        if(savedReminder&&created)publishScheduling('pending');
        if(mounted.current)setActionNotice(savedReminder?'Reminder saved · Notification scheduling pending':'Task saved.');
        if (created && savedReminder) {
          const target:Reminder=savedReminder;
          void (async()=>{
            let queued=false;
            try {
              const permission=await notificationOperations.run(`${saveId}.permission`,()=>permissionForReminderSave(getNotificationPermission,requestNotificationPermission));
              if(!permission){publishScheduling('disabled');if(mounted.current)setActionNotice('Reminder saved. Notifications are disabled; enable them in Settings.');return;}
              queued=true;
              const scheduled=await notificationOperations.run(`${saveId}.scheduleAndVerify`,()=>scheduleReminder(db,target,{...cleanInput,id:taskId} as Task,new Date(),false,saveId));
              publishScheduling(scheduled===true?'scheduled':scheduled===undefined?'unverified':'failed');
              if(mounted.current)setActionNotice(scheduled===true?'Reminder saved · Notification scheduled':scheduled===undefined?'Reminder saved · Notification scheduling is still pending.':'Reminder saved · Notification scheduling failed or could not be verified. Retry reconciliation in Settings.');
            }catch{publishScheduling('failed');if(mounted.current)setActionNotice('Reminder saved · Notification scheduling failed. Retry reconciliation in Settings.');}
            finally {if(!queued)await refresh().catch(()=>undefined);}
          })();
        }
        return {taskId,reminderScheduled:null,schedulingPending:!!savedReminder,operationId:saveId};
      }
      const existing = await getTask(db, taskId);
      if (id && !existing)
        throw new Error("This task no longer exists. No changes were made.");
      if (!id && existing) {
        const refreshed = await refresh();
        if (!refreshed.some((task) => task.id === taskId))
          throw new Error(
            "The saved task did not appear in the refreshed task list.",
          );
        return {
          taskId: existing.id,
          reminderScheduled: await verifyScheduledNotification(
            await getReminder(db, taskId),
            db,
          ),
        };
      }
      const oldReminder = await getReminder(db, taskId);
      const oldTask = id ? await getTask(db, taskId) : null;
      if (id) await updateTask(db, id, cleanInput, timestamp, options?.expectedRevision);
      else await createTask(db, taskId, cleanInput, timestamp);
      await refresh(); // Publish the persisted edit even when native work is pending.
      let reminderScheduled: boolean | null = reminderInput ? false : null;
      if (reminderInput !== undefined) {
        if (
          oldTask &&
          oldReminder &&
          reminderRequiresReschedule(
            oldTask,
            cleanInput,
            oldReminder,
            reminderInput,
          )
        )
          { await cancelReminder(db, oldReminder);
            await db.runAsync('UPDATE reminders SET occurrence_key = NULL, policy_generation = policy_generation + 1 WHERE id = ?', oldReminder.id);
          }
        else if (
          oldReminder &&
          !oldTask &&
          reminderRequiresReschedule(
            { ...cleanInput, id: taskId } as Task,
            cleanInput,
            oldReminder,
            reminderInput,
          )
        )
          { await cancelReminder(db, oldReminder);
            await db.runAsync('UPDATE reminders SET occurrence_key = NULL, policy_generation = policy_generation + 1 WHERE id = ?', oldReminder.id);
          }
        const reminder = await saveReminder(db, taskId, reminderInput);
        if (reminder && reminderInput) {
          try {
            await permissionForReminderSave(
              getNotificationPermission,
              requestNotificationPermission,
            );
            await scheduleReminder(db, reminder, {
              ...cleanInput,
              id: taskId,
            } as Task);
          } catch {
            reminderScheduled = false;
          }
          const saved = await getReminder(db, taskId);
          try {
            reminderScheduled = await settleNativeNotification(
              verifyScheduledNotification(saved, db),
              false,
            );
          } catch {
            reminderScheduled = false;
          }
        }
      }
      const persisted = await getTask(db, taskId);
      if (!persisted)
        throw new Error("The task could not be verified after saving.");
      const refreshed = await refresh();
      if (!refreshed.some((task) => task.id === taskId))
        throw new Error(
          "The saved task did not appear in the refreshed task list.",
        );
      return { taskId, reminderScheduled };
    },
    [db, reminders, refresh],
  );

  const changeStatusUnlocked = useCallback(
    async (
      id: string,
      status: TaskStatus,
      occurrenceKey?: string,
      assistantRequest = false,
      expectedRevision?: number,
    ) => {
      if(expectedRevision!==undefined && (await getTask(db,id))?.revision!==expectedRevision)throw new Error('This task changed since the proposal. Please request the change again.');
      const reminder = await getReminder(db, id);
      if(occurrenceKey && reminder?.recurrence !== 'once' && reminder?.occurrenceKey !== occurrenceKey)throw new Error('This occurrence changed. Reopen the task before completing it.');
      const timestamp = new Date().toISOString();
      if (
        assistantRequest &&
        status === "completed" &&
        (occurrenceKey || (reminder && reminder.recurrence !== "once"))
      ) {
        if (!occurrenceKey || !reminder || reminder.recurrence === "once")
          throw new Error(
            "The recurring occurrence changed. Please request completion again.",
          );
        await completeAssistantOccurrence(db, id, occurrenceKey, expectedRevision);
        return;
      }
      if (
        status === "completed" &&
        reminder?.occurrenceKey &&
        reminder.recurrence !== "once"
      ) {
        await completeReminderOccurrence(db, reminder, timestamp);
        return;
      }
      await setTaskStatus(db, id, status, timestamp, expectedRevision);
      await refresh();
      if (reminder) {
        if (status === "completed" && reminder.recurrence === "once")
          await cancelReminder(db, reminder);
        else {
          const task = (await listTasks(db)).find((item) => item.id === id);
          if (task) await scheduleReminder(db, reminder, task);
        }
        await history(
          db,
          reminder.id,
          status === "completed" ? "completed" : "reopened",
        );
      }
      await refresh();
    },
    [db, refresh],
  );

  const removeTaskUnlocked = useCallback(
    async (id: string, expectedRevision?: number) => {
      if(expectedRevision!==undefined && (await getTask(db,id))?.revision!==expectedRevision)throw new Error('This task changed since the proposal. Please request the change again.');
      await cancelReminder(db, await getReminder(db, id));
      await deleteTask(db, id, new Date().toISOString(), expectedRevision);
      await refresh();
    },
    [db, refresh],
  );

  const snoozeUnlocked = useCallback(
    async (taskId: string, option: "15m" | "1h" | "tomorrow", occurrenceKey?: string, expectedRevision?: number, until?: string) => {
      const reminder = await getReminder(db, taskId);
      const task = (await listTasks(db)).find((item) => item.id === taskId);
      if(expectedRevision!==undefined && task?.revision!==expectedRevision)throw new Error('This task changed since the proposal. Please request the change again.');
      if (occurrenceKey && (reminder?.occurrenceKey ?? task?.dueAt) !== occurrenceKey) throw new Error('This occurrence has changed. Reopen the task.');
      if (!reminder || !task || !await snoozeReminder(db, task, reminder, option, new Date(), until)) throw new Error('The snooze notification could not be verified. Please try again.');
    },
    [db, tasks, refresh],
  );

  const actOnReminderUnlocked = useCallback(
    async (taskId: string, action: "done" | "snooze15" | "stillPending", occurrenceKey?: string) => {
      const result = await processReminderActionInApp(db, taskId, action, new Date(), occurrenceKey);
      return result;
    },
    [db, refresh],
  );

  const settingsSaver = useMemo(() => createSettingsSaver(
    settings => saveFollowupSettings(db, settings),
    settings => { settingsVersion.current++; if (mounted.current) setFollowupSettings(settings); },
    () => reconcileReminders(db, [],'settings'),
    message => { if (mounted.current) setSettingsSchedulingStatus(message); },
  ), [db]);
  const updateFollowupSettings = useCallback(async (settings: FollowupSettings) => {
    settingsVersion.current++;
    await settingsSaver({ ...settings, quietHours: { ...settings.quietHours, timezone: "device" } });
  }, [settingsSaver]);

  const saveTask=useCallback<TaskContextValue['saveTask']>((input,id,reminder,newTaskId,options)=>{
    const key=id??newTaskId??createTaskId();
    return runTaskMutation(db,key,()=>saveTaskUnlocked(input,id,reminder,key,options));
  },[db,saveTaskUnlocked]);
  const changeStatus=useCallback<TaskContextValue['changeStatus']>((id,status,occurrenceKey,assistantRequest,expectedRevision)=>{
    // Bind the visible occurrence before waiting, so two queued taps cannot consume tomorrow.
    const key=occurrenceKey??(status==='completed'&&reminders[id]?.recurrence!=='once'?reminders[id]?.occurrenceKey??undefined:undefined);
    return runTaskMutation(db,id,()=>changeStatusUnlocked(id,status,key,assistantRequest,expectedRevision));
  },[db,changeStatusUnlocked,reminders]);
  const removeTask=useCallback<TaskContextValue['removeTask']>((id,...args)=>runTaskMutation(db,id,()=>removeTaskUnlocked(id,...args)),[db,removeTaskUnlocked]);
  const snooze=useCallback<TaskContextValue['snooze']>((id,...args)=>runTaskMutation(db,id,()=>snoozeUnlocked(id,...args)),[db,snoozeUnlocked]);
  const actOnReminder=useCallback<TaskContextValue['actOnReminder']>((id,...args)=>runTaskMutation(db,id,()=>actOnReminderUnlocked(id,...args)),[db,actOnReminderUnlocked]);

  const value = useMemo(
    () => ({
      creationScheduling,
      tasks,
      reminders,
      followupSettings,
      settingsSchedulingStatus,
      updateFollowupSettings,
      error,
      loadState,
      retryLoad,
      saveTask,
      changeStatus,
      removeTask,
      snooze,
      actOnReminder,
    }),
    [
      creationScheduling,
      tasks,
      reminders,
      followupSettings,
      settingsSchedulingStatus,
      updateFollowupSettings,
      error,
      loadState,
      retryLoad,
      saveTask,
      changeStatus,
      removeTask,
      snooze,
      actOnReminder,
    ],
  );
  return <TaskContext.Provider value={value}>{children}{actionNotice ? <View pointerEvents="box-none" style={{ position: 'absolute', top: 60, left: 16, right: 16, zIndex: 1000 }}><Pressable testID="notification-action-notice" accessibilityRole="alert" onPress={() => setActionNotice(null)} style={{ backgroundColor: '#242824', padding: 16, borderRadius: 12 }}><Text style={{ color: '#fff' }}>{actionNotice}</Text></Pressable></View> : null}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const value = useContext(TaskContext);
  if (!value) throw new Error("useTasks must be used inside TaskProvider");
  return value;
}
