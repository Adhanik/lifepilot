import { projectReminder, schedulingIdentity } from './reminder-state';
import { notificationOperations } from './operation-monitor';
import { cancelVerified, globalReconciliationFailure } from './followup-engine';
import { schedulingOverview, partialLedgerAccounting } from './followup-presentation';
import { effectiveFollowupSettings, isFollowupTestEnabled, followupTestStatus } from './development-followup';
import { processAssistantCompletion } from './notification-action-processor';
import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { Reminder, nextOccurrence, snoozeTarget } from './reminder-model';
import { history, listReminders, getReminder, updateSchedule, enableFollowupScheduling } from './reminder-repository';
import type { Task } from '@/features/tasks/task-model';
import { getTask, listTasks } from '@/features/tasks/task-repository';
import { planReconciliation } from './reconciliation';
import { createSerialQueue, settleNativeNotification } from './native-notification-timeout';
import { planLateCompletion } from './notification-reconciliation';
import { recoverCompletedOccurrences, cancelFollowupRequests, completeFollowupOccurrence, currentOccurrenceKey, FollowupNativeAdapter, FollowupRequest, reconcileFollowupWithAdapter, recoverRecurringOccurrence, snoozeFollowupWithAdapter, recoverFollowupDeliveries } from './followup-engine';
import { getFollowupSettings, getOccurrence, listOccurrences, listPendingOccurrenceRequests, ensureOccurrence, setOccurrenceSchedule, listNotificationPlans, setNotificationPlanState } from './followup-repository';
import { actionableIdentityIssue, diagnosticNotificationIdentity, initialNotificationContent, parseActionableNotificationIdentity, reminderNotificationActions, reminderNotificationCategory } from './notification-actions';
import { NotificationAction, processNotificationAction } from './notification-action-processor';

// Instrument native calls without changing their promise lifetime or cancellation semantics.
const nativeApi = new Proxy({ ...Notifications }, {
  get(target, property) {
    const value = Reflect.get(target, property);
    if (typeof property !== 'string' || !property.endsWith('Async') || typeof value !== 'function') return value;
    return (...args: unknown[]) => notificationOperations.run(`native.${property}`, async () => Reflect.apply(value, target, args));
  },
});
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

export async function getNotificationPermission() { return nativeApi.getPermissionsAsync(); }
export async function requestNotificationPermission() { return nativeApi.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false, provideAppNotificationSettings: true } }); }
export async function configureNotificationActions() {
  if (Platform.OS === 'android') await nativeApi.setNotificationChannelAsync('reminders', { name: 'Task reminders', importance: Notifications.AndroidImportance.DEFAULT });
  await nativeApi.setNotificationCategoryAsync(reminderNotificationCategory, [...reminderNotificationActions]);
}

