import type { SQLiteDatabase } from 'expo-sqlite';
import { Task, TaskInput, TaskRow, TaskStatus, toTask } from './task-model';

export async function listTasks(db: SQLiteDatabase): Promise<Task[]> {
  const rows = await db.getAllAsync<TaskRow>(
    `SELECT * FROM tasks
     WHERE deleted_at IS NULL
     ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, updated_at DESC`,
  );
  return rows.map(toTask);
}

export async function getTask(db: SQLiteDatabase, id: string): Promise<Task | null> {
  const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL', id);
  return row ? toTask(row) : null;
}

export async function createTask(db: SQLiteDatabase, id: string, input: TaskInput, timestamp: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO tasks
      (id, title, description, category, priority, status, due_at, due_has_time, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, input.title, input.description, input.category, input.priority, input.status, input.dueAt, input.dueHasTime ? 1 : 0,
    timestamp, timestamp, input.status === 'completed' ? timestamp : null,
  );
}

export async function updateTask(db: SQLiteDatabase, id: string, input: TaskInput, timestamp: string, expectedRevision?: number): Promise<void> {
  const result=await db.runAsync(
    `UPDATE tasks SET title = ?, description = ?, category = ?, priority = ?, status = ?, due_at = ?, due_has_time = ?,
       updated_at = ?, completed_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL ${expectedRevision === undefined ? '' : 'AND revision = ?'}`,
    input.title, input.description, input.category, input.priority, input.status, input.dueAt, input.dueHasTime ? 1 : 0,
    timestamp, input.status === 'completed' ? timestamp : null, id, ...(expectedRevision === undefined ? [] : [expectedRevision]),
  );
  if(expectedRevision!==undefined && result.changes!==1)throw new Error('This task changed since the proposal. Please request the change again.');
}

export async function setTaskStatus(db: SQLiteDatabase, id: string, status: TaskStatus, timestamp: string, expectedRevision?: number): Promise<void> {
  const result=await db.runAsync(
    `UPDATE tasks SET status = ?, completed_at = ?, updated_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL ${expectedRevision === undefined ? '' : 'AND revision = ?'}`,
    status, status === 'completed' ? timestamp : null, timestamp, id, ...(expectedRevision === undefined ? [] : [expectedRevision]),
  );
  if(expectedRevision!==undefined && result.changes!==1)throw new Error('This task changed since the proposal. Please request the change again.');
}

export async function deleteTask(db: SQLiteDatabase, id: string, timestamp: string, expectedRevision?: number): Promise<void> {
  const result=await db.runAsync(
    `UPDATE tasks SET deleted_at = ?, updated_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL ${expectedRevision === undefined ? '' : 'AND revision = ?'}`,
    timestamp, timestamp, id, ...(expectedRevision === undefined ? [] : [expectedRevision]),
  );
  if(expectedRevision!==undefined && result.changes!==1)throw new Error('This task changed since the proposal. Please request the change again.');
}
