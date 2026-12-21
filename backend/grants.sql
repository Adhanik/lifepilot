-- Operator template after creating a dedicated LOGIN role via the managed secret UI.
-- Not automatically executed. Do not use the database owner as the runtime credential.
GRANT USAGE ON SCHEMA lifepilot_gateway TO lifepilot_gateway_runtime;
GRANT SELECT ON lifepilot_gateway.policy, lifepilot_gateway.principals,
  lifepilot_gateway.revoked_sessions, lifepilot_gateway.requests TO lifepilot_gateway_runtime;
GRANT INSERT,UPDATE ON lifepilot_gateway.requests TO lifepilot_gateway_runtime;
GRANT INSERT ON lifepilot_gateway.revoked_sessions TO lifepilot_gateway_runtime;
GRANT UPDATE(enabled) ON lifepilot_gateway.policy TO lifepilot_gateway_runtime;
-- No DELETE, schema DDL, principal enrollment or quota/price editing permission.