const enqueueNotification = createSerialQueue();
const databaseIds = new WeakMap<SQLiteDatabase, number>(); let nextDatabaseId = 0;
function queueKey(db: SQLiteDatabase, name: string) {
  if (!databaseIds.has(db)) databaseIds.set(db, ++nextDatabaseId);
  return `${databaseIds.get(db)}:${name}`;
}
type ReconciliationReason = 'startup' | 'foreground' | 'notification' | 'manual' | 'settings' | 'testing' | 'retry';
type ReconciliationMetrics = {requested:number;executed:number;completed:number;failed:number;triggers:Partial<Record<ReconciliationReason,number>>};
const reconciliationMetrics = new WeakMap<SQLiteDatabase,ReconciliationMetrics>();
function metricsFor(db:SQLiteDatabase){let value=reconciliationMetrics.get(db);if(!value){value={requested:0,executed:0,completed:0,failed:0,triggers:{}};reconciliationMetrics.set(db,value);}return value;}
export const reconciliationStatus = (db: SQLiteDatabase) => ({...(enqueueNotification.operationStatus(queueKey(db,"reconcile")) ?? {state:"not_started" as const}),metrics:{...metricsFor(db),triggers:{...metricsFor(db).triggers}}});
export const isNotificationPending = (error:unknown) => !!error && typeof error==='object' && 'code' in error && error.code==='NOTIFICATION_PENDING';
export const notificationQueueStatus = () => enqueueNotification.status();
const schedulingListeners = new Set<() => void>();
export function subscribeSchedulingChanges(listener: () => void) {
  schedulingListeners.add(listener);
  return () => { schedulingListeners.delete(listener); };
}
function notifySchedulingChanges() {
  for (const listener of schedulingListeners) { try { listener(); } catch { /* Observer isolation. */ } }
}
async function serialize(db: SQLiteDatabase, operation: () => Promise<unknown>, reminderId?: string, name = "reminder mutation", key?: string, reason?: string): Promise<void> {
  // Late completion is reconciled before the next native operation, without creating a request.
  const result=await enqueueNotification(async()=>{await operation();return true;}, reminderId ? () => reconcileSingleReminder(db, reminderId) : undefined, notifySchedulingChanges, { name, key, reason, rejectErrors: true });
  if(result!==true)throw Object.assign(new Error('Notification reconciliation is still pending. The operation continues; timeout does not cancel it.'),{code:'NOTIFICATION_PENDING'});
}
const runInNotificationQueue = <T>(operation: () => Promise<T>, name = "reminder action/schedule", rejectErrors = false) => enqueueNotification(operation, undefined, notifySchedulingChanges, { name, rejectErrors });
const followupAdapter: FollowupNativeAdapter = {
  now: () => new Date(),
  totalPendingCount: async () => (await nativeApi.getAllScheduledNotificationsAsync()).length,
  permissionGranted: async () => (await getNotificationPermission()).granted,
  pending: async () => (await nativeApi.getAllScheduledNotificationsAsync()).flatMap(nativeFollowupRequest),
  presented: async () => (await nativeApi.getPresentedNotificationsAsync()).flatMap(item => {
    const identity = parseActionableNotificationIdentity(item.request.content.data);
    return identity ? [{ ...identity, identifier: item.request.identifier }] : [];
  }),
  dismiss: identifier => nativeApi.dismissNotificationAsync(identifier),
  schedule: async (request) => {
    const at = new Date(request.at);
    if(request.kind==='automatic'&&at.getTime()<=Date.now())throw new Error('Automatic reservation expired before scheduling; reconcile prospectively.');
    const seconds = Math.max(1, Math.ceil((at.getTime() - Date.now()) / 1000));
    const identifier = await nativeApi.scheduleNotificationAsync({
      identifier: request.identifier,
      content: { title: request.title, body: request.kind === 'automatic' ? 'Still pending? Choose an action when you are ready.' : 'It’s time for this task.', data: { taskId: request.taskId, reminderId: request.reminderId, occurrenceKey: request.occurrenceKey, policyGeneration: request.generation, followupKind: request.kind, scheduledAt: request.at }, categoryIdentifier: reminderNotificationCategory, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false },
    });
    if (identifier !== request.identifier) throw new Error('The notification identifier could not be verified.');
  },
  cancel: (identifier) => nativeApi.cancelScheduledNotificationAsync(identifier),
};
function nativeFollowupRequest(request: Notifications.NotificationRequest): FollowupRequest[] {
  const identity = parseActionableNotificationIdentity(request.content.data);
  const { followupKind, scheduledAt } = request.content.data ?? {};
  if (!identity || !['initial', 'automatic', 'snooze'].includes(String(followupKind)) || typeof scheduledAt !== 'string') return [];
  return [{ identifier: request.identifier, taskId: identity.taskId, reminderId: identity.reminderId, occurrenceKey: identity.occurrenceKey, generation: identity.policyGeneration, kind: followupKind as FollowupRequest['kind'], at: scheduledAt, title: request.content.title ?? '' }];
}


