import { localBudgetDay, planGlobalFollowups, type PlanningOccurrence } from './global-followup-plan';
import { getTask, setTaskStatus, listTasks } from '../tasks/task-repository';
import { listReminders } from './reminder-repository';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';
import { getFollowupSettings, getOccurrence, ensureOccurrence, setOccurrenceSchedule, updateOccurrenceSchedule, listOccurrences, markOccurrenceElapsed, completeStoredOccurrence, clearOccurrenceSnooze, listNotificationPlans, saveNotificationPlan, setNotificationPlanState, type NotificationPlan } from './followup-repository';
import { effectiveFollowupSettings, isFollowupTestEnabled } from './development-followup';
import { adjustForQuietHours, nextAutomaticFollowup } from './followup-policy';
import { occurrenceKey } from './occurrence-state';
import { nextOccurrence } from './reminder-model';
import { getReminder, enableFollowupScheduling, updateSchedule } from './reminder-repository';
import { createSerialQueue } from './native-notification-timeout';

export type FollowupRequest = { identifier: string; taskId: string; reminderId: string; occurrenceKey: string; generation: number; kind: 'initial' | 'automatic' | 'snooze'; at: string; title: string };
export type FollowupNativeAdapter = {
  permissionGranted(): Promise<boolean>;
  now?(): Date;
  pending(): Promise<FollowupRequest[]>;
  totalPendingCount?(): Promise<number>;
  presented?(): Promise<{identifier: string; taskId: string; reminderId: string; occurrenceKey: string}[]>;
  dismiss?(identifier: string): Promise<void>;
  schedule(request: FollowupRequest): Promise<void>;
  cancel(identifier: string): Promise<void>;
};
const queue = createSerialQueue();
export function currentOccurrenceKey(reminder: Reminder, now: Date): string {
  return occurrenceKey(reminder.occurrenceKey ?? reminder.nextAt ?? now.toISOString());
}
function requestId(reminderId: string, key: string, kind: FollowupRequest['kind']): string {
  return `followup:${reminderId}:${key}:${kind}`;
}
/** Reconcile the ledger with native requests. Elapsed is not a delivery receipt. */
export async function recoverFollowupDeliveries(db: SQLiteDatabase, native: FollowupNativeAdapter, now = new Date()): Promise<void> {
  const pending = await native.pending();
  const ids = new Set(pending.map(request => request.identifier));
  const plans = (await listNotificationPlans(db)).sort((a,b) => a.at.localeCompare(b.at));
  for (const plan of plans) {
    if (!['scheduled', 'planned', 'failed'].includes(plan.state)) continue;
    if (ids.has(plan.identifier)) {
      if (plan.state === 'planned') await setNotificationPlanState(db, plan.identifier, 'scheduled');
      continue;
    }
    if (new Date(plan.at) > now) continue;
    await db.withExclusiveTransactionAsync(async tx => {
      const latest = (await listNotificationPlans(tx)).find(p => p.identifier === plan.identifier);
      if (!latest || !['planned','scheduled','failed'].includes(latest.state)) return;
      const occurrence = await getOccurrence(tx, plan.reminderId, plan.occurrenceKey);
      if (occurrence) {
        if (plan.kind === 'snooze') {
          if (occurrence.snoozedUntil === plan.at) await clearOccurrenceSnooze(tx, occurrence.id, now.toISOString());
        } else await markOccurrenceElapsed(tx, occurrence, plan.kind, plan.at);
      }
      await setNotificationPlanState(tx, plan.identifier, 'elapsed');
    });
  }
  // Existing installations may have an occurrence request that predates the ledger.
  for (const occurrence of await listOccurrences(db)) {
    if (occurrence.status !== 'pending' || !occurrence.notificationId || plans.some(p => p.identifier === occurrence.notificationId) || !occurrence.nextFollowupAt || new Date(occurrence.nextFollowupAt) > now || ids.has(occurrence.notificationId)) continue;
    if (occurrence.notificationKind === 'snooze') await clearOccurrenceSnooze(db, occurrence.id, now.toISOString());
    else if (occurrence.notificationKind) await markOccurrenceElapsed(db, occurrence, occurrence.notificationKind, occurrence.nextFollowupAt);
  }
}

