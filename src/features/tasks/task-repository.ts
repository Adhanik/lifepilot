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

export async function updateTask(db: SQLiteDatabase, id: string, input: TaskInput, timestamp: string): Promise<void> {
  await db.runAsync(
    `UPDATE tasks SET title = ?, description = ?, category = ?, priority = ?, status = ?, due_at = ?, due_has_time = ?,
       updated_at = ?, completed_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL`,
    input.title, input.description, input.category, input.priority, input.status, input.dueAt, input.dueHasTime ? 1 : 0,
    timestamp, input.status === 'completed' ? timestamp : null, id,
  );
}

export async function setTaskStatus(db: SQLiteDatabase, id: string, status: TaskStatus, timestamp: string): Promise<void> {
  await db.runAsync(
    `UPDATE tasks SET status = ?, completed_at = ?, updated_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL`,
    status, status === 'completed' ? timestamp : null, timestamp, id,
  );
}

export async function deleteTask(db: SQLiteDatabase, id: string, timestamp: string): Promise<void> {
  await db.runAsync(
    `UPDATE tasks SET deleted_at = ?, updated_at = ?, revision = revision + 1
     WHERE id = ? AND deleted_at IS NULL`,
    timestamp, timestamp, id,
  );
}