function taskIds(request: Notifications.NotificationRequest): string[] {
  return [request.content.data?.taskId, request.identifier].filter((value): value is string => typeof value === 'string');
}
async function cancelTaskRequests(taskId: string, reminderId?: string) {
  const pending = await nativeApi.getAllScheduledNotificationsAsync();
  await Promise.all(pending.filter((item) => taskIds(item).includes(taskId) || (reminderId && item.content.data?.reminderId === reminderId)).map((item) => nativeApi.cancelScheduledNotificationAsync(item.identifier)));
  const delivered = await nativeApi.getPresentedNotificationsAsync();
  await Promise.all(delivered.filter((item) => taskIds(item.request).includes(taskId) || (reminderId && item.request.content.data?.reminderId === reminderId)).map((item) => nativeApi.dismissNotificationAsync(item.request.identifier)));
}
export async function scheduleReminder(db: SQLiteDatabase, reminder: Reminder, task: Task, now = new Date(), clearSnooze = false, operationId?: string) {
  return runInNotificationQueue(async () => {
    const fresh = await getReminder(db, task.id);
    const currentTask = await getTask(db, task.id);
    if (!fresh || !currentTask) return false;
    return scheduleReminderInQueue(db, fresh, currentTask, now);
  }, operationId ? `${operationId}.nativeQueue` : undefined, !!operationId);
}

async function reconcileSingleReminder(db: SQLiteDatabase, reminderId: string): Promise<void> {
  const [reminders, tasks, pending] = await Promise.all([
    listReminders(db), listTasks(db), nativeApi.getAllScheduledNotificationsAsync(),
  ]);
  const reminder = reminders.find((item) => item.id === reminderId);
  if (!reminder) return;
  if (reminder.occurrenceKey) {
    const task = tasks.find(item => item.id === reminder.taskId);
    if (task) await reconcileFollowupWithAdapter(db, reminder, task, followupAdapter, new Date(), async operation => operation());
    return;
  }
  const task = tasks.find((item) => item.id === reminder.taskId);
  const requests = pending.map((item) => ({ identifier: item.identifier, reminderId: item.content.data?.reminderId }));
  const plan = planLateCompletion(reminder, task, requests, new Date());
  for (const identifier of plan.cancel) await nativeApi.cancelScheduledNotificationAsync(identifier);
  if (plan.retainedId && plan.retainedId !== reminder.notificationId) {
    await updateSchedule(db, reminder.id, reminder.nextAt, plan.retainedId, null);
    await history(db, reminder.id, 'scheduled', reminder.nextAt ?? undefined);
  } else if (!plan.retainedId && (reminder.notificationId || reminder.status !== 'unscheduled')) {
    await updateSchedule(db, reminder.id, null, null, null);
  }
}