export async function recoverRecurringOccurrence(db: SQLiteDatabase, reminder: Reminder, task: Task, native: FollowupNativeAdapter, now: Date, run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue, prepareOnly = false): Promise<Reminder> {
  if (reminder.recurrence === 'once') return reminder;
  const current = reminder.occurrenceKey ? await getOccurrence(db, reminder.id, reminder.occurrenceKey) : null;
  // Reload the pointer: reconciliation may have captured a snapshot before an action.
  const stored = await getReminder(db, task.id);
  if (stored && stored.occurrenceKey !== reminder.occurrenceKey) return stored;
  // An overdue or unscheduled occurrence is still pending. Neither startup nor
  // a snooze is authorization to consume it.
  if (current?.status !== 'completed') return reminder;
  const pendingRequests = await native.pending();
  const advanceAfter = new Date(current.scheduledAt);
  const nextAt = nextOccurrence(reminder, task.dueAt, task.dueHasTime, advanceAfter, Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (!nextAt) return reminder;
  for (const request of pendingRequests) {
    if (request.reminderId === reminder.id && request.occurrenceKey === current.key) await cancelVerified(native,request.identifier);
  }
  await ensureOccurrence(db, reminder.id, nextAt, nextAt, now.toISOString());
  await enableFollowupScheduling(db, reminder.id, nextAt, now.toISOString());
  const advanced = { ...reminder, nextAt, occurrenceKey: nextAt, notificationId: null, snoozedUntil: null, status: 'scheduled' as const };
  if(prepareOnly)return advanced;
  const scheduled = await reconcileFollowupWithAdapter(db, advanced, task, native, now, run);
  await updateSchedule(db, reminder.id, nextAt, scheduled ? (await getOccurrence(db, reminder.id, nextAt))?.notificationId ?? null : null, null);
  return { ...advanced, notificationId: scheduled ? (await getOccurrence(db, reminder.id, nextAt))?.notificationId ?? null : null };
}

/** The product budget is deliberately below the platform pending-request ceiling. */
export const nativeRequestBudget = 48;
const reconciliationFailures = new WeakMap<SQLiteDatabase,string>();
export function globalReconciliationFailure(db: SQLiteDatabase) { return reconciliationFailures.get(db) ?? null; }
export async function cancelVerified(native: FollowupNativeAdapter, identifier: string) {
  await native.cancel(identifier);
  if ((await native.pending()).some(r=>r.identifier===identifier)) throw new Error('Native cancellation is not confirmed; reserved capacity has not been released.');
}
async function cancelReservation(db: SQLiteDatabase, native: FollowupNativeAdapter, request: FollowupRequest, now: Date) {
  await cancelVerified(native,request.identifier);
  const at=native.now?.()??now;
  if(Date.parse(request.at)<=at.getTime()){
    if(!(await listNotificationPlans(db)).some(p=>p.identifier===request.identifier))await saveNotificationPlan(db,{...request,state:'planned',policyKey:'recovered-native'});
    await recoverFollowupDeliveries(db,native,at);
  } else await setNotificationPlanState(db,request.identifier,'cancelled');
}
export function reconcileFollowupWithAdapter(db: SQLiteDatabase, reminder: Reminder, task: Task | null, native: FollowupNativeAdapter, now = new Date(), run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue): Promise<boolean | undefined> {
  return run(async () => {
    reconciliationFailures.delete(db);
    try {
      await recoverFollowupDeliveries(db,native,now);
      const reminders=await listReminders(db), tasks=await listTasks(db);
      const target=reminders.findIndex(r=>r.id===reminder.id);
      if(target>=0)reminders[target]=reminder;else reminders.push(reminder);
      if(task){const index=tasks.findIndex(t=>t.id===task.id);if(index>=0)tasks[index]=task;else tasks.push(task);}
      const items:PlanningOccurrence[]=[];
      for(const r of reminders){
        const t=r.id===reminder.id?task:tasks.find(t=>t.id===r.taskId);
        const key=r.occurrenceKey??r.nextAt??t?.dueAt;
        if(!t||!key||t.status==='completed'||t.deletedAt)continue;
        items.push({reminder:r,task:t,occurrence:await ensureOccurrence(db,r.id,key,key,now.toISOString())});
      }
      let live=await native.pending();
      let plans=await listNotificationPlans(db);
      const explicitNeeded=items.filter(i=>i.reminder.status!=='disabled'&&i.occurrence.status==='pending'&&(Date.parse(i.occurrence.snoozedUntil??'')>now.getTime()||(!i.occurrence.initialDeliveredAt&&Date.parse(i.occurrence.scheduledAt)>now.getTime()))).length;
      let totalBefore=native.totalPendingCount?await native.totalPendingCount():live.length;
      const missingExplicit=Math.max(0,explicitNeeded-live.filter(r=>r.kind!=='automatic'&&items.some(i=>i.reminder.id===r.reminderId)).length);
      for(const optional of live.filter(r=>r.kind==='automatic').sort((a,b)=>b.at.localeCompare(a.at))){
        if(totalBefore+missingExplicit<=nativeRequestBudget)break;
        await cancelReservation(db,native,optional,now);totalBefore--;
      }
      live=await native.pending();
      const settings=effectiveFollowupSettings(await getFollowupSettings(db));
      const permitted=await native.permissionGranted();
      const total=native.totalPendingCount?await native.totalPendingCount():live.length;
      let desired=permitted?planGlobalFollowups(items,plans,live,settings,now,isFollowupTestEnabled(),Math.max(0,nativeRequestBudget-Math.max(0,total-live.length))):[];
      if(total>live.length)desired=desired.filter(r=>r.kind!=='automatic'); // Unclassified native requests cannot be ignored when spending automatic capacity.
      const known=new Set(reminders.map(r=>r.id));
      const matches=(a:FollowupRequest,b:FollowupRequest)=>a.identifier===b.identifier&&a.taskId===b.taskId&&a.reminderId===b.reminderId&&a.occurrenceKey===b.occurrenceKey&&a.kind===b.kind&&a.at===b.at&&a.generation===b.generation;
      // Cancel first; a failure or uncertain response stops admission. Never overschedule then prune.
      for(const r of live){
        if(!known.has(r.reminderId)&&!r.identifier.startsWith('followup:'))continue;
        if(live.filter(p=>p.identifier===r.identifier).length>1||!desired.some(d=>matches(r,d))){
          await cancelReservation(db,native,r,now);
        }
      }
      await recoverFollowupDeliveries(db,native,native.now?.()??now);
      const recoveredPlans=await listNotificationPlans(db);
      if(recoveredPlans.some(p=>p.kind==='automatic'&&p.state==='elapsed'&&!plans.some(old=>old.identifier===p.identifier&&old.state==='elapsed')))throw new Error('Attempts elapsed during cancellation; reconcile again before allocating replacement capacity.');
      plans=recoveredPlans;
      // Native-only identities have now either been retained/adopted or cancellation was verified.
      await db.withExclusiveTransactionAsync(async tx=>{
        for(const p of plans)if(p.state!=='elapsed'&&p.state!=='cancelled'&&!desired.some(d=>d.identifier===p.identifier))await setNotificationPlanState(tx,p.identifier,'cancelled');
        for(const r of desired)await saveNotificationPlan(tx,{...r,state:live.some(p=>matches(p,r))?'scheduled':'planned'});
      });
      let failed=permitted && (desired.filter(r=>r.kind!=='automatic').length<explicitNeeded || total>live.length);
      let observedPending=await native.pending();
      for(const r of desired){
        if(observedPending.some(p=>matches(p,r)))continue;
        const pending=await native.pending();
        if(pending.some(p=>matches(p,r)))continue;
        if((native.totalPendingCount?await native.totalPendingCount():pending.length)>=nativeRequestBudget){await setNotificationPlanState(db,r.identifier,'failed');failed=true;continue;}
        // A slow native operation may cross an admitted time. Do not replay it immediately.
        if(r.kind==='automatic'&&Date.parse(r.at)<=(native.now?.()??now).getTime()) {await setNotificationPlanState(db,r.identifier,'failed');failed=true;continue;}
        if(r.kind==='automatic'){
          const currentTime=native.now?.()??now;
          await recoverFollowupDeliveries(db,native,currentTime);
          const currentPlans=await listNotificationPlans(db), currentNative=await native.pending();
          const day=localBudgetDay(r.at,settings.quietHours.timezone);
          const budget=new Map<string,{at:string}>();
          for(const p of currentPlans)if(p.kind==='automatic'&&(p.state==='elapsed'||(['scheduled','planned','failed'].includes(p.state)&&Date.parse(p.at)>currentTime.getTime())))budget.set(p.identifier,p);
          for(const p of currentNative)if(p.kind==='automatic')budget.set(p.identifier,p);
          const reserved=[...budget.values()].filter(p=>localBudgetDay(p.at,settings.quietHours.timezone)===day).length;
          if(reserved>settings.dailyNotificationLimit){failed=true;break;}
        }
        try {
          await native.schedule(r);
          observedPending=await native.pending();
          if(!observedPending.some(p=>matches(p,r)))throw new Error('Native scheduling was not confirmed.');
          await setNotificationPlanState(db,r.identifier,'scheduled');
        } catch {await setNotificationPlanState(db,r.identifier,'failed');failed=true;break;}
      }
      const verified=await native.pending();
      if(desired.some(d=>Date.parse(d.at)>(native.now?.()??now).getTime()&&!verified.some(p=>matches(p,d))))failed=true;
      for(const i of items){
        if(i.reminder.status==='disabled')continue;
        const next=verified.filter(p=>desired.some(d=>matches(p,d))&&p.reminderId===i.reminder.id&&p.occurrenceKey===i.occurrence.key&&Date.parse(p.at)>now.getTime()).sort((a,b)=>a.at.localeCompare(b.at))[0];
        await setOccurrenceSchedule(db,i.occurrence.id,next?.at??null,next?.identifier??null,now.toISOString(),next?.kind??null);
        await updateSchedule(db,i.reminder.id,i.occurrence.scheduledAt,next?.identifier??null,i.occurrence.status==='pending'&&i.occurrence.snoozedUntil&&Date.parse(i.occurrence.snoozedUntil)>now.getTime()?i.occurrence.snoozedUntil:null);
      }
      if(failed)reconciliationFailures.set(db,'Some native requests could not be verified. Reservations are retained until reconciliation.');
      const own=desired.filter(r=>r.reminderId===reminder.id), required=own.find(r=>r.kind!=='automatic');
      return !failed&&(required?verified.some(r=>matches(r,required)):own.some(d=>verified.some(r=>matches(r,d))));
    } catch(error) {
      reconciliationFailures.set(db,error instanceof Error?error.message:'Notification reconciliation failed.');
      return false;
    }
  });
}
export function snoozeFollowupWithAdapter(db: SQLiteDatabase, reminder: Reminder, task: Task, until: string, native: FollowupNativeAdapter, now = new Date(), run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue, occurrenceKeyOverride?: string): Promise<boolean | undefined> {
  return run(async () => {
    const key = occurrenceKeyOverride ?? currentOccurrenceKey(reminder, now);
    const occurrence = await ensureOccurrence(db, reminder.id, key, key, now.toISOString());
    if (occurrence.status === 'completed' || task.deletedAt || task.status === 'completed' || !await native.permissionGranted()) return false;
    await recoverFollowupDeliveries(db, native, now);
    const identifier = (await native.pending()).find(p => p.reminderId === reminder.id && p.occurrenceKey === key && p.kind === 'snooze' && p.at === until)?.identifier ?? `${requestId(reminder.id, key, 'snooze')}:${until}`;
    if (occurrence.snoozedUntil === until && (await native.pending()).some(r => r.identifier === identifier && r.at === until)) return true;
    const request: FollowupRequest = { identifier, taskId: task.id, reminderId: reminder.id, occurrenceKey: key, generation: reminder.policyGeneration ?? 1, kind: 'snooze', at: until, title: task.title };
    // Schedule before changing the active snooze so a failed replacement keeps the prior state.
    const pending = await native.pending();
    if (!pending.some(p => p.identifier === identifier) && (native.totalPendingCount ? await native.totalPendingCount() : pending.length) >= nativeRequestBudget) {
      const optional = pending.filter(p => p.kind === 'automatic').sort((a,b) => b.at.localeCompare(a.at))[0];
      if (!optional) return false;
      await cancelReservation(db,native,optional,now);
    }
    try { await native.schedule(request); } catch { return false; }
    if (!(await native.pending()).some(p => p.identifier === identifier && p.at === until)) return false;
    await saveNotificationPlan(db, { ...request, state: 'scheduled', policyKey: '' });
    for (const prior of await native.pending()) if (prior.reminderId === reminder.id && prior.occurrenceKey === key && prior.identifier !== identifier) {
      await cancelReservation(db,native,prior,now);
    }
    await updateOccurrenceSchedule(db, occurrence, until, identifier, now.toISOString(), true);
    await setOccurrenceSchedule(db, occurrence.id, until, identifier, now.toISOString(), 'snooze');
    await updateSchedule(db, reminder.id, occurrence.scheduledAt, identifier, until);
    await reconcileFollowupWithAdapter(db, { ...reminder, occurrenceKey: key, nextAt: occurrence.scheduledAt }, task, native, now, async operation => operation());
    return (await native.pending()).some(p => p.identifier === identifier && p.at === until);
  });
}

export async function completeFollowupOccurrence(db: SQLiteDatabase, reminderId: string, key: string, native: FollowupNativeAdapter, at: string, run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue): Promise<boolean> {
  return (await run(async () => {
    const occurrence = await getOccurrence(db, reminderId, key);
    if (!occurrence) return false;
    // SQLite completion is the durable intent. No native await belongs in this transaction.
    let completed = false;
    await db.withExclusiveTransactionAsync(async tx => {
      completed = await completeStoredOccurrence(tx, occurrence.id, at);
      const reminder = (await listReminders(tx)).find(r => r.id === reminderId);
      if (reminder?.recurrence === 'once' && (!reminder.occurrenceKey || reminder.occurrenceKey === key)) {
        const task = await getTask(tx, reminder.taskId);
        // Repair an interrupted completion, never overwrite a later explicit active edit.
        const newerActiveEdit = task && task.status !== 'completed' && occurrence.completedAt && Date.parse(task.updatedAt) > Date.parse(occurrence.completedAt);
        if (!newerActiveEdit) {
          if (task && !task.deletedAt && task.status !== 'completed') await setTaskStatus(tx, task.id, 'completed', occurrence.completedAt ?? at);
          if (reminder.nextAt || reminder.notificationId || reminder.snoozedUntil) await updateSchedule(tx, reminderId, null, null, null);
        }
      }
    });
    await cleanupCompletedOccurrence(db, reminderId, key, native, new Date(at));
    return completed;
  })) ?? false;
}

/** Called only while holding the existing notification mutation queue. */
export async function cleanupCompletedOccurrence(db: SQLiteDatabase, reminderId: string, key: string, native: FollowupNativeAdapter, now: Date) {
  for (const request of await native.pending()) if (request.reminderId === reminderId && request.occurrenceKey === key) await cancelReservation(db, native, request, now);
  // Missing past requests consume allowance regardless of whether completion came first.
  await recoverFollowupDeliveries(db, native, native.now?.() ?? now);
  for (const plan of await listNotificationPlans(db)) if (plan.reminderId === reminderId && plan.occurrenceKey === key && ['planned','scheduled','failed'].includes(plan.state)) await setNotificationPlanState(db, plan.identifier, 'cancelled');
  const reminder = (await listReminders(db)).find(r => r.id === reminderId);
  if (reminder && native.presented && native.dismiss) {
    for (const request of await native.presented()) if (request.taskId === reminder.taskId && request.reminderId === reminderId && request.occurrenceKey === key) {
      await native.dismiss(request.identifier);
      if ((await native.presented()).some(r => r.identifier === request.identifier)) throw new Error('Presented notification cleanup is not confirmed.');
    }
  }
}

/** Completed occurrence rows survive failed cleanup and process restarts. */
export async function recoverCompletedOccurrences(db: SQLiteDatabase, native: FollowupNativeAdapter, now = new Date()) {
  const pending = await native.pending(), presented = await native.presented?.() ?? [];
  const plans = await listNotificationPlans(db), reminders = await listReminders(db);
  for (const occurrence of await listOccurrences(db)) if (occurrence.status === 'completed') {
    const reminder = reminders.find(r => r.id === occurrence.reminderId);
    const task = reminder?.recurrence === 'once' ? await getTask(db, reminder.taskId) : null;
    const matches = (r: {reminderId: string; occurrenceKey: string}) => r.reminderId === occurrence.reminderId && r.occurrenceKey === occurrence.key;
    const repairTask = task && !task.deletedAt && task.status !== 'completed' && (!occurrence.completedAt || Date.parse(task.updatedAt) <= Date.parse(occurrence.completedAt)) && (!reminder?.occurrenceKey || reminder.occurrenceKey === occurrence.key);
    if (repairTask || pending.some(matches) || presented.some(matches) || plans.some(p => matches(p) && ['planned','scheduled','failed'].includes(p.state))) {
      await completeFollowupOccurrence(db, occurrence.reminderId, occurrence.key, native, now.toISOString(), async operation => operation());
    }
  }
}

export async function cancelFollowupRequests(db: SQLiteDatabase, reminderId: string, native: FollowupNativeAdapter, now = new Date()) {
  for (const request of await native.pending()) if (request.reminderId === reminderId) await cancelReservation(db,native,request,now);
  await recoverFollowupDeliveries(db,native,native.now?.() ?? now);
  for (const plan of await listNotificationPlans(db)) if (plan.reminderId === reminderId && ['scheduled','planned','failed'].includes(plan.state)) await setNotificationPlanState(db, plan.identifier, 'cancelled');
  for (const occurrence of await listOccurrences(db)) if (occurrence.reminderId === reminderId) await setOccurrenceSchedule(db, occurrence.id, null, null, now.toISOString());
  await updateSchedule(db, reminderId, null, null, null);
}
