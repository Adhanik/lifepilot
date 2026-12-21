-- Read-only operational views. Run with authorized operator credentials, never ship to clients.
SELECT enabled,user_daily_requests,user_daily_micros,global_daily_micros,global_monthly_micros,
       user_concurrency,global_concurrency FROM lifepilot_gateway.policy;
SELECT state,count(*) AS requests,sum(charged_micros) AS micro_usd,
       min(reserved_at) AS oldest FROM lifepilot_gateway.requests GROUP BY state;
SELECT count(*) AS unresolved, min(reserved_at) AS oldest
FROM lifepilot_gateway.requests WHERE state IN ('dispatched','uncertain');
-- Session IDs/request IDs and email addresses are intentionally absent from this aggregate report.
