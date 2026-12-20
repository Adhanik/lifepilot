import type { Reminder } from './reminder-model';
import type { Task } from '../tasks/task-model';
import type { StoredOccurrence, NotificationPlan } from './followup-repository';
import { adjustForQuietHours, nextLocalDayStart, type FollowupSettings } from './followup-policy';
import type { FollowupRequest } from './followup-engine';
export type PlanningOccurrence = { reminder: Reminder; task: Task; occurrence: StoredOccurrence };
export type AdmittedRequest = FollowupRequest & { policyKey: string };
const dayFormatters = new Map<string, Intl.DateTimeFormat>();
export function localBudgetDay(at: string | number, timezone: string) {
  if (!dayFormatters.has(timezone)) dayFormatters.set(timezone, new Intl.DateTimeFormat('en-CA',{timeZone:timezone}));
  return dayFormatters.get(timezone)!.format(new Date(at));
}
export function automaticPolicyKey(reminder: Reminder, settings: FollowupSettings, accelerated: boolean) {
  return JSON.stringify(['automatic-v3',reminder.followupMode??settings.mode,settings.balancedIntervalMinutes,accelerated?2:reminder.followupIntervalMinutes??settings.persistentIntervalMinutes,settings.dailyNotificationLimit,settings.quietHours,reminder.policyGeneration??1,accelerated]);
}
/** Pure global admission. No native request exists until its place in this plan is reserved. */
export function planGlobalFollowups(items: PlanningOccurrence[], plans: NotificationPlan[], native: FollowupRequest[], settings: FollowupSettings, now: Date, accelerated: boolean, capacity: number): AdmittedRequest[] {
  const zone=settings.quietHours.timezone, day=(at:string|number)=>localBudgetDay(at,zone);
  const spacing=accelerated?15000:300000, nowMs=now.getTime();
  const active=items.filter(i=>i.occurrence.status==='pending' && i.task.status!=='completed' && !i.task.deletedAt && i.reminder.status!=='disabled');
  const known=new Set(items.map(i=>i.reminder.id));
  // Unknown foreign requests cannot be silently removed; they consume capacity and automatic budget.
  const foreign=native.filter(r=>!known.has(r.reminderId)&&!r.identifier.startsWith('followup:'));
  const admitted: AdmittedRequest[]=[];
  const boundaries=new Map<string,number>();
  const nextDay=(at:number)=>{const d=day(at);if(!boundaries.has(d))boundaries.set(d,nextLocalDayStart(new Date(at),zone).getTime());return boundaries.get(d)!;};
  const used=new Map<string,number>(), oldUsed=new Map<string,number>(), occurrenceDays=new Set<string>();
  const occupied:number[]=[];
  const increment=(m:Map<string,number>,k:string)=>m.set(k,(m.get(k)??0)+1);
  const debit=(p:{at:string;reminderId:string;occurrenceKey:string})=>{
    const d=day(p.at);increment(used,d);occupied.push(Date.parse(p.at));
    occurrenceDays.add(`${p.reminderId}:${p.occurrenceKey}:${d}`);
    if(Date.parse(p.at)-Date.parse(p.occurrenceKey)>24*3600000)increment(oldUsed,d);
  };
  for(const p of plans.filter(p=>p.kind==='automatic'&&p.state==='elapsed'))debit(p);
  for(const p of foreign.filter(p=>p.kind==='automatic'&&!plans.some(q=>q.identifier===p.identifier&&q.state==='elapsed')))debit(p);
  const make=(i:PlanningOccurrence,kind:FollowupRequest['kind'],at:string,policyKey:string):AdmittedRequest=>{
    const equivalent=native.find(p=>p.reminderId===i.reminder.id&&p.taskId===i.task.id&&p.occurrenceKey===i.occurrence.key&&p.kind===kind&&p.at===at&&p.generation===(i.reminder.policyGeneration??1));
    const prior=plans.find(p=>p.reminderId===i.reminder.id&&p.occurrenceKey===i.occurrence.key&&p.kind===kind&&p.at===at&&p.policyKey===policyKey&&p.state!=='elapsed');
    return {identifier:equivalent?.identifier??prior?.identifier??`followup:${i.reminder.id}:${i.occurrence.key}:${kind}:${at}`,reminderId:i.reminder.id,taskId:i.task.id,occurrenceKey:i.occurrence.key,generation:i.reminder.policyGeneration??1,kind,at,title:i.task.title,policyKey};
  };
  for(const i of active.sort((a,b)=>a.occurrence.scheduledAt.localeCompare(b.occurrence.scheduledAt)||a.reminder.id.localeCompare(b.reminder.id))){
    const snooze=i.occurrence.snoozedUntil;
    if(snooze&&Date.parse(snooze)>nowMs)admitted.push(make(i,'snooze',snooze,''));
    else if(!i.occurrence.initialDeliveredAt&&Date.parse(i.occurrence.scheduledAt)>nowMs)admitted.push(make(i,'initial',i.occurrence.scheduledAt,''));
  }
  // Explicit requests always get first claim on native capacity, including beyond the automatic horizon.
  const maxCount=Math.max(0,capacity-foreign.length);
  // A newly created explicit request must not evict another already confirmed initial or snooze.
  admitted.sort((a,b)=>Number(native.some(r=>r.identifier===b.identifier&&r.at===b.at))-Number(native.some(r=>r.identifier===a.identifier&&r.at===a.at))||a.at.localeCompare(b.at)||a.identifier.localeCompare(b.identifier));
  admitted.splice(maxCount);
  const states=active.filter(i=>(i.reminder.followupMode??settings.mode)!=='gentle'&&!((i.reminder.followupMode??settings.mode)==='balanced'&&i.occurrence.automaticDelivered>=1)).map(i=>({i,count:i.occurrence.automaticDelivered,round:0,cursor:Date.parse(i.occurrence.snoozedUntil??i.occurrence.lastDeliveryAt??i.occurrence.scheduledAt),floor:0,finished:false}));
  for(let iteration=0;iteration<10000&&admitted.length<maxCount;iteration++){
    const candidates=states.filter(s=>!s.finished).flatMap(s=>{
      for(let searchDay=0;searchDay<4;searchDay++){
      const {i}=s, mode=i.reminder.followupMode??settings.mode;
      if(mode==='balanced'&&s.count>=1){s.finished=true;return [];}
      const interval=(s.count===0?settings.balancedIntervalMinutes:accelerated?2:i.reminder.followupIntervalMinutes??settings.persistentIntervalMinutes)*60000;
      const key=automaticPolicyKey(i.reminder,settings,accelerated);
      const retained=plans.filter(p=>p.reminderId===i.reminder.id&&p.occurrenceKey===i.occurrence.key&&p.kind==='automatic'&&p.policyKey===key&&['planned','scheduled','failed'].includes(p.state)&&Date.parse(p.at)>nowMs&&Date.parse(p.at)>=s.cursor+interval&&Date.parse(p.at)>=s.floor).sort((a,b)=>a.at.localeCompare(b.at))[0];
      let at=retained?Date.parse(retained.at):Math.max(s.cursor, s.round===0?nowMs:s.cursor)+interval;
      at=adjustForQuietHours(new Date(Math.max(at,s.floor)),settings.quietHours).getTime();
      for(let n=0;n<1000;n++){
        const clash=occupied.filter(t=>Math.abs(t-at)<spacing).sort((a,b)=>a-b).at(-1);
        if(clash===undefined)break;
        at=adjustForQuietHours(new Date(clash+spacing),settings.quietHours).getTime();
      }
      if(at>Math.max(nowMs,Date.parse(i.occurrence.snoozedUntil??i.occurrence.scheduledAt))+48*3600000){s.finished=true;return [];}
      const aged=at-Date.parse(i.occurrence.scheduledAt)>24*3600000, d=day(at);
      if((used.get(d)??0)>=settings.dailyNotificationLimit || (aged&&((oldUsed.get(d)??0)>=Math.floor(settings.dailyNotificationLimit*0.2)||occurrenceDays.has(`${i.reminder.id}:${i.occurrence.key}:${d}`)))){
        s.floor=nextDay(at);continue;
      }
      return [{s,at,aged,d,key,priority:aged?2:s.count===0?0:1}];
      }
      s.finished=true;return [];
    });
    if(!candidates.length){if(states.every(s=>s.finished))break;continue;}
    candidates.sort((a,b)=>a.priority-b.priority||a.s.round-b.s.round||(a.aged?Date.parse(a.s.i.occurrence.lastDeliveryAt??a.s.i.occurrence.scheduledAt)-Date.parse(b.s.i.occurrence.lastDeliveryAt??b.s.i.occurrence.scheduledAt):a.at-b.at)||a.s.i.reminder.id.localeCompare(b.s.i.reminder.id));
    const c=candidates[0],at=new Date(c.at).toISOString();
    admitted.push(make(c.s.i,'automatic',at,c.key));debit({at,reminderId:c.s.i.reminder.id,occurrenceKey:c.s.i.occurrence.key});
    c.s.cursor=c.at;c.s.count++;c.s.round++;c.s.floor=0;
  }
  return admitted;
}
