import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSerialQueue, settleNativeNotification } from './native-notification-timeout';

test('native notification success and failure preserve their outcomes', async () => {
  assert.equal(await settleNativeNotification(Promise.resolve(true), false, 50), true);
  assert.equal(await settleNativeNotification(Promise.reject(new Error('unavailable')), false, 50), false);
});

test('a native notification that never settles does not block task persistence', async () => {
  const never = new Promise<boolean>(() => undefined);
  assert.equal(await settleNativeNotification(never, false, 20), false);
  assert.equal(await settleNativeNotification(Promise.resolve(true), false, 50), true);
});
test('caller timeout never overlaps native work or its late-completion cleanup', async () => {
  const queue = createSerialQueue(5);
  const events: string[] = [];
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => { finish = resolve; });
  const first = queue(async () => { events.push('schedule:start'); await delayed; events.push('schedule:late'); }, async () => { events.push('reconcile'); });
  const second = queue(async () => { events.push('next:schedule'); });
  assert.equal(await first, undefined);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(events, ['schedule:start']);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await second, undefined);
  assert.deepEqual(events, ['schedule:start', 'schedule:late', 'reconcile', 'next:schedule']);
});

test('cleanup failure does not allow overlapping native work', async () => {
  const queue = createSerialQueue(5);
  const events: string[] = [];
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => { finish = resolve; });
  await queue(async () => { events.push('schedule:start'); await delayed; events.push('schedule:late'); }, async () => { throw new Error('retry later'); });
  const next = queue(async () => { events.push('next'); });
  assert.deepEqual(events, ['schedule:start']);
  finish();
  await next;
  assert.deepEqual(events, ['schedule:start', 'schedule:late', 'next']);
});


test('tracked queue distinguishes timeout-pending from actual late completion',async()=>{
 const queue=createSerialQueue(5);let finish!:()=>void;const work=new Promise<void>(r=>{finish=r;});
 assert.equal(await queue(()=>work),undefined);assert.equal(queue.status().state,'pending');assert.equal(queue.status().completedAt,null);
 finish();await new Promise(r=>setImmediate(r));assert.equal(queue.status().state,'completed');assert.ok(queue.status().completedAt);
});
test('tracked queue exposes a failure instead of reporting completion',async()=>{
 const queue=createSerialQueue(5);await queue(async()=>{throw new Error('native failed')});assert.equal(queue.status().state,'failed');assert.match(queue.status().lastError!,/native failed/);
});
test('permanently stalled queue stays pending and never overlaps a replacement',async()=>{
 const queue=createSerialQueue(5);let replacements=0;await queue(()=>new Promise<void>(()=>{}));await queue(async()=>{replacements++;});assert.equal(queue.status().state,'pending');assert.equal(replacements,0);
});

test('settlement observer runs after late cleanup, never at timeout, and cannot alter queue outcome', async () => {
 const q=createSerialQueue(5);let finish!:()=>void;const events:string[]=[];
 await q(()=>new Promise<void>(r=>finish=r),async()=>{events.push('cleanup');},()=>{events.push('settled');throw Error('observer');});
 assert.deepEqual(events,[]);finish();await new Promise(r=>setImmediate(r));
 assert.deepEqual(events,['cleanup','settled']);assert.equal(q.status().state,'completed');
 assert.equal(await q(async()=>true),true);
});

test('coalesced reconciliation has at most one successor and never overlaps after timeout',async()=>{
 const q=createSerialQueue(10);let release!:()=>void;let calls=0,concurrent=0,peak=0;
 const op=async()=>{calls++;peak=Math.max(peak,++concurrent);if(calls===1)await new Promise<void>(r=>release=r);concurrent--;return true;};
 const first=q(op,undefined,undefined,{key:'reconcile',name:'reconcile'});await new Promise(r=>setImmediate(r));
 const more=Array.from({length:20},()=>q(op,undefined,undefined,{key:'reconcile',name:'reconcile'}));
 await Promise.all([first,...more]);assert.equal(q.status().pending,2);assert.equal(calls,1);
 assert.equal(q.status().recent.some(e=>e.state==='caller-timeout'&&e.cancelled===false),true);
 release();await new Promise(r=>setImmediate(r));assert.equal(calls,2);assert.equal(peak,1);assert.equal(q.status().pending,0);
});
test('active snapshot requests share work, read failures do not erase mutation failures',async()=>{
 const q=createSerialQueue(10);await q(async()=>{throw Error('mutation failed');});let calls=0,release!:()=>void;
 const op=async()=>{calls++;await new Promise<void>(r=>release=r);return 7;};
 const a=q(op,undefined,undefined,{key:'read',joinActive:true,readOnly:true});await new Promise(r=>setImmediate(r));
 const b=q(op,undefined,undefined,{key:'read',joinActive:true,readOnly:true});await Promise.all([a,b]);assert.equal(calls,1);
 release();await new Promise(r=>setImmediate(r));assert.equal(q.status().lastError,'mutation failed');
});
test('synchronous queue rejection releases lane and reports failed operation',async()=>{
 const q=createSerialQueue(10);await q(()=>{throw Error('sync failure');});assert.equal(q.status().state,'failed');assert.equal(await q(async()=>true),true);
});

test('operation tracking keeps queued successor pending after first settlement and preserves independent errors',async()=>{
 const q=createSerialQueue(1000);let release!:()=>void;
 const first=q(async()=>{await new Promise<void>(r=>release=r);throw Error('first failed');},undefined,undefined,{key:'reconcile',rejectErrors:true});
 await new Promise(r=>setImmediate(r));
 let releaseNext!:()=>void;const successor=q(async()=>new Promise<boolean>(r=>releaseNext=()=>r(true)),undefined,undefined,{key:'reconcile',rejectErrors:true});
 const successorId=q.operationStatus('reconcile')!.id;
 const rejected=assert.rejects(first,/first failed/);release();await rejected;await new Promise(r=>setImmediate(r));
 assert.equal(q.operationStatus('reconcile')!.id,successorId);assert.equal(q.operationStatus('reconcile')!.state,'running');
 releaseNext();await successor;await new Promise(r=>setImmediate(r));assert.equal(q.operationStatus('reconcile')!.state,'completed');
});
