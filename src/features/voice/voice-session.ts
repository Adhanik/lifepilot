export type VoiceState =
  | "idle"
  | "permission"
  | "listening"
  | "transcribing"
  | "review"
  | "processing"
  | "failure"
  | "cancelled";
/** One capture session. Native callbacks never execute an Assistant operation. */
export class VoiceSession {
  state: VoiceState = "idle";
  partial = "";
  text = "";
  error = "";
  private claimed = false;
  begin() {
    if (this.state !== "idle") return false;
    this.state = "permission";
    return true;
  }
  listen() {
    if (this.state === "permission") this.state = "listening";
  }
  result(text: string, final: boolean) {
    if (!["listening", "transcribing"].includes(this.state)) return;
    this.partial = text;
    if (final) {
      this.text = text.trim();
      this.state = this.text ? "review" : "failure";
      if (!this.text) this.error = "No speech was detected.";
    }
  }
  stop() {
    if (this.state === "listening") this.state = "transcribing";
  }
  end() {
    if (["listening", "transcribing"].includes(this.state))
      this.fail(
        "No final speech was detected. Try again or type your message.",
      );
  }
  fail(message: string) {
    if (this.claimed || this.state === "cancelled" || this.state === "review")
      return;
    this.error = message;
    this.state = "failure";
  }
  edit(text: string) {
    if (["idle", "failure", "review"].includes(this.state)) {
      this.text = text;
      this.state = "review";
      this.error = "";
    }
  }
  submit() {
    if (this.state !== "review" || !this.text.trim() || this.claimed)
      return null;
    this.claimed = true;
    this.state = "processing";
    return this.text.trim();
  }
  cancel() {
    this.state = "cancelled";
    this.text = "";
    this.partial = "";
  }
}
const pending = new Map<string, string>();
export function queueVoiceTranscript(id: string, text: string) {
  if (!text.trim() || pending.has(id)) return false;
  pending.set(id, text.trim());
  return true;
}
export function consumeVoiceTranscript(id: string) {
  const text = pending.get(id);
  pending.delete(id);
  return text;
}
