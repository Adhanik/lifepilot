export type CompletionTarget = 'today' | 'tomorrow' | 'yesterday';
export type CompletionCommand = {
  query: string;
  qualifiedQuery: string | null;
  target: CompletionTarget | null;
};

/** Separates completion wording from task text without interpreting relative title text as a schedule. */
export function parseCompletionCommand(message: string): CompletionCommand | null {
  const text = message.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim();
  let body: string | null = null;

  const direct = text.match(/^(?:please\s+)?(?:complete|finish)\s+(.+)$/i);
  const reported = text.match(/^(?:i\s+(?:have\s+)?(?:completed|finished)|i\s+done|i(?:'|’)ve\s+(?:done|completed|finished))\s+(.+)$/i);
  const marked = text.match(/^(?:please\s+)?(?:mark|make)\s+(.+?)\s+(?:as\s+)?(?:done|complete|completed)\b(.*)$/i);
  if (direct) body = direct[1];
  else if (reported) body = reported[1];
  else if (marked) body = `${marked[1]} ${marked[2]}`;
  if (!body) return null;

  body = body.replace(/^my\s+/i, '').trim();
  if (!body) return null;
  const prefix = body.match(/^(today|tomorrow|yesterday)(?:'|’)s\s+(.+)$/i);
  if (prefix) return command(body, prefix[2], prefix[1]);

  // Both raw and qualified identities are returned. Exact task-title matching decides whether
  // a trailing temporal word belongs to the title or identifies the requested occurrence.
  const suffix = body.match(/^(.*?)(?:\s+(?:for|on)\s+|\s+)(today|tomorrow|yesterday)$/i);
  if (suffix?.[1]) return command(body, suffix[1], suffix[2]);
  return { query: body, qualifiedQuery: null, target: null };
}

function command(query: string, qualifiedQuery: string, target: string): CompletionCommand {
  return { query, qualifiedQuery: qualifiedQuery.trim(), target: target.toLowerCase() as CompletionTarget };
}

export function isUnmatchedCompletionReport(message: string): boolean {
  return /^(?:i\s+(?:have\s+)?(?:completed|finished)|i\s+done|i(?:'|’)ve\s+(?:done|completed|finished))\b/i.test(message.trim());
}
