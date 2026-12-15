import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Single client using anon key (no per-request clients)
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  realtime: {
    params: {
      eventsPerSecond: 50,
    },
  },
});

export const createRoomChannel = (roomCode: string) => {
  return supabase.channel(`room:${roomCode}`, {
    config: {
      broadcast: { self: true, ack: true },
    },
  });
};