export async function reconcileReminders(db: SQLiteDatabase, _tasks: Task[], reason:ReconciliationReason='manual') {
  const metrics=metricsFor(db);metrics.requested++;metrics.triggers[reason]=(metrics.triggers[reason]??0)+1;
  return serialize(db, async () => {
    metrics.executed++;
    try {
    await notificationOperations.run("reconcile.configureActions", configureNotificationActions);
    await notificationOperations.run("reconcile.recoverLedger", () => recoverFollowupDeliveries(db, followupAdapter));
    await notificationOperations.run("reconcile.completedOccurrences", () => recoverCompletedOccurrences(db, followupAdapter));
    const tasks = await notificationOperations.run("sqlite.reconcileTasks", () => listTasks(db));
    const reminders = await notificationOperations.run("sqlite.reconcileReminders", () => listReminders(db));
    // Prove no cleanup remains using fresh native + SQLite evidence inside this lane.
    // Never cache this proof across reconciliations; failures propagate normally.
    const inactive = reminders.filter(r => {const task=tasks.find(t=>t.id===r.taskId);return !task||task.status==='completed'||!!task.deletedAt;});
    const cleanInactive = new Set<string>();
    if(inactive.length) await notificationOperations.run("reconcile.inspectInactive",async()=>{
      const pending=await nativeApi.getAllScheduledNotificationsAsync(),presented=await nativeApi.getPresentedNotificationsAsync();
      const plans=await listNotificationPlans(db),occurrences=await listOccurrences(db);
      for(const r of inactive){
        const matches=(request:Notifications.NotificationRequest)=>taskIds(request).includes(r.taskId)||request.content.data?.reminderId===r.id;
        if(r.status==='unscheduled'&&!r.nextAt&&!r.notificationId&&!r.snoozedUntil
          &&!pending.some(matches)&&!presented.some(n=>matches(n.request))
          &&!plans.some(p=>p.reminderId===r.id&&['planned','scheduled','failed'].includes(p.state))
          &&!occurrences.some(o=>o.reminderId===r.id&&(o.nextFollowupAt||o.notificationId||o.notificationKind)))cleanInactive.add(r.id);
      }
    });
    // Initial reminders are considered before optional follow-ups. Capacity enforcement
    // can also evict an optional request when a new initial reminder is saved later.
    await notificationOperations.run("reconcile.prepareExisting",async()=>{
    for (const reminder of reminders.sort((a,b) => (a.nextAt ?? '').localeCompare(b.nextAt ?? ''))) {
      const task = tasks.find(item => item.id === reminder.taskId);
      if (!task || task.status === 'completed' || task.deletedAt) {
        if(cleanInactive.has(reminder.id))continue;
        await cancelTaskRequests(reminder.taskId, reminder.id);
        await retireReminderRequests(db, reminder.id);
        continue;
      }
      await scheduleReminderInQueue(db, (await getReminder(db, task.id))!, task, new Date(), true);
    }
    });
    const first=tasks.find(t=>t.status!=='completed'&&!t.deletedAt&&reminders.some(r=>r.taskId===t.id));
    if(first){await notificationOperations.run("reconcile.globalPlan",async()=>reconcileFollowupWithAdapter(db,(await getReminder(db,first.id))!,first,followupAdapter,new Date(),async operation=>operation()));const failure=globalReconciliationFailure(db);if(failure)throw new Error(failure);}
    const known = new Set(reminders.map(r => r.id));
    for (const request of await followupAdapter.pending()) if (!known.has(request.reminderId)) {await cancelVerified(followupAdapter,request.identifier);await setNotificationPlanState(db,request.identifier,'cancelled');}
    metrics.completed++;
    } catch(error){metrics.failed++;throw error;}
  }, undefined, "reconcile reminders", queueKey(db, "reconcile"),reason);
}

async function scheduleReminderInQueue(db: SQLiteDatabase, reminder: Reminder, task: Task, now = new Date(), prepareOnly = false): Promise<unknown> {
  if (task.status === 'completed' || task.deletedAt) {
    await cancelTaskRequests(task.id, reminder.id);
    await retireReminderRequests(db, reminder.id);
    return false;
  }
  if (!reminder.occurrenceKey) {
    const nextAt = reminder.nextAt ?? nextOccurrence(reminder, task.dueAt, task.dueHasTime, now, reminder.timezone);
    if (!nextAt) return false;
    await ensureOccurrence(db, reminder.id, nextAt, nextAt, now.toISOString());
    await enableFollowupScheduling(db, reminder.id, nextAt, now.toISOString());
    reminder = { ...reminder, nextAt, occurrenceKey: nextAt };
  }
  const current = await recoverRecurringOccurrence(db, reminder, task, followupAdapter, now, async operation => operation(), prepareOnly);
  if(prepareOnly)return current;
  return reconcileFollowupWithAdapter(db, current, task, followupAdapter, now, async operation => operation());
}

async function retireReminderRequests(db: SQLiteDatabase, reminderId: string) {
  await cancelFollowupRequests(db, reminderId, followupAdapter);
}

export async function cancelReminder(db: SQLiteDatabase, reminder: Reminder | null) {
  if (!reminder) return;
  return serialize(db, async () => {
    await cancelTaskRequests(reminder.taskId, reminder.id);
    await retireReminderRequests(db, reminder.id);
    await updateSchedule(db, reminder.id, null, null, null);
  });
}

