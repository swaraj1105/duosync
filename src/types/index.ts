export interface SpotifyTrack {
  id: string;
  name: string;
  artists: SpotifyArtist[];
  album: SpotifyAlbum;
  duration_ms: number;
  uri: string;
  preview_url: string | null;
  external_urls: { spotify: string };
  is_playable?: boolean;
}

export interface SpotifyArtist {
  id: string;
  name: string;
  external_urls: { spotify: string };
}

export interface SpotifyAlbum {
  id: string;
  name: string;
  images: SpotifyImage[];
  external_urls: { spotify: string };
}

export interface SpotifyImage {
  url: string;
  height: number | null;
  width: number | null;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description: string | null;
  images: SpotifyImage[];
  uri: string;
  ownerName: string;
  trackCount: number;
}

export interface SpotifyPlaylistPage {
  items: SpotifyPlaylist[];
  total: number;
  nextOffset: number | null;
}

export interface SpotifyPlaylistTracksPage {
  items: SpotifyTrack[];
  total: number;
  nextOffset: number | null;
}

export interface SpotifyUser {
  id: string;
  display_name: string | null;
  email: string;
  images: SpotifyImage[];
}

export interface PlaybackState {
  is_playing: boolean;
  progress_ms: number;
  item: SpotifyTrack | null;
  device: SpotifyDevice | null;
  shuffle_state: boolean;
  repeat_state: 'off' | 'track' | 'context';
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  volume_percent: number | null;
  is_active: boolean;
  is_private_session: boolean;
  is_restricted: boolean;
}

export interface Room {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  created_at: string;
  current_track_id: string | null;
  is_playing: boolean;
  progress_ms: number;
  updated_at: string;
}

export interface RoomMember {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  device_name: string | null;
  status: 'synced' | 'searching' | 'buffering' | 'disconnected';
  is_host: boolean;
  last_seen: string;
}

export interface SyncEvent {
  eventId: string;
  senderId: string;
  type:
    | 'play'
    | 'pause'
    | 'seek'
    | 'next'
    | 'previous'
    | 'queue_add'
    | 'queue_remove'
    | 'queue_clear'
    | 'queue_reorder'
    | 'volume'
    | 'shuffle'
    | 'repeat'
    | 'track_change'
    | 'request_sync'
    | 'sync_state'
    | 'reaction';
  payload: any;
  timestamp: number;
  updatedAt: number;
}

export type RoomReactionEmoji = '❤️' | '🔥' | '😭' | '✨';

export interface RoomReaction {
  id: string;
  emoji: RoomReactionEmoji;
  senderId: string;
  senderName: string;
}

export interface QueuedTrack extends SpotifyTrack {
  addedBy: string;
  addedAt: number;
}

export interface ToastNotification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  scope: string;
}