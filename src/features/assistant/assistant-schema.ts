import { z } from 'zod';

const reminderInput = z.object({
  offset: z.enum(['due', '15m', '1h', '1d', 'custom']),
  customAt: z.string().datetime().nullable(),
  recurrence: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays']),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
}).strict();
const taskInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).nullable(),
  category: z.enum(['Personal', 'Work', 'Health', 'Home', 'Relationships', 'Other']).nullable(),
  priority: z.enum(['none', 'low', 'medium', 'high']),
  status: z.enum(['active', 'waiting', 'completed']),
  dueAt: z.string().datetime().nullable(),
  dueHasTime: z.boolean(),
}).strict();
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create_task'), task: taskInput, reminder: reminderInput.nullable(), linkedTaskId: z.string().optional() }).strict(),
  z.object({ type: z.literal('update_task'), taskId: z.string().min(1), task: taskInput, reminder: reminderInput.nullable() }).strict(),
  z.object({ type: z.literal('set_status'), taskId: z.string().min(1), status: z.enum(['active', 'waiting', 'completed']), occurrenceKey: z.string().datetime().optional() }).strict(),
  z.object({ type: z.literal('delete_task'), taskId: z.string().min(1) }).strict(),
  z.object({ type: z.literal('snooze'), taskId: z.string().min(1), option: z.enum(['15m', '1h', 'tomorrow']) }).strict(),
  z.object({ type: z.literal('cancel_reminder'), taskId: z.string().min(1) }).strict(),
]);
export const assistantResponseSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer'), message: z.string().min(1).max(6000) }).strict(),
  z.object({ type: z.literal('clarification'), message: z.string().min(1).max(2000) }).strict(),
  z.object({ type: z.literal('proposal'), message: z.string().min(1).max(2000), action }).strict(),
]);
export type AssistantResponse = z.infer<typeof assistantResponseSchema>;
export type AssistantAction = Extract<AssistantResponse, { type: 'proposal' }>['action'];
export type AssistantTaskInput = z.infer<typeof taskInput>;
export type AssistantReminderInput = z.infer<typeof reminderInput>;
