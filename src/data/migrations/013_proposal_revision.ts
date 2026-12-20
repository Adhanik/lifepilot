export const proposalRevision = `
ALTER TABLE messages ADD COLUMN expected_revision INTEGER;
ALTER TABLE messages ADD COLUMN execution_token TEXT;
`;
