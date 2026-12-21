BEGIN;
CREATE SCHEMA IF NOT EXISTS lifepilot_gateway;
REVOKE ALL ON SCHEMA lifepilot_gateway FROM PUBLIC;
CREATE TABLE IF NOT EXISTS lifepilot_gateway.policy (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), enabled boolean NOT NULL DEFAULT false,
 user_daily_requests integer NOT NULL DEFAULT 0 CHECK(user_daily_requests>=0),
 user_daily_micros bigint NOT NULL DEFAULT 0 CHECK(user_daily_micros>=0),
 global_daily_micros bigint NOT NULL DEFAULT 0 CHECK(global_daily_micros>=0),
 global_monthly_micros bigint NOT NULL DEFAULT 0 CHECK(global_monthly_micros>=0),
 user_concurrency integer NOT NULL DEFAULT 0 CHECK(user_concurrency BETWEEN 0 AND 20),
 global_concurrency integer NOT NULL DEFAULT 0 CHECK(global_concurrency BETWEEN 0 AND 100),
 input_micros_per_million bigint NOT NULL DEFAULT 0 CHECK(input_micros_per_million>=0),
 output_micros_per_million bigint NOT NULL DEFAULT 0 CHECK(output_micros_per_million>=0),
 reservation_ttl_seconds integer NOT NULL DEFAULT 300 CHECK(reservation_ttl_seconds BETWEEN 30 AND 900)
);
INSERT INTO lifepilot_gateway.policy(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS lifepilot_gateway.principals (
 subject uuid PRIMARY KEY, enabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS lifepilot_gateway.revoked_sessions (
 -- Revocation must survive later principal enrollment; it cannot depend on an allowlist row.
 subject uuid NOT NULL, session_id uuid NOT NULL,
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(subject,session_id)
);
CREATE TABLE IF NOT EXISTS lifepilot_gateway.requests (
 subject uuid NOT NULL REFERENCES lifepilot_gateway.principals(subject), request_id text NOT NULL CHECK(length(request_id) BETWEEN 8 AND 128),
 session_id uuid NOT NULL, fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 state text NOT NULL CHECK(state IN('reserved','dispatched','completed','completed_unmetered','uncertain','cancelled')),
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(), settled_at timestamptz,
 lease_until timestamptz NOT NULL, reserved_micros bigint NOT NULL CHECK(reserved_micros>0),
 charged_micros bigint NOT NULL CHECK(charged_micros>=0),
 input_price bigint NOT NULL, output_price bigint NOT NULL,
 input_tokens integer, output_tokens integer,
 PRIMARY KEY(subject,request_id)
);
CREATE INDEX IF NOT EXISTS gateway_request_period_idx ON lifepilot_gateway.requests(reserved_at,settled_at);
CREATE INDEX IF NOT EXISTS gateway_request_lease_idx ON lifepilot_gateway.requests(lease_until) WHERE state IN('reserved','dispatched','uncertain');
REVOKE ALL ON ALL TABLES IN SCHEMA lifepilot_gateway FROM PUBLIC;
-- Managed services may have explicit default grants in addition to PUBLIC grants.
DO $$ DECLARE role_name text; BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   EXECUTE format('REVOKE ALL ON SCHEMA lifepilot_gateway FROM %I',role_name);
   EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA lifepilot_gateway FROM %I',role_name);
  END IF;
 END LOOP;
END $$;
COMMIT;
