BEGIN;
ALTER TABLE lifepilot_gateway.principals ADD COLUMN IF NOT EXISTS budget_key text;
ALTER TABLE lifepilot_gateway.requests ADD COLUMN IF NOT EXISTS budget_key text;
ALTER TABLE lifepilot_gateway.requests ADD COLUMN IF NOT EXISTS privacy_scrubbed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS gateway_request_budget_idx ON lifepilot_gateway.requests(budget_key);
CREATE TABLE IF NOT EXISTS lifepilot_gateway.account_deletions (
 subject uuid PRIMARY KEY, receipt_hash text NOT NULL UNIQUE CHECK(length(receipt_hash)=64),
 state text NOT NULL CHECK(state IN ('prepared','pending','deleted')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(), deleted_at timestamptz,
 attempts integer NOT NULL DEFAULT 0, retry_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_until timestamptz, claim uuid
);
REVOKE ALL ON lifepilot_gateway.account_deletions FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('REVOKE ALL ON lifepilot_gateway.account_deletions FROM %I',r);
  END IF;
 END LOOP;
END $$;
ALTER TABLE lifepilot_gateway.policy ADD COLUMN IF NOT EXISTS public_registration boolean NOT NULL DEFAULT false;
ALTER TABLE lifepilot_gateway.policy ADD COLUMN IF NOT EXISTS registration_daily_limit integer NOT NULL DEFAULT 20 CHECK(registration_daily_limit BETWEEN 1 AND 100);
ALTER TABLE lifepilot_gateway.policy ADD COLUMN IF NOT EXISTS registration_day date;
ALTER TABLE lifepilot_gateway.policy ADD COLUMN IF NOT EXISTS registration_count integer NOT NULL DEFAULT 0;
ALTER TABLE lifepilot_gateway.policy ADD COLUMN IF NOT EXISTS registration_last_at timestamptz;
COMMIT;
