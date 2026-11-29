import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTaskEdit } from './task-edit';
import { resolveTaskDraft } from './task-draft';
import type { Task } from '../tasks/task-model';
const now = new Date(2026, 10, 29, 12);
const task: Task = { id: 'john', title: 'Call John in 2 days', dueAt: new Date(2026, 10, 30, 17).toISOString(), dueHasTime: true, status: 'active', priority: 'none', description: null, category: null, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
test('physical reschedule to day after tomorrow crosses November boundary', () => {
 const response = resolveTaskEdit('Move my Call John in 2 days task to day after tomorrow at 5 PM.', [task], {}, now);
 assert.equal(response?.type, 'proposal');
 if (response?.type !== 'proposal' || response.action.type !== 'update_task') assert.fail('Expected reschedule');
 assert.equal(response.action.task.dueAt, new Date(2026,11,1,17).toISOString());
 assert.equal(response.action.task.title, task.title);
});
for (const [phrase, date] of [['today',new Date(2026,10,29,17)], ['tomorrow',new Date(2026,10,30,17)], ['day after tomorrow',new Date(2026,11,1,17)], ['in 2 days',new Date(2026,11,1,17)], ['in 3 days',new Date(2026,11,2,17)], ['1 December 2026',new Date(2026,11,1,17)], ['2026-12-01',new Date(2026,11,1,17)]] as const) {
 test('creation date '+phrase, () => {
  const response=resolveTaskDraft('Remind me to Call John '+phrase+' at 5 PM',null,now)?.response;
  if(response?.type!=='proposal'||response.action.type!=='create_task') assert.fail('Expected creation');
  assert.equal(response.action.task.dueAt,date.toISOString());
 });
}
test('unchanged reschedule is read-only',()=>{
 assert.equal(resolveTaskEdit('Move my Call John in 2 days task to tomorrow at 5 PM',[task],{},now)?.type,'answer');
});
test('relative local calendar arithmetic crosses year and DST boundaries',()=>{
 for (const clock of [new Date(2026,11,31,12),new Date(2027,2,13,12)]) {
  const response=resolveTaskDraft('Remind me to Walk day after tomorrow at 5 PM',null,clock)?.response;
  if(response?.type!=='proposal'||response.action.type!=='create_task') assert.fail('Expected proposal');
  assert.equal(response.action.task.dueAt,new Date(clock.getFullYear(),clock.getMonth(),clock.getDate()+2,17).toISOString());
 }
});
test('invalid and ambiguous calendar dates clarify',()=>{
 for(const phrase of ['31 November 2026','12/01/2026']) {
  assert.equal(resolveTaskDraft('Remind me to Walk '+phrase+' at 5 PM',null,now)?.response.type,'clarification');
 }
});
test('conflicting destination dates require clarification',()=>{
 assert.equal(resolveTaskDraft('Remind me to Walk tomorrow in 3 days at 5 PM',null,now)?.response.type,'clarification');
});
