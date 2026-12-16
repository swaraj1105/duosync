'use client';

import { useEffect, useCallback, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useRoomStore } from '@/stores/roomStore';
import { usePlayerStore } from '@/stores/playerStore';
import { supabase } from '@/lib/supabase';
import { getTrack } from '@/lib/spotify';
import type { Room, RoomMember } from '@/types';

const ROOM_MEMBER_STALE_AFTER_MS = 5 * 60 * 1000;

export function useRoomSync() {
  const { user, accessToken } = useAuthStore();
  const { currentRoom, members, isHost, userId, roomCode, setRoom, setMembers, addMember, removeMember, updateMember, setHost, setUserId, setRoomCode, clearRoom } = useRoomStore();
  const currentRoomId = currentRoom?.id;
  const { setSynced, setCurrentTrack, setPlaybackState } = usePlayerStore();
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Generate a 6-character room code
  const generateRoomCode = useCallback((): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }, []);
  
  // Create a new room
  const createRoom = useCallback(async (): Promise<string | null> => {
    if (!user || !accessToken) {
      setError('Not authenticated');
      return null;
    }
    
    setIsCreating(true);
    setError(null);
    
    try {
      const code = generateRoomCode();
      
      // Create room in Supabase
      const { data: room, error: roomError } = await supabase
        .from('rooms')
        .insert({
          code,
          host_id: user.id,
          current_track_id: null,
          is_playing: false,
          progress_ms: 0,
        })
        .select()
        .single();
      
      if (roomError) throw roomError;
      
      // Set local state
      setRoom(room);
      setHost(true);
      setUserId(user.id);
      setRoomCode(code);
      
      // Add host as member
      const hostMember: RoomMember = {
        user_id: user.id,
        display_name: user.display_name || 'Anonymous',
        avatar_url: user.images?.[0]?.url || null,
        device_name: 'Web Player',
        status: 'synced',
        is_host: true,
        last_seen: new Date().toISOString(),
      };
      
      setMembers([hostMember]);

      await supabase
        .from('room_members')
        .insert({
          room_id: room.id,
          ...hostMember,
        });
      
      return code;
    } catch (err) {
      console.error('Create room error:', err);
      setError('Failed to create room');
      return null;
    } finally {
      setIsCreating(false);
    }
  }, [user, accessToken, generateRoomCode, setRoom, setHost, setUserId, setRoomCode, setMembers]);
  
  // Join an existing room
  const joinRoom = useCallback(async (code: string): Promise<boolean> => {
    if (!user || !accessToken) {
      setError('Not authenticated');
      return false;
    }
    
    setIsJoining(true);
    setError(null);
    
    try {
      // Find room by code
      const { data: room, error: roomError } = await supabase
        .from('rooms')
        .select('*')
        .eq('code', code.toUpperCase())
        .single();
      
      if (roomError || !room) {
        throw new Error('Room not found');
      }
      
      let updatedRoom = room;
      if (user.id !== room.host_id && room.guest_id && room.guest_id !== user.id) {
        const { data: previousGuest, error: previousGuestError } = await supabase
          .from('room_members')
          .select('last_seen')
          .eq('room_id', room.id)
          .eq('user_id', room.guest_id)
          .maybeSingle();
        if (previousGuestError) throw previousGuestError;

        const lastSeenAt = previousGuest?.last_seen ? Date.parse(previousGuest.last_seen) : Number.NaN;
        const guestIsStale = Number.isFinite(lastSeenAt)
          && Date.now() - lastSeenAt > ROOM_MEMBER_STALE_AFTER_MS;
        if (!guestIsStale) throw new Error('Room is full');

        const previousGuestId = room.guest_id;
        const { data, error: claimError } = await supabase
          .from('rooms')
          .update({ guest_id: user.id })
          .eq('id', room.id)
          .eq('guest_id', previousGuestId)
          .select()
          .maybeSingle();
        if (claimError) throw claimError;
        if (!data) throw new Error('Room is full');
        updatedRoom = data;

        const { error: memberCleanupError } = await supabase
          .from('room_members')
          .delete()
          .eq('room_id', room.id)
          .eq('user_id', previousGuestId);
        if (memberCleanupError) {
          console.error('Stale room member cleanup failed:', memberCleanupError);
        }
      } else if (user.id !== room.host_id && !room.guest_id) {
        const { data, error: updateError } = await supabase
          .from('rooms')
          .update({ guest_id: user.id })
          .eq('id', room.id)
          .is('guest_id', null)
          .select()
          .single();
        
        if (updateError) throw updateError;
        updatedRoom = data;
      }
      
      // Set local state
      setRoom(updatedRoom);
      setHost(updatedRoom.host_id === user.id);
      setUserId(user.id);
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
      
      // Get existing members
      const { data: membersData } = await supabase
        .from('room_members')
        .select('*')
        .eq('room_id', room.id);
      
      if (membersData) {
        const memberList: RoomMember[] = membersData.map((m) => ({
          user_id: m.user_id,
          display_name: m.display_name,
          avatar_url: m.avatar_url,
          device_name: m.device_name,
          status: m.status,
          is_host: m.is_host,
          last_seen: m.last_seen,
        }));
        setMembers(memberList);
      }
      
      // Add current user as member if not already
      const existingMember = membersData?.find((m) => m.user_id === user.id);
      if (!existingMember) {
        const newMember: RoomMember = {
          user_id: user.id,
          display_name: user.display_name || 'Anonymous',
          avatar_url: user.images?.[0]?.url || null,
          device_name: 'Web Player',
          status: 'synced',
          is_host: updatedRoom.host_id === user.id,
          last_seen: new Date().toISOString(),
        };
        
        await supabase
          .from('room_members')
          .insert({
            room_id: room.id,
            ...newMember,
          });
        
        addMember(newMember);
      }
      
      return true;
    } catch (err) {
      console.error('Join room error:', err);
      setError(err instanceof Error ? err.message : 'Failed to join room');
      return false;
    } finally {
      setIsJoining(false);
    }
  }, [user, accessToken, setRoom, setHost, setUserId, setRoomCode, setCurrentTrack, setPlaybackState, setMembers, addMember]);
  
  // Leave current room
  const leaveRoom = useCallback(async () => {
    if (!currentRoom || !userId) return;
    
    try {
      // Remove from room members
      await supabase
        .from('room_members')
        .delete()
        .eq('room_id', currentRoom.id)
        .eq('user_id', userId);
      
      // If host leaves, delete room (or transfer host)
      if (isHost) {
        await supabase
          .from('rooms')
          .delete()
          .eq('id', currentRoom.id);
      } else {
        await supabase
          .from('rooms')
          .update({ guest_id: null })
          .eq('id', currentRoom.id)
          .eq('guest_id', userId);
      }
      
      clearRoom();
      setSynced(false);
    } catch (err) {
      console.error('Leave room error:', err);
    }
  }, [currentRoom, userId, isHost, clearRoom, setSynced]);
  
  // Update room state (playback info)
  const updateRoomState = useCallback(async (updates: Partial<Room>) => {
    if (!currentRoom) return;
    
    try {
      const updatedAt = new Date().toISOString();
      const { error: updateError } = await supabase
        .from('rooms')
        .update({ ...updates, updated_at: updatedAt })
        .eq('id', currentRoom.id);
      if (updateError) throw updateError;
      
      setRoom({ ...currentRoom, ...updates, updated_at: updatedAt });
    } catch (err) {
      console.error('Update room state error:', err);
    }
  }, [currentRoom, setRoom]);
  
  // Update member status
  const updateMemberStatus = useCallback(async (status: RoomMember['status'], deviceName?: string) => {
    if (!currentRoomId || !userId) return;
    
    try {
      const lastSeen = new Date().toISOString();
      const { error: updateError } = await supabase
        .from('room_members')
        .update({ 
          status, 
          device_name: deviceName,
          last_seen: lastSeen,
        })
        .eq('room_id', currentRoomId)
        .eq('user_id', userId);
      if (updateError) throw updateError;
      
      updateMember(userId, { status, device_name: deviceName, last_seen: lastSeen });
    } catch (err) {
      console.error('Update member status error:', err);
    }
  }, [currentRoomId, userId, updateMember]);
  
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