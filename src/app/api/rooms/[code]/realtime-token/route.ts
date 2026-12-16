import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import {
  createRoomRealtimeJwt,
  RoomApiError,
  roomApiErrorResponse,
  validateRoomCode,
  verifySpotifyIdentity,
} from '@/lib/server-room-auth';

interface RouteContext {
  params: Promise<{ code: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const { code: rawCode } = await context.params;
    const code = validateRoomCode(rawCode);
    const supabaseAdmin = getSupabaseAdminClient();

    const { data: room, error: roomError } = await supabaseAdmin
      .from('rooms')
      .select('id')
      .eq('code', code)
      .maybeSingle();
    if (roomError) throw roomError;
    if (!room) throw new RoomApiError('Room not found.', 404);

    const { data: member, error: memberError } = await supabaseAdmin
      .from('room_members')
      .select('user_id')
      .eq('room_id', room.id)
      .eq('user_id', identity.id)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member) throw new RoomApiError('You are not a member of this room.', 403);

    return NextResponse.json({
      token: createRoomRealtimeJwt(identity.id),
      expiresIn: 900,
    });
  } catch (error) {
    return roomApiErrorResponse(error, 'Realtime authorization API error:');
  }
}
