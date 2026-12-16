import { createClient } from '@supabase/supabase-js';
import { roomApiRequest } from '@/lib/room-api';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Single browser client using the publishable key (no per-request clients)
export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  realtime: {
    params: {
      eventsPerSecond: 50,
    },
  },
});

export const createRoomChannel = (roomCode: string, userId: string) => {
  return supabase.channel(`room:${roomCode}`, {
    config: {
      private: true,
      broadcast: { self: true, ack: true },
      // Presence entries are keyed by user, so "who else is here" is easy to answer
      presence: { key: userId },
    },
  });
};

export async function getRoomRealtimeToken(roomCode: string, accessToken: string): Promise<string> {
  const { token } = await roomApiRequest<{ token: string }>(
    `/api/rooms/${encodeURIComponent(roomCode)}/realtime-token`,
    accessToken,
    { method: 'POST' }
  );
  return token;
}