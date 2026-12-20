export const cloudConsent = `
CREATE TABLE cloud_ai_consent (id INTEGER PRIMARY KEY CHECK (id = 1), enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)), policy_version INTEGER NOT NULL, updated_at TEXT NOT NULL);
INSERT INTO cloud_ai_consent VALUES (1,0,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
`;
