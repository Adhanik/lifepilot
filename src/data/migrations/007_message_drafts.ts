export const addMessageDrafts = `
ALTER TABLE messages ADD COLUMN draft_json TEXT;
ALTER TABLE messages ADD COLUMN undone INTEGER NOT NULL DEFAULT 0;
`;
