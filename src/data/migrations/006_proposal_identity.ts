export const addProposalIdentity = `
ALTER TABLE messages ADD COLUMN proposal_id TEXT;
ALTER TABLE messages ADD COLUMN task_id TEXT;
CREATE INDEX messages_proposal_idx ON messages(proposal_id);
`;
