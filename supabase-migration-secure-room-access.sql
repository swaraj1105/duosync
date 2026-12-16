-- Restrict table access to server-side requests authenticated against Spotify.
-- The browser uses only short-lived, member-scoped JWTs for private Realtime channels.

BEGIN;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rooms, public.room_members FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.rooms, public.room_members TO service_role;

REVOKE ALL ON FUNCTION public.join_room_with_capacity(TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_room_with_capacity(TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.create_room_for_user(
  p_code TEXT,
  p_user_id TEXT,
  p_display_name TEXT,
  p_avatar_url TEXT,
  p_device_name TEXT
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  INSERT INTO public.rooms (
    code,
    host_id,
    current_track_id,
    is_playing,
    progress_ms
  )
  VALUES (
    UPPER(p_code),
    p_user_id,
    NULL,
    FALSE,
    0
  )
  RETURNING * INTO v_room;

  INSERT INTO public.room_members (
    room_id,
    user_id,
    display_name,
    avatar_url,
    device_name,
    status,
    is_host,
    last_seen
  )
  VALUES (
    v_room.id,
    p_user_id,
    COALESCE(NULLIF(p_display_name, ''), 'Anonymous'),
    p_avatar_url,
    p_device_name,
    'synced',
    TRUE,
    v_now
  );

  RETURN NEXT v_room;
END;
$$;

REVOKE ALL ON FUNCTION public.create_room_for_user(TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_room_for_user(TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.can_access_duosync_room_channel()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.room_members AS m
      JOIN public.rooms AS r ON r.id = m.room_id
      WHERE m.user_id = (SELECT auth.jwt() ->> 'sub')
        AND ('room:' || r.code) = (SELECT realtime.topic())
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_duosync_room_channel()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_duosync_room_channel()
  TO anon, authenticated;

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "DuoSync membership gate for realtime"
  ON realtime.messages;
CREATE POLICY "DuoSync membership gate for realtime"
  ON realtime.messages
  AS RESTRICTIVE
  FOR ALL
  TO public
  USING (public.can_access_duosync_room_channel())
  WITH CHECK (public.can_access_duosync_room_channel());

DROP POLICY IF EXISTS "DuoSync room members can receive private channel events"
  ON realtime.messages;
CREATE POLICY "DuoSync room members can receive private channel events"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (public.can_access_duosync_room_channel());

DROP POLICY IF EXISTS "DuoSync room members can send private channel events"
  ON realtime.messages;
CREATE POLICY "DuoSync room members can send private channel events"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_duosync_room_channel());

COMMIT;
