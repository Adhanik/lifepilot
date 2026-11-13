import { resolveTaskDraft } from './task-draft';

export function localTaskProposal(message: string, now = new Date()) {
  return resolveTaskDraft(message, null, now)?.response ?? null;
}