export async function snoozeReminder(db: SQLiteDatabase, task: Task, reminder: Reminder, option: '15m' | '1h' | 'tomorrow', now = new Date(), fixedUntil?: string) {
  const until=fixedUntil??snoozeTarget(option,now).toISOString();
  return runInNotificationQueue(async()=>{
    const currentTask=await getTask(db,task.id), currentReminder=await getReminder(db,task.id);
    if(!currentTask||!currentReminder||currentTask.revision!==task.revision||currentReminder.occurrenceKey!==reminder.occurrenceKey||currentReminder.policyGeneration!==reminder.policyGeneration||Date.parse(until)<=now.getTime())return false;
    return snoozeFollowupWithAdapter(db,currentReminder,currentTask,until,followupAdapter,now,async operation=>operation());
  });
}

export async function completeReminderOccurrence(db: SQLiteDatabase, reminder: Reminder, at: string): Promise<boolean> {
  const key = currentOccurrenceKey(reminder, new Date(at));
  const result = await processNotificationAction(db, `inapp:${reminder.taskId}:${key}`, 'done', { taskId: reminder.taskId, reminderId: reminder.id, occurrenceKey: key, policyGeneration: reminder.policyGeneration ?? 1 }, followupAdapter, new Date(at), runInNotificationQueue);
  return result.status === 'processed' || result.status === 'already_processed';
}

export async function processReminderNotificationResponse(db: SQLiteDatabase, response: Notifications.NotificationResponse, now = new Date()) {
  const action = response.actionIdentifier as NotificationAction;
  if (!['done', 'snooze15', 'stillPending'].includes(action)) return null;
  const data = response.notification.request.content.data;
  const identity = parseActionableNotificationIdentity(data);
  if (!identity) return { status: 'ignored' as const, message: `This reminder cannot be verified (${actionableIdentityIssue(data)}). Open the task to review its current state.` };
  return processNotificationAction(db, response.notification.request.identifier, action, identity, followupAdapter, now, runInNotificationQueue);
}

export async function processReminderActionInApp(db: SQLiteDatabase, taskId: string, action: NotificationAction, now = new Date(), expectedOccurrenceKey?: string) {
  const [reminder, task] = await Promise.all([getReminder(db, taskId), getTask(db, taskId)]);
  if (!reminder || !task) return { status: 'ignored' as const, message: 'This task is no longer available. No changes were made.' };
  const key = expectedOccurrenceKey ?? currentOccurrenceKey({ ...reminder, nextAt: reminder.nextAt ?? task.dueAt ?? now.toISOString() }, now);
  const occurrence = await ensureOccurrence(db, reminder.id, key, reminder.nextAt ?? task.dueAt ?? key, now.toISOString());
  return processNotificationAction(db, `inapp:${taskId}:${key}`, action, { taskId, reminderId: reminder.id, occurrenceKey: key, policyGeneration: reminder.policyGeneration ?? 1 }, followupAdapter, now, runInNotificationQueue);
}

export async function verifyScheduledNotification(reminder: Reminder | null, db?: SQLiteDatabase): Promise<boolean> {
  if (db && reminder?.occurrenceKey && reminder.notificationId && reminder.status === 'scheduled') {
    const pendingLegacy = await nativeApi.getAllScheduledNotificationsAsync();
    if (pendingLegacy.some((request) => request.identifier === reminder.notificationId)) return true;
  }
  if (db && reminder?.occurrenceKey) {
    const occurrences = await listOccurrences(db);
    const pending = await followupAdapter.pending();
    return occurrences.some((occurrence) => occurrence.reminderId === reminder.id && occurrence.status === 'pending' && occurrence.notificationId && pending.some((request) => request.identifier === occurrence.notificationId && request.occurrenceKey === occurrence.key));
  }
  if (!reminder?.notificationId || reminder.status !== 'scheduled') return false;
  const pending = await nativeApi.getAllScheduledNotificationsAsync();
  return pending.some((item) => item.identifier === reminder.notificationId && item.content.data?.taskId === reminder.taskId && item.content.data?.reminderId === reminder.id);
}

