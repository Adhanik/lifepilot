import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceSession } from "./voice-session";
import { handleAssistantMessage } from "../assistant/assistant-flow";
import type { Task } from "../tasks/task-model";
const now = new Date(2026, 10, 30, 10);
const task = {
  id: "john",
  title: "Call John",
  status: "active",
  dueAt: new Date(2026, 10, 30, 17).toISOString(),
  dueHasTime: true,
  priority: "none",
  category: null,
  description: null,
  revision: 1,
} as Task;
for (const command of [
  "Remind me to drink water every day at 9 PM",
  "Move my Call John task to tomorrow at 5 PM",
  "Complete Call John task",
  "What tasks do I have today?",
])
  test("final voice uses the unchanged text pipeline: " + command, () => {
    const s = new VoiceSession();
    s.begin();
    s.listen();
    s.result(command.slice(0, 12), false);
    assert.equal(s.submit(), null);
    s.result(command, true);
    const final = s.submit()!;
    const result = handleAssistantMessage(final, null, [task], {}, now);
    assert.ok(result);
    assert.deepEqual(
      result,
      handleAssistantMessage(command, null, [task], {}, now),
    );
    assert.equal(s.submit(), null);
  });
