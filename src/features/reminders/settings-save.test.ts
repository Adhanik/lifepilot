import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsSaver} from './settings-save';
import {defaultFollowupSettings as settings} from './followup-policy';
import {nextReminderLabel} from './reminder-state';
const tick=()=>new Promise(r=>setImmediate(r));
for(const outcome of ['hang','reject','success'])test(`settings persisted independently of native ${outcome}`,async()=>{
 let saved=false,published=false;const messages:string[]=[];
 const save=createSettingsSaver(async()=>{saved=true;},()=>{published=true;},async()=>{if(outcome==='hang')await new Promise(()=>{});if(outcome==='reject')throw Error('native failed');},s=>messages.push(s));
 await save(settings);await tick();assert.ok(saved&&published);assert.match(messages.at(-1)!,outcome==='hang'?/pending/:outcome==='reject'?/Settings saved.*failed/:/completed/);
});
test('settings write failure is distinct and never starts reconciliation',async()=>{
 let calls=0;const save=createSettingsSaver(async()=>{throw Error('SQLite failure');},()=>assert.fail(),async()=>{calls++;},()=>assert.fail());
 await assert.rejects(save(settings),/SQLite/);assert.equal(calls,0);
});
test('concurrent settings writes serialize and late old reconciliation cannot overwrite newest feedback',async()=>{
 const persisted:string[]=[],messages:string[]=[];let release!:()=>void;let calls=0;
 const save=createSettingsSaver(async s=>{persisted.push(s.mode);},()=>{},async()=>{if(++calls===1)await new Promise<void>(r=>release=r);else throw Error('latest failed');},s=>messages.push(s));
 await Promise.all([save({...settings,mode:'gentle'}),save({...settings,mode:'persistent'})]);await tick();assert.deepEqual(persisted,['gentle','persistent']);
 const latest=messages.at(-1);release();await tick();assert.equal(messages.at(-1),latest);assert.match(latest!,/failed/);
});
test('unverified scheduling cannot be presented as confirmed unscheduled or permanent checking',()=>{
 const label=nextReminderLabel({notificationVerification:'unverified',nextNotificationAt:null,notificationReason:'Native scheduling has not been verified.'} as any);
 assert.match(label,/unverified/);assert.doesNotMatch(label,/No upcoming|Checking/);
 assert.match(nextReminderLabel({notificationVerification:'verified',nextNotificationAt:null} as any),/No upcoming/);
});

import {partialLedgerAccounting} from './followup-presentation';
test('partial diagnostics use local midnight boundaries without treating pending elapsed-time reservations as delivered',()=>{
 const s={...settings,quietHours:{...settings.quietHours,timezone:'Asia/Kolkata'}};
 const plans=[{identifier:'prior',kind:'automatic',state:'elapsed',at:'2026-12-08T18:20:00Z'},
 {identifier:'midnight',kind:'automatic',state:'scheduled',at:'2026-12-08T18:30:00Z'},
 {identifier:'later',kind:'automatic',state:'planned',at:'2026-12-08T18:35:00Z'}] as any;
 const before=partialLedgerAccounting(plans,s,new Date('2026-12-08T18:29:00Z'));
 const after=partialLedgerAccounting(plans,s,new Date('2026-12-08T18:31:00Z'));
 assert.equal(before.localDay,'2026-12-08');assert.equal(before.elapsedAutomaticReservations,1);assert.equal(before.futureAutomaticLedgerReservations,0);
 assert.equal(after.localDay,'2026-12-09');assert.equal(after.elapsedAutomaticReservations,0);assert.equal(after.elapsedTimeUnreconciledReservations,1);assert.equal(after.futureAutomaticLedgerReservations,1);assert.equal(after.availableSlots,null);assert.equal(after.deliveryConfirmed,false);
});

test('V8: routine refresh keeps concise snooze with freshness indicator; failed or expired evidence stays unknown',()=>{
 const now=new Date('2026-12-16T12:00:00Z');const reminder={notificationVerification:'verified',notificationVerifiedAt:now.toISOString(),nextNotificationAt:'2026-12-16T12:15:00Z',nextNotificationKind:'snooze'} as any;
 const verified=nextReminderLabel(reminder,now);
 assert.equal(nextReminderLabel({...reminder,notificationVerification:'stale',notificationRefreshing:true},now),verified+' · ↻');
 assert.equal(nextReminderLabel({...reminder,notificationVerification:'stale',notificationRefreshing:false},now),'Notification schedule unverified');
 assert.equal(nextReminderLabel({...reminder,notificationVerification:'stale',notificationRefreshing:true},new Date('2026-12-16T13:00:00Z')),'Notification schedule unverified');
 assert.equal(nextReminderLabel({...reminder,notificationVerification:'unverified',notificationRefreshing:true},now),'Notification schedule unverified');
});
