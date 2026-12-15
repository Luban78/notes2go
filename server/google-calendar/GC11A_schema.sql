-- GC11A: additive, nullable columns compatible with existing accounts.
BEGIN;
ALTER TABLE public.lubanote_google_calendar_states
  ADD COLUMN IF NOT EXISTS requested_account_sub text,
  ADD COLUMN IF NOT EXISTS requested_refresh_hash text;
ALTER TABLE public.lubanote_google_calendar_accounts
  ADD COLUMN IF NOT EXISTS calendar_write_granted boolean;
COMMIT;
