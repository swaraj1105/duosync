import { create } from 'zustand';
import type { Room, RoomMember } from '@/types';

interface RoomState {
  currentRoom: Room | null;
  members: RoomMember[];
  isHost: boolean;
  userId: string | null;
  roomCode: string | null;
  
  setRoom: (room: Room | null) => void;
  setMembers: (members: RoomMember[]) => void;
  addMember: (member: RoomMember) => void;
  removeMember: (userId: string) => void;
  updateMember: (userId: string, updates: Partial<RoomMember>) => void;
  setHost: (isHost: boolean) => void;
  setUserId: (userId: string) => void;
  setRoomCode: (code: string) => void;
  clearRoom: () => void;
}

const initialState = {
  currentRoom: null,
  members: [],
  isHost: false,
  userId: null,
  roomCode: null,
};

export const useRoomStore = create<RoomState>((set) => ({
  ...initialState,
  
  setRoom: (room) => set({ currentRoom: room }),
  
  setMembers: (members) => set({ members }),
  
  addMember: (member) => set((prev) => ({
    members: [...prev.members.filter((m) => m.user_id !== member.user_id), member],
  })),
  
  removeMember: (userId) => set((prev) => ({
    members: prev.members.filter((m) => m.user_id !== userId),
  })),
  
  updateMember: (userId, updates) => set((prev) => ({
    members: prev.members.map((m) => 
      m.user_id === userId ? { ...m, ...updates } : m
    ),
  })),
  
  setHost: (isHost) => set({ isHost }),
  
  setUserId: (userId) => set({ userId }),
  
  setRoomCode: (roomCode) => set({ roomCode }),
  
  clearRoom: () => set(initialState),
}));