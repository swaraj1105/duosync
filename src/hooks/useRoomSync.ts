'use client';

import { useEffect, useCallback, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useRoomStore } from '@/stores/roomStore';
import { usePlayerStore } from '@/stores/playerStore';
import { supabase } from '@/lib/supabase';
import { getTrack } from '@/lib/spotify';
import type { Room, RoomMember } from '@/types';

export function useRoomSync() {
  const { user, accessToken } = useAuthStore();
  const { currentRoom, members, isHost, userId, roomCode, setRoom, setMembers, removeMember, updateMember, setHost, setUserId, setRoomCode, clearRoom } = useRoomStore();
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
      const { data: updatedRoom, error: joinError } = await supabase
        .rpc('join_room_with_capacity', {
          p_code: code.toUpperCase(),
          p_user_id: user.id,
          p_display_name: user.display_name || 'Anonymous',
          p_avatar_url: user.images?.[0]?.url || null,
          p_device_name: 'Web Player',
        })
        .single()
        .overrideTypes<Room>();
      if (joinError) {
        if (joinError.message.includes('Room is full')) {
          throw new Error('Room is full. Rooms can have up to five people.');
        }
        if (joinError.message.includes('Room not found')) {
          throw new Error('Room not found');
        }
        if (joinError.message.includes('join_room_with_capacity')) {
          throw new Error('Run supabase-migration-multi-guest-rooms.sql in Supabase before joining.');
        }
        throw joinError;
      }
      if (!updatedRoom) throw new Error('Room not found');
      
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
      const { data: membersData, error: membersError } = await supabase
        .from('room_members')
        .select('*')
        .eq('room_id', updatedRoom.id);
      
      const selfMember: RoomMember = {
        user_id: user.id,
        display_name: user.display_name || 'Anonymous',
        avatar_url: user.images?.[0]?.url || null,
        device_name: 'Web Player',
        status: 'synced',
        is_host: updatedRoom.host_id === user.id,
        last_seen: new Date().toISOString(),
      };

      if (membersError) {
        console.error('Failed to load room members:', membersError);
        setMembers([selfMember]);
      } else {
        const memberList: RoomMember[] = (membersData ?? []).map((m) => ({
          user_id: m.user_id,
          display_name: m.display_name,
          avatar_url: m.avatar_url,
          device_name: m.device_name,
          status: m.status,
          is_host: m.is_host,
          last_seen: m.last_seen,
        }));
        if (!memberList.some((member) => member.user_id === user.id)) {
          memberList.push(selfMember);
        }
        setMembers(memberList);
      }
      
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