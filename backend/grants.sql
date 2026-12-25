-- Operator template after creating a dedicated LOGIN role via the managed secret UI.
-- Not automatically executed. Do not use the database owner as the runtime credential.
GRANT USAGE ON SCHEMA lifepilot_gateway TO lifepilot_gateway_runtime;
GRANT SELECT ON lifepilot_gateway.policy, lifepilot_gateway.principals,
  lifepilot_gateway.revoked_sessions, lifepilot_gateway.requests TO lifepilot_gateway_runtime;
GRANT INSERT,UPDATE ON lifepilot_gateway.requests TO lifepilot_gateway_runtime;
GRANT INSERT ON lifepilot_gateway.revoked_sessions TO lifepilot_gateway_runtime;
GRANT UPDATE(enabled) ON lifepilot_gateway.policy TO lifepilot_gateway_runtime;
-- No DELETE, schema DDL or quota/price editing permission. Controlled enrollment grants below.

-- Account lifecycle: runtime can request deletion and disable an enrolled account.
GRANT SELECT,INSERT ON lifepilot_gateway.account_deletions TO lifepilot_gateway_runtime;
GRANT UPDATE(state,requested_at,receipt_hash) ON lifepilot_gateway.account_deletions TO lifepilot_gateway_runtime;
GRANT UPDATE(enabled,budget_key) ON lifepilot_gateway.principals TO lifepilot_gateway_runtime;
-- Worker uses a separate operator credential; no Auth admin secret in runtime/mobile.

GRANT INSERT(subject,enabled,budget_key) ON lifepilot_gateway.principals TO lifepilot_gateway_runtime;
GRANT UPDATE(registration_day,registration_count,registration_last_at) ON lifepilot_gateway.policy TO lifepilot_gateway_runtime;
-- public_registration and registration_daily_limit remain operator-only.
