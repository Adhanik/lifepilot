export const categories = ['Personal', 'Work', 'Health', 'Home', 'Relationships', 'Other'] as const;
export const priorities = ['none', 'low', 'medium', 'high'] as const;
export const statuses = ['active', 'waiting', 'completed'] as const;

export type Category = (typeof categories)[number];
export type Priority = (typeof priorities)[number];
export type TaskStatus = (typeof statuses)[number];

export type Task = {
  id: string;
  title: string;
  description: string | null;
  category: Category | null;
  priority: Priority;
  status: TaskStatus;
  dueAt: string | null;
  dueHasTime: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deletedAt: string | null;
  revision: number;
};

export type TaskInput = Pick<Task, 'title' | 'description' | 'category' | 'priority' | 'status' | 'dueAt' | 'dueHasTime'>;

export type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  category: Category | null;
  priority: Priority;
  status: TaskStatus;
  due_at: string | null;
  due_has_time: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  deleted_at: string | null;
  revision: number;
};

export function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    dueAt: row.due_at,
    dueHasTime: row.due_has_time === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    deletedAt: row.deleted_at,
    revision: row.revision,
  };
}