export async function lastNotificationActionDiagnostics() {
  const response = await nativeApi.getLastNotificationResponseAsync();
  if (!response) return null;
  return { action: response.actionIdentifier, requestId: response.notification.request.identifier, ...diagnosticNotificationIdentity(response.notification.request.content.data), rejection: actionableIdentityIssue(response.notification.request.content.data) };
}

async function readSchedulingOverview(db: SQLiteDatabase) {
  const pending=await followupAdapter.pending(), permitted=await followupAdapter.permissionGranted();
  const session=followupTestStatus();
  let result!:ReturnType<typeof schedulingOverview> & {verification:Record<string,{reminder:Reminder;identity:string;taskRevision:number|undefined;verifiedAt:string}>};
  await notificationOperations.run("sqlite.overviewTransaction", () => db.withExclusiveTransactionAsync(async tx=>{
    const raw=await getFollowupSettings(tx), settings=session.enabled?{...raw,balancedIntervalMinutes:1,persistentIntervalMinutes:2}:raw;
    const reminders=await listReminders(tx),occurrences=await listOccurrences(tx),plans=await listNotificationPlans(tx),tasks=await listTasks(tx),captured=new Date();
    result={...schedulingOverview(reminders,occurrences,plans,pending,settings,permitted,captured,session.enabled),verification:Object.fromEntries(reminders.map(r=>{
      const reminder=projectReminder(r,occurrences.find(o=>o.reminderId===r.id&&o.key===r.occurrenceKey),captured),task=tasks.find(t=>t.id===r.taskId);
      return [r.taskId,{reminder,identity:schedulingIdentity(reminder,task,raw),taskRevision:task?.revision,verifiedAt:captured.toISOString()}];
    }))};
  }));
  return result;
}

export async function getSchedulingOverview(db: SQLiteDatabase) {
  let callerReturned=false, captured=false;
  try {
    const result=await enqueueNotification(async()=>{
      const snapshot=await notificationOperations.run("snapshot.overview", () => readSchedulingOverview(db));
      captured=true;return snapshot;
    },undefined,()=>{if(callerReturned&&captured)notifySchedulingChanges();},
    {name:"scheduling overview",key:queueKey(db,"overview"),joinActive:true,readOnly:true});
    if(!result)throw new Error('Scheduling snapshot unavailable while reconciliation is pending or failed.');
    return result;
  } finally {callerReturned=true;}
}

