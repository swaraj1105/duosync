import { create } from 'zustand';
import type { Room, RoomMember } from '@/types';

const ROOM_SESSION_STORAGE_KEY = 'duosync-room-session';

interface StoredRoomSession {
  roomCode: string;
  userId: string;
}

export function getStoredRoomSession(): StoredRoomSession | null {
  if (typeof window === 'undefined') return null;

  try {
    const storedSession = window.sessionStorage.getItem(ROOM_SESSION_STORAGE_KEY);
    if (!storedSession) return null;

    const parsed: unknown = JSON.parse(storedSession);
    if (
      typeof parsed === 'object'
      && parsed !== null
      && 'roomCode' in parsed
      && typeof parsed.roomCode === 'string'
      && 'userId' in parsed
      && typeof parsed.userId === 'string'
    ) {
      return { roomCode: parsed.roomCode, userId: parsed.userId };
    }

    window.sessionStorage.removeItem(ROOM_SESSION_STORAGE_KEY);
  } catch (error) {
    console.error('Failed to restore room session:', error);
  }

  return null;
}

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
  
  setRoomCode: (roomCode) => set((state) => {
    if (typeof window !== 'undefined') {
      try {
        if (roomCode && state.userId) {
          window.sessionStorage.setItem(
            ROOM_SESSION_STORAGE_KEY,
            JSON.stringify({ roomCode, userId: state.userId })
          );
        } else {
          window.sessionStorage.removeItem(ROOM_SESSION_STORAGE_KEY);
        }
      } catch (error) {
        console.error('Failed to preserve room across refresh:', error);
      }
    }

    return { roomCode };
  }),
  
  clearRoom: () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(ROOM_SESSION_STORAGE_KEY);
      } catch (error) {
        console.error('Failed to clear saved room session:', error);
      }
    }
    set(initialState);
  },
}));