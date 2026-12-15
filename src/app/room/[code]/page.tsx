'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRoomSync } from '@/hooks/useRoomSync';
import { useAuthStore } from '@/stores/authStore';

export default function RoomPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuthStore();
  const { joinRoom } = useRoomSync();
  
  const roomCode = searchParams.get('room') || '';
  
  useEffect(() => {
    const handleJoin = async () => {
      if (!roomCode) return;
      
      if (!isAuthenticated) {
        // Redirect to login with room code as parameter
        router.push(`/api/auth/login?redirect=/room?room=${roomCode}`);
        return;
      }
      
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