const lastDiagnostics = new WeakMap<SQLiteDatabase, { capturedAt: string; report: unknown }>();
export async function notificationDiagnostics(db: SQLiteDatabase) {
  const result=await enqueueNotification(async () => {
    const report=await notificationOperations.run("snapshot.fullDiagnostics", () => readNotificationDiagnostics(db));
    lastDiagnostics.set(db,{capturedAt:report.snapshotAt,report});return report;
  }, undefined, undefined, {name:"notification diagnostics",key:queueKey(db,"diagnostics"),joinActive:true,readOnly:true});
  if(result)return result;
  // No native calls and no mutation-lane acquisition: safe even if the native lane is stuck.
  const sqlite=await settleNativeNotification(notificationOperations.run("snapshot.sqlitePartial",async()=>{
    let data: unknown;
    await notificationOperations.run("sqlite.partialTransaction", () => db.withExclusiveTransactionAsync(async tx=>{
      const settings=await getFollowupSettings(tx), plans=await listNotificationPlans(tx);
      const tasks=await listTasks(tx), occurrences=await listOccurrences(tx);
      data={capturedAt:new Date().toISOString(),settings,taskCount:tasks.length,occurrenceCount:occurrences.length,
        ...partialLedgerAccounting(plans,settings),plans};
    }));return data;
  }),null);
  return {snapshotAt:new Date().toISOString(),snapshotConsistent:false,completeness:'partial',
    explanation:'Native snapshot unavailable. SQLite ledger information is separate, not proof of native requests or delivery. Available slots and mismatches are unknown.',
    reconciliation:reconciliationStatus(db),queue:enqueueNotification.status(),operations:notificationOperations.snapshot(),sqlite,
    lastConsistentSnapshot:lastDiagnostics.has(db)?{...lastDiagnostics.get(db),stale:true}:null,summary:null,pending:null,delivered:null};
}
async function readNotificationDiagnostics(db: SQLiteDatabase) {
  // No native await inside the SQLite transaction: a stalled OS API must not lock task persistence.
  const pending=await nativeApi.getAllScheduledNotificationsAsync();
  const delivered=await nativeApi.getPresentedNotificationsAsync();
  const permitted=await followupAdapter.permissionGranted(), session=followupTestStatus();
  const nativeCapturedAt=new Date().toISOString();
  let data!: {reminders:Reminder[]; tasks:Task[]; occurrences:Awaited<ReturnType<typeof listOccurrences>>; plans:Awaited<ReturnType<typeof listNotificationPlans>>;settings:Awaited<ReturnType<typeof getFollowupSettings>>};
  await notificationOperations.run("sqlite.diagnosticsTransaction", () => db.withExclusiveTransactionAsync(async tx=>{
    const raw=await getFollowupSettings(tx);
    data={reminders:await listReminders(tx),tasks:await listTasks(tx),occurrences:await listOccurrences(tx),plans:await listNotificationPlans(tx),settings:session.enabled?{...raw,balancedIntervalMinutes:1,persistentIntervalMinutes:2}:raw};
  }));
  const {reminders,tasks,occurrences,plans,settings}=data;
  const inspect=(request:Notifications.NotificationRequest)=>{
    const taskId=request.content.data?.taskId,reminderId=request.content.data?.reminderId;
    return {id:request.identifier,taskId,reminderId,trigger:request.trigger,occurrenceKey:request.content.data?.occurrenceKey,scheduledAt:request.content.data?.scheduledAt,kind:request.content.data?.followupKind,taskStatus:tasks.find(t=>t.id===taskId)?.status??'missing',persistedNotificationId:reminders.find(r=>r.id===reminderId)?.notificationId??'missing'};
  };
  const summary=schedulingOverview(reminders,occurrences,plans,pending.flatMap(nativeFollowupRequest),settings,permitted,new Date(),session.enabled);
  const status=enqueueNotification.status();
  return {snapshotAt:new Date().toISOString(),nativeCapturedAt,reconciliation:reconciliationStatus(db),snapshotConsistent:true,completeness:"complete",operations:{...notificationOperations.snapshot(),active:notificationOperations.snapshot().active.filter(o=>o.name!=="snapshot.fullDiagnostics")},unclassifiedPending:pending.length-pending.flatMap(nativeFollowupRequest).length,reconciliationFailure:globalReconciliationFailure(db),queue:{...status,active:null,captureOperation:status.active,pending:Math.max(0,status.pending-1),pendingReads:Math.max(0,status.pendingReads-1),state:globalReconciliationFailure(db)||status.lastError?'failed':status.pendingMutations>0?'pending':status.pending>1?'read_pending':'completed'},testingOverride:session.enabled,settings,testingSession:session,summary,occurrences:occurrences.map(o=>({reminderId:o.reminderId,occurrenceKey:o.key,originalAt:o.scheduledAt,status:o.status,snoozedUntil:o.snoozedUntil,effectiveMode:reminders.find(r=>r.id===o.reminderId)?.followupMode??settings.mode,nextAutomaticAt:summary.tasks.find(t=>t.reminderId===o.reminderId&&t.occurrenceKey===o.key)?.automatic?.at??null})),pending:pending.map(inspect),delivered:delivered.map(item=>inspect(item.request))};
}

// Assistant proposals carry a fixed occurrence identity across confirmation and retries.
export async function completeAssistantOccurrence(db: SQLiteDatabase, taskId: string, key: string, expectedRevision?: number) {
  return processAssistantCompletion(db, taskId, key, followupAdapter, new Date(), operation=>runInNotificationQueue(async()=>{
    if(expectedRevision!==undefined && (await getTask(db,taskId))?.revision!==expectedRevision)throw new Error('This task changed since the proposal. Please request the change again.');
    return operation();
  }));
}
