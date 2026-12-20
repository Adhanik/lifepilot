import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modeExplanation, schedulingOverview } from './followup-presentation';
import { defaultFollowupSettings } from './followup-policy';
import { nextReminderLabel, projectReminder } from './reminder-state';
import { followupTestStatus, setFollowupTestEnabled } from './development-followup';
import type { Reminder } from './reminder-model';
import type { StoredOccurrence, NotificationPlan } from './followup-repository';
import type { FollowupRequest } from './followup-engine';
const at='2026-12-06T09:06:00.000Z'; // 14:36 India
const now=new Date('2026-12-06T09:16:00.000Z'); // 14:46
const settings={...defaultFollowupSettings,mode:'persistent' as const,persistentIntervalMinutes:120,dailyNotificationLimit:3,quietHours:{start:'09:00',end:'11:00',timezone:'Asia/Kolkata'}};
const reminder={id:'r',taskId:'t',occurrenceKey:at,nextAt:at,policyGeneration:1,followupMode:null} as Reminder;
const occurrence={id:'o',reminderId:'r',key:at,scheduledAt:at,status:'pending',automaticDelivered:0,nextFollowupAt:at,notificationId:'initial',notificationKind:'initial'} as StoredOccurrence;
const request=(kind:FollowupRequest['kind'],time:string):FollowupRequest=>({identifier:kind,taskId:'t',reminderId:'r',occurrenceKey:at,generation:1,kind,at:time,title:'V2'});

test('V2 explanations distinguish Balanced and inherited Persistent using configured intervals',()=>{
 assert.match(modeExplanation(null,settings),/currently Persistent.*after 30 minutes, then every 2 hours/);
 assert.match(modeExplanation('balanced',settings),/one automatic follow-up after 30 minutes/);
 assert.match(modeExplanation('gentle',settings),/no automatic follow-ups/);
 assert.match(modeExplanation('persistent',settings,60),/every 1 hour/);
 assert.match(modeExplanation(null,settings,120,true),/after 1 minute, then every 2 minutes.*Development/);
});
test('V2 14:46 never labels the elapsed 14:36 initial as next',()=>{
 const projected=projectReminder(reminder,occurrence,now);
 assert.equal(nextReminderLabel(projected,now),'No upcoming notification scheduled');
 const report=schedulingOverview([reminder],[occurrence],[],[request('initial',at)],settings,true,now);
 assert.equal(report.tasks[0].next,null);
 assert.match(report.tasks[0].reason,/cause is not established/);
});
test('V2 exact active native identity is required; actual follow-up replaces initial time',()=>{
 const future='2026-12-06T09:36:00.000Z';
 const report=schedulingOverview([reminder],[occurrence],[],[request('initial',at),request('automatic',future)],settings,true,now);
 assert.equal(report.tasks[0].next?.at,future);
 assert.equal(report.tasks[0].mode,'persistent');
 const stale=schedulingOverview([reminder],[occurrence],[],[{...request('automatic',future),generation:2}],settings,true,now);
 assert.equal(stale.tasks[0].next,null);assert.match(stale.tasks[0].reason,/stale/);
});
test('V2 allowance uses only automatic attempts and accounts for native reservations',()=>{
 const plans=Array.from({length:3},(_,i)=>({identifier:String(i),reminderId:'old',occurrenceKey:at,kind:'automatic',state:'elapsed',at,policyKey:''} as NotificationPlan));
 const exhausted=schedulingOverview([reminder],[occurrence],plans,[],settings,true,now);
 assert.equal(exhausted.used,3);assert.equal(exhausted.remaining,0);assert.match(exhausted.tasks[0].reason,/limit reached/);
 const withoutAuto=plans.map(p=>({...p,kind:'initial' as const}));
 const reserved=schedulingOverview([reminder],[occurrence],withoutAuto,[{...request('automatic','2026-12-06T10:00:00Z'),reminderId:'other'}],settings,true,now);
 assert.equal(reserved.used,0);assert.equal(reserved.reserved,1);assert.equal(reserved.remaining,2);
});
test('V2 historical missing ledger attempts are disclosed rather than assigned an invented day',()=>{
 const report=schedulingOverview([reminder],[{...occurrence,automaticDelivered:4}],[],[],settings,true,now);
 assert.equal(report.legacyUnattributed,4);assert.equal(report.used,0);
});
test('V2 reasons distinguish Gentle, exhausted Balanced, disabled permission and failure',()=>{
 assert.match(schedulingOverview([{...reminder,followupMode:'gentle'}],[occurrence],[],[],settings,true,now).tasks[0].reason,/Gentle/);
 assert.match(schedulingOverview([{...reminder,followupMode:'balanced'}],[{...occurrence,automaticDelivered:1}],[],[],settings,true,now).tasks[0].reason,/already elapsed/);
 assert.match(schedulingOverview([reminder],[occurrence],[],[],settings,false,now).tasks[0].reason,/disabled/);
 const failed={identifier:'failed',reminderId:'r',occurrenceKey:at,kind:'automatic',state:'failed',at:'2026-12-06T10:00:00Z',policyKey:''} as NotificationPlan;
 assert.match(schedulingOverview([reminder],[occurrence],[failed],[],settings,true,now).tasks[0].reason,/failed/);
});
test('V2 override diagnostics identify explicit changes without inventing historical restart causes',()=>{
 (globalThis as any).__DEV__=true;
 try {setFollowupTestEnabled(true);assert.equal(followupTestStatus().enabled,true);assert.match(followupTestStatus().reason,/Explicitly enabled/);
 setFollowupTestEnabled(false);assert.match(followupTestStatus().reason,/Explicitly disabled/);} finally {delete (globalThis as any).__DEV__;}
});

import { spawnSync } from 'node:child_process';
test('V2 fresh JavaScript process disables acceleration and reports unknown prior lifecycle rather than inventing a reset cause',()=>{
 const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',"globalThis.__DEV__=true; const m=await import('./src/features/reminders/development-followup.ts'); console.log(JSON.stringify(m.followupTestStatus()));"],{cwd:process.cwd(),encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 const status=JSON.parse(result.stdout.trim());assert.equal(status.enabled,false);assert.match(status.reason,/cannot be distinguished/);
});
