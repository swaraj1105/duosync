'use client';

import { useEffect, useCallback, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useRoomStore } from '@/stores/roomStore';
import { usePlayerStore } from '@/stores/playerStore';
import { roomApiRequest } from '@/lib/room-api';
import { getTrack } from '@/lib/spotify';
import type { Room, RoomMember } from '@/types';

export function useRoomSync() {
  const { user, accessToken } = useAuthStore();
  const { currentRoom, members, isHost, userId, roomCode, setRoom, setMembers, updateMember, setHost, setUserId, setRoomCode, clearRoom } = useRoomStore();
  const { setSynced, setCurrentTrack, setPlaybackState } = usePlayerStore();
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Create a new room
  const createRoom = useCallback(async (): Promise<string | null> => {
    if (!user || !accessToken) {
      setError('Not authenticated');
      return null;
    }
    
    setIsCreating(true);
    setError(null);
    
    try {
      const { room, userId: authenticatedUserId } = await roomApiRequest<{
        room: Room;
        userId: string;
      }>('/api/rooms', accessToken, {
        method: 'POST',
      });
      const code = room.code;
      
      // Set local state
      setRoom(room);
      setHost(true);
      setUserId(authenticatedUserId);
      setRoomCode(code);
      
      // Add host as member
      const hostMember: RoomMember = {
        user_id: authenticatedUserId,
        display_name: user.display_name || 'Anonymous',
        avatar_url: user.images?.[0]?.url || null,
        device_name: 'Web Player',
        status: 'synced',
        is_host: true,
        last_seen: new Date().toISOString(),
      };
      
      setMembers([hostMember]);
      
      return code;
    } catch (err) {
      console.error('Create room error:', err);
      setError(err instanceof Error ? err.message : 'Failed to create room');
      return null;
    } finally {
      setIsCreating(false);
    }
  }, [user, accessToken, setRoom, setHost, setUserId, setRoomCode, setMembers]);
  
  // Join an existing room
  const joinRoom = useCallback(async (code: string): Promise<boolean> => {
    if (!user || !accessToken) {
      setError('Not authenticated');
      return false;
    }
    
    setIsJoining(true);
    setError(null);
    
    try {
      const {
        room: updatedRoom,
        userId: authenticatedUserId,
        members: membersData,
      } = await roomApiRequest<{
        room: Room;
        userId: string;
        members: RoomMember[];
      }>(`/api/rooms/${encodeURIComponent(code.toUpperCase())}`, accessToken, {
        method: 'POST',
      });
      if (!updatedRoom) throw new Error('Room not found');
      
      // Set local state
      setRoom(updatedRoom);
      setHost(updatedRoom.host_id === authenticatedUserId);
      setUserId(authenticatedUserId);
      setRoomCode(code.toUpperCase());
      setCurrentTrack(null);
      setPlaybackState({ is_playing: false, progress_ms: 0 });

      if (updatedRoom.current_track_id) {
        try {
          const track = await getTrack(accessToken, updatedRoom.current_track_id);
          const updatedAt = Date.parse(updatedRoom.updated_at);
          const elapsedMs = updatedRoom.is_playing && Number.isFinite(updatedAt)
            ? Math.max(0, Date.now() - updatedAt)
            : 0;
          const progressMs = Math.min(
            track.duration_ms,
            Math.max(0, updatedRoom.progress_ms + elapsedMs)
          );
          const isPlaying = updatedRoom.is_playing && progressMs < track.duration_ms;
          setCurrentTrack(track);
          setPlaybackState({
            is_playing: isPlaying,
            progress_ms: progressMs,
          });
        } catch (snapshotError) {
          console.error('Failed to restore room playback snapshot:', snapshotError);
        }
      }
      
      if (!membersData.some((member) => member.user_id === authenticatedUserId)) {
        throw new Error('The room server did not confirm your membership.');
      }
      setMembers(membersData);
      
      return true;
    } catch (err) {
      console.error('Join room error:', err);
      setError(err instanceof Error ? err.message : 'Failed to join room');
      return false;
    } finally {
      setIsJoining(false);
    }
  }, [user, accessToken, setRoom, setHost, setUserId, setRoomCode, setCurrentTrack, setPlaybackState, setMembers]);
  
  // Leave current room
  const leaveRoom = useCallback(async () => {
    if (!currentRoom || !userId || !accessToken) return;
    
    try {
      await roomApiRequest<{ success: boolean }>(
        `/api/rooms/${encodeURIComponent(currentRoom.code)}`,
        accessToken,
        { method: 'DELETE' }
      );
      
      clearRoom();
      setSynced(false);
    } catch (err) {
      console.error('Leave room error:', err);
    }
  }, [currentRoom, userId, accessToken, clearRoom, setSynced]);
  
  // Update room state (playback info)
  const updateRoomState = useCallback(async (updates: Partial<Room>) => {
    if (!currentRoom || !accessToken) return;
    
    try {
      const updatedAt = new Date().toISOString();
      await roomApiRequest<{ success: boolean }>(
        `/api/rooms/${encodeURIComponent(currentRoom.code)}`,
        accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify({
            current_track_id: updates.current_track_id,
            is_playing: updates.is_playing,
            progress_ms: updates.progress_ms,
          }),
        }
      );
      
      setRoom({ ...currentRoom, ...updates, updated_at: updatedAt });
    } catch (err) {
      console.error('Update room state error:', err);
    }
  }, [currentRoom, accessToken, setRoom]);
  
  // Update member status
  const updateMemberStatus = useCallback(async (status: RoomMember['status'], deviceName?: string) => {
    if (!currentRoom || !userId || !accessToken) return;
    
    try {
      const lastSeen = new Date().toISOString();
      await roomApiRequest<{ success: boolean }>(
        `/api/rooms/${encodeURIComponent(currentRoom.code)}/members`,
        accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, deviceName }),
        }
      );
      
      updateMember(userId, { status, device_name: deviceName, last_seen: lastSeen });
    } catch (err) {
      console.error('Update member status error:', err);
    }
  }, [currentRoom, userId, accessToken, updateMember]);
  
  // Get invite link
  const getInviteLink = useCallback((): string | null => {
    if (!roomCode) return null;
    return `${window.location.origin}/room/${roomCode}`;
  }, [roomCode]);
  
  // Copy invite link to clipboard
  const copyInviteLink = useCallback(async (): Promise<boolean> => {
    const link = getInviteLink();
    if (!link) return false;
    
    try {
      await navigator.clipboard.writeText(link);
      return true;
    } catch (err) {
      console.error('Copy link error:', err);
      return false;
    }
  }, [getInviteLink]);
  
  return {
    // State
    currentRoom,
    members,
    isHost,
    userId,
    roomCode,
    isCreating,
    isJoining,
    error,
    
    // Actions
    createRoom,
    joinRoom,
    leaveRoom,
    updateRoomState,
    updateMemberStatus,
    getInviteLink,
    copyInviteLink,
    clearError: () => setError(null),
  };
}