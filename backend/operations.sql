-- Read-only operational views. Run with authorized operator credentials, never ship to clients.
SELECT enabled,user_daily_requests,user_daily_micros,global_daily_micros,global_monthly_micros,
       user_concurrency,global_concurrency FROM lifepilot_gateway.policy;
SELECT state,count(*) AS requests,sum(charged_micros) AS micro_usd,
       min(reserved_at) AS oldest FROM lifepilot_gateway.requests GROUP BY state;
SELECT count(*) AS unresolved, min(reserved_at) AS oldest
FROM lifepilot_gateway.requests WHERE state IN ('dispatched','uncertain');
-- Session IDs/request IDs and email addresses are intentionally absent from this aggregate report.

-- Account deletion backlog: aggregate only; never publish receipts/subjects/emails.
SELECT state,count(*) AS requests,min(requested_at) AS oldest_request,max(attempts) AS maximum_attempts
FROM lifepilot_gateway.account_deletions GROUP BY state;
SELECT count(*) AS overdue_deletions FROM lifepilot_gateway.account_deletions
WHERE state='pending' AND requested_at<clock_timestamp()-interval '24 hours';
