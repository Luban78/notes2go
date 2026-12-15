-- GC11B service-only freeze read. No tables or user-data changes.
BEGIN;
CREATE OR REPLACE FUNCTION public.lubanote_google_write_allowed_gc11b()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT COALESCE((SELECT frozen IS FALSE FROM lubanote_migration_internal.write_freeze_state WHERE singleton=true),false) $$;
REVOKE ALL ON FUNCTION public.lubanote_google_write_allowed_gc11b() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lubanote_google_write_allowed_gc11b() TO service_role;
COMMIT;
