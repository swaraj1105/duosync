'use client';

import { useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useRoomSync } from '@/hooks/useRoomSync';
import { useAuthHydration } from '@/hooks/useAuthHydration';
import { useAuthStore } from '@/stores/authStore';

export default function RoomPage() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const { isAuthenticated } = useAuthStore();
  const { joinRoom } = useRoomSync();
  const hydrated = useAuthHydration();
  const joinAttemptedRef = useRef(false);
  
  const roomCode = typeof params.code === 'string' ? params.code : '';
  
  useEffect(() => {
    const handleJoin = async () => {
      if (!hydrated || !roomCode) return;
      
      if (!isAuthenticated) {
        window.location.assign(`/api/auth/login?redirect=${encodeURIComponent(`/room/${roomCode}`)}`);
        return;
      }
      
      if (joinAttemptedRef.current) return;
      joinAttemptedRef.current = true;
      const success = await joinRoom(roomCode);
      router.replace(success ? '/' : '/?error=join_failed');
    };
    
    handleJoin();
  }, [hydrated, roomCode, isAuthenticated, joinRoom, router]);
  
  return (
    <div className="min-h-screen bg-spotify-dark flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 mx-auto mb-4 border-4 border-spotify-green border-t-transparent rounded-full animate-spin" />
        <p className="text-spotify-lightgray">Joining room {roomCode.toUpperCase()}...</p>
      </div>
    </div>
  );
}