export const addDueTimePrecision = `
ALTER TABLE tasks ADD COLUMN due_has_time INTEGER NOT NULL DEFAULT 1 CHECK (due_has_time IN (0, 1));
`;
