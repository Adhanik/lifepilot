export const addPendingIntents = `
ALTER TABLE conversations ADD COLUMN pending_intent_json TEXT;
`;
