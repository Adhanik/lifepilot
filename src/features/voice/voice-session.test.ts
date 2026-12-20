import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VoiceSession,
  queueVoiceTranscript,
  consumeVoiceTranscript,
} from "./voice-session";
test("partial transcripts never submit; final transcript requires an explicit submit", () => {
  const s = new VoiceSession();
  s.begin();
  s.listen();
  s.result("Complete Vit", false);
  assert.equal(s.submit(), null);
  s.result("Complete Vit D for today", true);
  assert.equal(s.state, "review");
  assert.equal(s.submit(), "Complete Vit D for today");
  assert.equal(s.submit(), null);
});
test("duplicate finals and callbacks after submission cannot change a reviewed operation", () => {
  const s = new VoiceSession();
  s.begin();
  s.listen();
  s.result("first", true);
  s.result("second", true);
  assert.equal(s.submit(), "first");
  s.result("third", true);
  assert.equal(s.text, "first");
});
test("cancel rejects delayed permission and recognition results", () => {
  const s = new VoiceSession();
  s.begin();
  assert.equal(s.begin(), false);
  s.cancel();
  s.listen();
  s.result("Never execute", true);
  assert.equal(s.state, "cancelled");
  assert.equal(s.submit(), null);
});
test("silence, denial and interruption allow explicit typed fallback", () => {
  for (const reason of ["denied", "interrupted", "unavailable"]) {
    const s = new VoiceSession();
    s.begin();
    s.fail(reason);
    assert.equal(s.submit(), null);
    s.edit("What tasks do I have today?");
    assert.equal(s.submit(), "What tasks do I have today?");
  }
});
test("stop waits for final result, end without final fails safely", () => {
  const s = new VoiceSession();
  s.begin();
  s.listen();
  s.result("partial", false);
  s.stop();
  assert.equal(s.state, "transcribing");
  assert.equal(s.submit(), null);
  s.end();
  assert.equal(s.state, "failure");
  assert.equal(s.text, "");
});
test("handoff is consumed once and does not persist audio or transcript separately", () => {
  assert.equal(queueVoiceTranscript("test-session", "query"), true);
  assert.equal(queueVoiceTranscript("test-session", "duplicate"), false);
  assert.equal(consumeVoiceTranscript("test-session"), "query");
  assert.equal(consumeVoiceTranscript("test-session"), undefined);
});
