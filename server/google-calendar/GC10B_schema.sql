-- GC10B: server-only pilot device capability, scan health and exclusive tick lease.
-- No Google event titles, raw FCM tokens or calendar snapshots are stored here.
BEGIN;
CREATE TABLE IF NOT EXISTS public.lubanote_google_alarm_devices_gc10b (
  user_id uuid NOT NULL,
  device_id text NOT NULL,
  token_hash text NOT NULL CHECK(length(token_hash)=64),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,device_id),
  FOREIGN KEY(user_id,device_id) REFERENCES public.lubanote_fcm_tokens(user_id,device_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS public.lubanote_google_alarm_state_gc10b (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_hash text,
  last_sent_at timestamptz,
  last_scan_at timestamptz,
  last_error text,
  device_count integer NOT NULL DEFAULT 0 CHECK(device_count BETWEEN 0 AND 20),
  alarm_count integer NOT NULL DEFAULT 0 CHECK(alarm_count BETWEEN 0 AND 80)
);
CREATE TABLE IF NOT EXISTS public.lubanote_google_alarm_lease_gc10b (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  lease_id text NOT NULL,
  lease_until timestamptz NOT NULL
);
ALTER TABLE public.lubanote_google_alarm_devices_gc10b ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lubanote_google_alarm_state_gc10b ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lubanote_google_alarm_lease_gc10b ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lubanote_google_alarm_devices_gc10b,public.lubanote_google_alarm_state_gc10b,public.lubanote_google_alarm_lease_gc10b FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lubanote_google_alarm_devices_gc10b,public.lubanote_google_alarm_state_gc10b,public.lubanote_google_alarm_lease_gc10b TO service_role;
CREATE OR REPLACE FUNCTION public.lubanote_google_alarm_claim_gc10b(p_lease_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.lubanote_google_alarm_lease_gc10b(singleton,lease_id,lease_until)
  VALUES(true,p_lease_id,now()+interval '120 seconds')
  ON CONFLICT(singleton) DO UPDATE SET lease_id=EXCLUDED.lease_id,lease_until=EXCLUDED.lease_until
  WHERE public.lubanote_google_alarm_lease_gc10b.lease_until < now();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.lubanote_google_alarm_claim_gc10b(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lubanote_google_alarm_claim_gc10b(text) TO service_role;
COMMIT;
