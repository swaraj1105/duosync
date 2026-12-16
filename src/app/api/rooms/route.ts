import { randomInt } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import { roomApiErrorResponse, verifySpotifyIdentity } from '@/lib/server-room-auth';
import type { Room } from '@/types';

const ROOM_CODE_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function createRoomCode(): string {
  return Array.from(
    { length: 6 },
    () => ROOM_CODE_CHARACTERS[randomInt(ROOM_CODE_CHARACTERS.length)]
  ).join('');
}

export async function POST(request: NextRequest) {
  try {
    const identity = await verifySpotifyIdentity(request);
    const supabaseAdmin = getSupabaseAdminClient();

    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: room, error } = await supabaseAdmin
        .rpc('create_room_for_user', {
          p_code: createRoomCode(),
          p_user_id: identity.id,
          p_display_name: identity.displayName,
          p_avatar_url: identity.avatarUrl,
          p_device_name: 'Web Player',
        })
        .single()
        .overrideTypes<Room>();

      if (!error && room) return NextResponse.json({ room, userId: identity.id });
      if (error?.code === '23505') continue;
      throw error ?? new Error('Room creation returned no room.');
    }

    return NextResponse.json(
      { error: 'Could not generate an available room code. Please try again.' },
      { status: 503 }
    );
  } catch (error) {
    return roomApiErrorResponse(error, 'Create room API error:');
  }
}
