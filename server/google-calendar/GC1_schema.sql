-- GC1: separate Google account grants, never LubaNote login credentials.
BEGIN;
CREATE TABLE IF NOT EXISTS public.lubanote_google_calendar_states (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  state_hash text UNIQUE NOT NULL CHECK (length(state_hash)=64),
  verifier text NOT NULL CHECK (length(verifier) BETWEEN 43 AND 128),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.lubanote_google_calendar_accounts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  google_sub text NOT NULL,
  email text NOT NULL,
  refresh_cipher text NOT NULL,
  selected_calendars jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(selected_calendars)='array'),
  selected_tasklists jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(selected_tasklists)='array'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,google_sub)
);
ALTER TABLE public.lubanote_google_calendar_accounts ADD COLUMN IF NOT EXISTS selected_tasklists jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(selected_tasklists)='array');
ALTER TABLE public.lubanote_google_calendar_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lubanote_google_calendar_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lubanote_google_calendar_states,public.lubanote_google_calendar_accounts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lubanote_google_calendar_states,public.lubanote_google_calendar_accounts TO service_role;
COMMIT;
