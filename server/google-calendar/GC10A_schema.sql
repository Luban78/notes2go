-- GC10A: account-wide alarm preferences only. No jobs, tokens, titles or alarms.
BEGIN;
CREATE TABLE IF NOT EXISTS public.lubanote_google_reminder_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  minutes_before integer NOT NULL DEFAULT 10 CHECK (minutes_before BETWEEN 1 AND 1440),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.lubanote_google_event_reminder_preferences (
  user_id uuid NOT NULL,
  google_sub text NOT NULL,
  calendar_id text NOT NULL CHECK (length(calendar_id) BETWEEN 1 AND 1024),
  event_id text NOT NULL CHECK (length(event_id) BETWEEN 1 AND 1024),
  mode text NOT NULL CHECK (mode IN ('off','custom')),
  minutes_before integer CHECK (minutes_before BETWEEN 1 AND 1440),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,google_sub,calendar_id,event_id),
  FOREIGN KEY (user_id,google_sub) REFERENCES public.lubanote_google_calendar_accounts(user_id,google_sub) ON DELETE CASCADE,
  CHECK ((mode='off' AND minutes_before IS NULL) OR (mode='custom' AND minutes_before IS NOT NULL))
);
ALTER TABLE public.lubanote_google_reminder_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lubanote_google_event_reminder_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lubanote_google_reminder_preferences,public.lubanote_google_event_reminder_preferences FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lubanote_google_reminder_preferences,public.lubanote_google_event_reminder_preferences TO service_role;
COMMIT;
