-- Remove stale guest memberships and abandoned rooms on a daily schedule.
-- Run this migration in the Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE INDEX IF NOT EXISTS idx_rooms_updated_at
  ON public.rooms(updated_at);

CREATE OR REPLACE FUNCTION public.cleanup_duosync_rooms()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
BEGIN
  DELETE FROM public.room_members AS m
    USING public.rooms AS r
    WHERE m.room_id = r.id
      AND m.user_id <> r.host_id
      AND (m.last_seen IS NULL OR m.last_seen < v_now - INTERVAL '5 minutes');

  DELETE FROM public.rooms AS r
    WHERE r.updated_at < v_now - INTERVAL '24 hours'
      AND NOT EXISTS (
        SELECT 1
          FROM public.room_members AS m
          WHERE m.room_id = r.id
            AND m.last_seen >= v_now - INTERVAL '5 minutes'
      );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_duosync_rooms() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule(jobid)
  FROM cron.job
  WHERE jobname = 'duosync-room-cleanup';

SELECT cron.schedule(
  'duosync-room-cleanup',
  '0 3 * * *',
  'SELECT public.cleanup_duosync_rooms();'
);
