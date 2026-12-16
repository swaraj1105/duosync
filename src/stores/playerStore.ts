import { create } from 'zustand';
import type { SpotifyTrack, PlaybackState, QueuedTrack, RoomReaction, ToastNotification } from '@/types';

interface PlayerState {
  // Current playback state
  currentTrack: SpotifyTrack | null;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'track' | 'context';
  deviceId: string | null;
  deviceName: string | null;
  
  // Queue
  queue: QueuedTrack[];
  queueVersion: number;
  queueTrackHandler: ((track: QueuedTrack) => Promise<void>) | null;
  playTrackHandler: ((trackUri: string) => Promise<boolean>) | null;
  playPlaylistHandler: ((playlistUri: string, firstTrackUri: string) => Promise<boolean>) | null;
  
  // Sync state
  isSynced: boolean;
  partnerConnected: boolean;
  partnerName: string | null;
  partnerAvatar: string | null;
  partnerStatus: 'synced' | 'searching' | 'buffering' | 'disconnected';
  partnerDevice: string | null;
  roomReactions: RoomReaction[];
  
  // UI state
  toasts: ToastNotification[];
  ambientColor: string | null;
  isSearching: boolean;
  searchResults: SpotifyTrack[];
  
  // Actions
  setPlaybackState: (state: Partial<PlaybackState>) => void;
  setCurrentTrack: (track: SpotifyTrack | null) => void;
  setProgress: (progressMs: number | ((prev: number) => number)) => void;
  setDuration: (durationMs: number) => void;
  setVolume: (volume: number) => void;
  setShuffle: (shuffle: boolean) => void;
  setRepeat: (repeat: 'off' | 'track' | 'context') => void;
  setDevice: (deviceId: string | null, deviceName: string | null) => void;
  
  // Queue actions
  setQueue: (queue: QueuedTrack[]) => void;
  addToQueue: (track: QueuedTrack) => void;
  removeFromQueue: (trackId: string) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  incrementQueueVersion: () => void;
  queueTrack: (track: QueuedTrack) => Promise<void>;
  playTrack: (trackUri: string) => Promise<boolean>;
  playPlaylist: (playlistUri: string, firstTrackUri: string) => Promise<boolean>;
  setQueueTrackHandler: (handler: ((track: QueuedTrack) => Promise<void>) | null) => void;
  setPlayTrackHandler: (handler: ((trackUri: string) => Promise<boolean>) | null) => void;
  setPlayPlaylistHandler: (handler: ((playlistUri: string, firstTrackUri: string) => Promise<boolean>) | null) => void;
  
  // Sync actions
  setSynced: (synced: boolean) => void;
  setPartnerInfo: (info: { connected: boolean; name: string | null; avatar: string | null; status: 'synced' | 'searching' | 'buffering' | 'disconnected'; device: string | null }) => void;
  addRoomReaction: (reaction: RoomReaction) => void;
  removeRoomReaction: (id: string) => void;
  
  // Toast actions
  addToast: (toast: Omit<ToastNotification, 'id'>) => void;
  removeToast: (id: string) => void;
  
  // Ambient color
  setAmbientColor: (color: string | null) => void;
  
  // Search
  setSearching: (searching: boolean) => void;
  setSearchResults: (results: SpotifyTrack[]) => void;
  
  // Reset
  resetPlayer: () => void;
}

const initialState = {
  currentTrack: null,
  isPlaying: false,
  progressMs: 0,
  durationMs: 0,
  volume: 50,
  shuffle: false,
  repeat: 'off' as const,
  deviceId: null,
  deviceName: null,
  queue: [],
  queueVersion: 0,
  queueTrackHandler: null,
  playTrackHandler: null,
  playPlaylistHandler: null,
  isSynced: false,
  partnerConnected: false,
  partnerName: null,
  partnerAvatar: null,
  partnerStatus: 'disconnected' as const,
  partnerDevice: null,
  roomReactions: [],
  toasts: [],
  ambientColor: null,
  isSearching: false,
  searchResults: [],
};

