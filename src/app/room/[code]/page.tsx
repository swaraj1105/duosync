'use client';

import { useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useRoomSync } from '@/hooks/useRoomSync';
import { useAuthStore } from '@/stores/authStore';

export default function RoomPage() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const { isAuthenticated } = useAuthStore();
  const { joinRoom } = useRoomSync();
  const joinAttemptedRef = useRef(false);
  
  const roomCode = typeof params.code === 'string' ? params.code : '';
  
  useEffect(() => {
    const handleJoin = async () => {
      if (!roomCode) return;
      
      if (!isAuthenticated) {
        // Redirect to login with room code as parameter
        router.push(`/api/auth/login?redirect=/room/${roomCode}`);
        return;
      }
      
      if (joinAttemptedRef.current) return;
      joinAttemptedRef.current = true;
      const success = await joinRoom(roomCode);
      if (!success) {
        router.push('/?error=join_failed');
      }
    };
    
    handleJoin();
  }, [roomCode, isAuthenticated, joinRoom, router]);
  
  return (
    <div className="min-h-screen bg-spotify-dark flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 mx-auto mb-4 border-4 border-spotify-green border-t-transparent rounded-full animate-spin" />
        <p className="text-spotify-lightgray">Joining room {roomCode.toUpperCase()}...</p>
      </div>
    </div>
  );
}