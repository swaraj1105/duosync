import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import {
  RoomApiError,
  roomApiErrorResponse,
  validateRoomCode,
  verifySpotifyIdentity,
} from '@/lib/server-room-auth';
import type { Room } from '@/types';

interface RouteContext {
  params: Promise<{ code: string }>;
}

interface RoomSnapshot {
  current_track_id?: string | null;
  is_playing?: boolean;
  progress_ms?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function getRoomByCode(code: string) {
  const { data: room, error } = await getSupabaseAdminClient()
    .from('rooms')
    .select('id, host_id')
    .eq('code', code)
    .maybeSingle();

  if (error) throw error;
  if (!room) throw new RoomApiError('Room not found.', 404);
  return room;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const { code: rawCode } = await context.params;
    const code = validateRoomCode(rawCode);
    const supabaseAdmin = getSupabaseAdminClient();

    const { data: room, error: joinError } = await supabaseAdmin
      .rpc('join_room_with_capacity', {
        p_code: code,
        p_user_id: identity.id,
        p_display_name: identity.displayName,
        p_avatar_url: identity.avatarUrl,
        p_device_name: 'Web Player',
      })
      .single()
      .overrideTypes<Room>();

    if (joinError) {
      if (joinError.message.includes('Room is full')) {
        throw new RoomApiError('Room is full. Rooms can have up to five people.', 409);
      }
      if (joinError.message.includes('Room not found')) {
        throw new RoomApiError('Room not found.', 404);
      }
      throw joinError;
    }
    if (!room) throw new RoomApiError('Room not found.', 404);

    const { data: members, error: membersError } = await supabaseAdmin
      .from('room_members')
      .select('user_id, display_name, avatar_url, device_name, status, is_host, last_seen')
      .eq('room_id', room.id);
    if (membersError) throw membersError;

    return NextResponse.json({ room, userId: identity.id, members: members ?? [] });
  } catch (error) {
    return roomApiErrorResponse(error, 'Join room API error:');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const { code: rawCode } = await context.params;
    const code = validateRoomCode(rawCode);
    const room = await getRoomByCode(code);
    if (room.host_id !== identity.id) {
      throw new RoomApiError('Only the room host can update playback state.', 403);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new RoomApiError('Invalid playback state.', 400);
    }
    if (!isRecord(body)) throw new RoomApiError('Invalid playback state.', 400);
    const updates: RoomSnapshot = {};

    if ('current_track_id' in body) {
      if (body.current_track_id === null) {
        updates.current_track_id = null;
      } else if (
        typeof body.current_track_id === 'string'
        && body.current_track_id.length <= 255
      ) {
        updates.current_track_id = body.current_track_id;
      } else {
        throw new RoomApiError('Invalid track ID.', 400);
      }
    }
    if ('is_playing' in body) {
      if (typeof body.is_playing !== 'boolean') {
        throw new RoomApiError('Invalid playback status.', 400);
      }
      updates.is_playing = body.is_playing;
    }
    if ('progress_ms' in body) {
      if (
        typeof body.progress_ms !== 'number'
        || !Number.isInteger(body.progress_ms)
        || body.progress_ms < 0
        || body.progress_ms > 86_400_000
      ) {
        throw new RoomApiError('Invalid playback position.', 400);
      }
      updates.progress_ms = body.progress_ms;
    }
    if (Object.keys(updates).length === 0) {
      throw new RoomApiError('No playback state was provided.', 400);
    }

    const { error } = await getSupabaseAdminClient()
      .from('rooms')
      .update(updates)
      .eq('id', room.id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    return roomApiErrorResponse(error, 'Update room API error:');
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const { code: rawCode } = await context.params;
    const code = validateRoomCode(rawCode);
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: room, error: roomError } = await supabaseAdmin
      .from('rooms')
      .select('id, host_id')
      .eq('code', code)
      .maybeSingle();
    if (roomError) throw roomError;
    if (!room) return NextResponse.json({ success: true });

    if (room.host_id === identity.id) {
      const { error } = await supabaseAdmin.from('rooms').delete().eq('id', room.id);
      if (error) throw error;
    } else {
      const { data: member, error: memberError } = await supabaseAdmin
        .from('room_members')
        .delete()
        .eq('room_id', room.id)
        .eq('user_id', identity.id)
        .select('user_id')
        .maybeSingle();
      if (memberError) throw memberError;
      if (!member) return NextResponse.json({ success: true });

      const { error } = await supabaseAdmin
        .from('rooms')
        .update({ guest_id: null })
        .eq('id', room.id)
        .eq('guest_id', identity.id);
      if (error) throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return roomApiErrorResponse(error, 'Leave room API error:');
  }
}
