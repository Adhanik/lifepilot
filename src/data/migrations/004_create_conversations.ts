export const createConversations = `
CREATE TABLE conversations (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  proposal_json TEXT,
  status TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'pending', 'cancelled', 'executed')),
  created_at TEXT NOT NULL
);
CREATE INDEX messages_conversation_idx ON messages(conversation_id, id);
`;