export const usePlayerStore = create<PlayerState>((set, get) => ({
  ...initialState,
  
  // Callers pass Spotify's field names (is_playing, progress_ms, ...); the store keeps
  // its own (isPlaying, progressMs, ...). Copying them across as-is left isPlaying
  // stuck on false, so only the fields below are mapped.
  setPlaybackState: (state) => set({
    ...(state.is_playing !== undefined && { isPlaying: state.is_playing }),
    ...(state.progress_ms !== undefined && { progressMs: state.progress_ms }),
    ...(state.shuffle_state !== undefined && { shuffle: state.shuffle_state }),
    ...(state.repeat_state !== undefined && { repeat: state.repeat_state }),
  }),
  
  setCurrentTrack: (track) => {
    if (track) {
      set({
        currentTrack: track,
        durationMs: track.duration_ms,
        progressMs: 0,
      });
    } else {
      set({ currentTrack: null, durationMs: 0, progressMs: 0 });
    }
  },
  
  setProgress: (progressMs) => set((state) => ({ 
    progressMs: typeof progressMs === 'function' ? progressMs(state.progressMs) : progressMs 
  })),
  
  setDuration: (durationMs) => set({ durationMs }),
  
  setVolume: (volume) => set({ volume }),
  
  setShuffle: (shuffle) => set({ shuffle }),
  
  setRepeat: (repeat) => set({ repeat }),
  
  setDevice: (deviceId, deviceName) => set({ deviceId, deviceName }),
  
  setQueue: (queue) => set({ queue, queueVersion: get().queueVersion + 1 }),
  
  addToQueue: (track) => set((prev) => ({ 
    queue: [...prev.queue, track], 
    queueVersion: prev.queueVersion + 1 
  })),
  
  removeFromQueue: (trackId) => set((prev) => ({ 
    queue: prev.queue.filter((t) => t.id !== trackId), 
    queueVersion: prev.queueVersion + 1 
  })),
  
  reorderQueue: (fromIndex, toIndex) => set((prev) => {
    const newQueue = [...prev.queue];
    const [removed] = newQueue.splice(fromIndex, 1);
    newQueue.splice(toIndex, 0, removed);
    return { queue: newQueue, queueVersion: prev.queueVersion + 1 };
  }),
  
  clearQueue: () => set({ queue: [], queueVersion: get().queueVersion + 1 }),
  
  incrementQueueVersion: () => set((prev) => ({ queueVersion: prev.queueVersion + 1 })),
  
  queueTrack: async (track) => {
    const handler = get().queueTrackHandler;
    if (!handler) throw new Error('Join a room and connect a Spotify player before adding tracks.');
    await handler(track);
  },

  setQueueTrackHandler: (handler) => set({ queueTrackHandler: handler }),
  playTrack: async (trackUri) => {
    const handler = get().playTrackHandler;
    if (!handler) throw new Error('Join a room and connect a Spotify player before playing tracks.');
    return handler(trackUri);
  },
  setPlayTrackHandler: (handler) => set({ playTrackHandler: handler }),
  playPlaylist: async (playlistUri, firstTrackUri) => {
    const handler = get().playPlaylistHandler;
    if (!handler) throw new Error('Join a room and connect a Spotify player before playing playlists.');
    return handler(playlistUri, firstTrackUri);
  },
  setPlayPlaylistHandler: (handler) => set({ playPlaylistHandler: handler }),
  
  setSynced: (isSynced) => set({ isSynced }),
  
  setPartnerInfo: (info) => set({
    partnerConnected: info.connected,
    partnerName: info.name,
    partnerAvatar: info.avatar,
    partnerStatus: info.status,
    partnerDevice: info.device,
  }),

  addRoomReaction: (reaction) => {
    set((prev) => ({
      roomReactions: [...prev.roomReactions.filter((item) => item.id !== reaction.id), reaction].slice(-8),
    }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => get().removeRoomReaction(reaction.id), 2400);
    }
  },

  removeRoomReaction: (id) => set((prev) => ({
    roomReactions: prev.roomReactions.filter((reaction) => reaction.id !== id),
  })),
  
  addToast: (toast) => set((prev) => ({
    toasts: [...prev.toasts, { ...toast, id: crypto.randomUUID() }],
  })),
  
  removeToast: (id) => set((prev) => ({
    toasts: prev.toasts.filter((t) => t.id !== id),
  })),
  
  setAmbientColor: (color) => set({ ambientColor: color }),
  
  setSearching: (isSearching) => set({ isSearching }),
  
  setSearchResults: (searchResults) => set({ searchResults }),
  
  resetPlayer: () => set(initialState),
}));