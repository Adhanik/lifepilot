import {test} from 'node:test';import assert from 'node:assert/strict';import {runTaskMutation} from './task-mutation-guard';
test('same-task mutations serialize while other tasks remain responsive; failure releases only the settled lane',async()=>{
 const db={};let release!:()=>void;const gate=new Promise<void>(r=>release=r);const events:string[]=[];
 const first=runTaskMutation(db,'a',async()=>{events.push('a1');await gate;throw new Error('injected');});
 const second=runTaskMutation(db,'a',async()=>{events.push('a2');});
 await runTaskMutation(db,'b',async()=>{events.push('b');});assert.deepEqual(events,['a1','b']);
 release();await assert.rejects(first,/injected/);await second;assert.deepEqual(events,['a1','b','a2']);
});
