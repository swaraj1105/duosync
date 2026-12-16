-- Atomically join a room with a maximum of five participants, including the host.
-- Run this migration in the Supabase SQL Editor for existing deployments.
CREATE OR REPLACE FUNCTION public.join_room_with_capacity(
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
  v_guest_count INTEGER;
  v_already_member BOOLEAN;
BEGIN
  SELECT r.*
    INTO v_room
    FROM public.rooms AS r
    WHERE r.code = UPPER(p_code)
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  DELETE FROM public.room_members AS m
    WHERE m.room_id = v_room.id
      AND m.user_id <> v_room.host_id
      AND (m.last_seen IS NULL OR m.last_seen < v_now - INTERVAL '5 minutes');

  SELECT COUNT(DISTINCT m.user_id)::INTEGER
    INTO v_guest_count
    FROM public.room_members AS m
    WHERE m.room_id = v_room.id
      AND m.user_id <> v_room.host_id;

  SELECT EXISTS (
    SELECT 1
      FROM public.room_members AS m
      WHERE m.room_id = v_room.id
        AND m.user_id = p_user_id
  )
    INTO v_already_member;

  IF p_user_id <> v_room.host_id
     AND NOT v_already_member
     AND v_guest_count >= 4 THEN
    RAISE EXCEPTION 'Room is full';
  END IF;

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
    p_user_id = v_room.host_id,
    v_now
  )
  ON CONFLICT (room_id, user_id)
  DO UPDATE SET
    display_name = EXCLUDED.display_name,
    avatar_url = EXCLUDED.avatar_url,
    device_name = EXCLUDED.device_name,
    status = EXCLUDED.status,
    is_host = EXCLUDED.is_host,
    last_seen = EXCLUDED.last_seen;

  IF p_user_id <> v_room.host_id
     AND (
       v_room.guest_id IS NULL
       OR NOT EXISTS (
         SELECT 1
           FROM public.room_members AS m
           WHERE m.room_id = v_room.id
             AND m.user_id = v_room.guest_id
             AND m.user_id <> v_room.host_id
       )
     ) THEN
    UPDATE public.rooms AS r
      SET guest_id = p_user_id
      WHERE r.id = v_room.id;
  END IF;

  RETURN QUERY
    SELECT r.*
      FROM public.rooms AS r
      WHERE r.id = v_room.id;
END;
$$;

REVOKE ALL ON FUNCTION public.join_room_with_capacity(TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_room_with_capacity(TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
