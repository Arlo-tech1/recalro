
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- Restrict network helpers so browser roles cannot issue arbitrary database HTTP requests.
revoke usage on schema net from public,anon,authenticated;
revoke all on all functions in schema net from public,anon,authenticated;
revoke all on all tables in schema net from public,anon,authenticated;

