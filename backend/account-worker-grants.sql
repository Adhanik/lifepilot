-- Create this dedicated LOGIN with a protected password first. Operator-only provisioning.
-- Separate from migration-owner and gateway runtime; no DDL, no budget modification.
GRANT USAGE ON SCHEMA lifepilot_gateway TO lifepilot_account_worker;
GRANT SELECT,DELETE ON lifepilot_gateway.account_deletions, lifepilot_gateway.requests,
 lifepilot_gateway.principals,lifepilot_gateway.revoked_sessions TO lifepilot_account_worker;
GRANT UPDATE(state,deleted_at,attempts,retry_at,lease_until,claim) ON lifepilot_gateway.account_deletions TO lifepilot_account_worker;
GRANT UPDATE(request_id,session_id,fingerprint,privacy_scrubbed) ON lifepilot_gateway.requests TO lifepilot_account_worker;
