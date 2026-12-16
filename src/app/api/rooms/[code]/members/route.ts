import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import {
  RoomApiError,
  roomApiErrorResponse,
  validateRoomCode,
  verifySpotifyIdentity,
} from '@/lib/server-room-auth';

interface RouteContext {
  params: Promise<{ code: string }>;
}

const MEMBER_STATUSES = new Set(['synced', 'searching', 'buffering', 'disconnected']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const { code: rawCode } = await context.params;
    const code = validateRoomCode(rawCode);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new RoomApiError('Invalid member status.', 400);
    }
    if (!isRecord(body)) throw new RoomApiError('Invalid member status.', 400);
    if (typeof body.status !== 'string' || !MEMBER_STATUSES.has(body.status)) {
      throw new RoomApiError('Invalid member status.', 400);
    }
    if (
      body.deviceName !== undefined
      && body.deviceName !== null
      && (typeof body.deviceName !== 'string' || body.deviceName.length > 255)
    ) {
      throw new RoomApiError('Invalid device name.', 400);
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: room, error: roomError } = await supabaseAdmin
      .from('rooms')
      .select('id')
      .eq('code', code)
      .maybeSingle();
    if (roomError) throw roomError;
    if (!room) throw new RoomApiError('Room not found.', 404);

    const { data: member, error } = await supabaseAdmin
      .from('room_members')
      .update({
        status: body.status,
        ...(typeof body.deviceName === 'string' || body.deviceName === null
          ? { device_name: body.deviceName }
          : {}),
        last_seen: new Date().toISOString(),
      })
      .eq('room_id', room.id)
      .eq('user_id', identity.id)
      .select('user_id')
      .maybeSingle();
    if (error) throw error;
    if (!member) throw new RoomApiError('You are not a member of this room.', 403);

    return NextResponse.json({ success: true });
  } catch (error) {
    return roomApiErrorResponse(error, 'Update room member API error:');
  }
}
