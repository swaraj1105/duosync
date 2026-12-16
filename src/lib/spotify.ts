import type {
  SpotifyImage,
  SpotifyPlaylistPage,
  SpotifyPlaylistTracksPage,
  SpotifyTrack as AppSpotifyTrack,
} from '@/types';

const SPOTIFY_AUTH_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
let browserTokenRefresh: Promise<string> | null = null;

async function spotifyError(response: Response, action: string): Promise<Error> {
  let providerMessage: string | undefined;
  try {
    const errorBody = await response.json();
    providerMessage = errorBody?.error?.message;
  } catch {
    providerMessage = undefined;
  }
  return new Error(
    providerMessage
      ? `Spotify ${action} failed (${response.status}): ${providerMessage}`
      : `Spotify ${action} failed (${response.status})`
  );
}

export function getSpotifyPlaybackErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalized = message.toLowerCase();

  if (/premium|not eligible|403/.test(normalized)) {
    return 'Spotify Premium is required for playback in DuoSync. Connect a Premium account to continue.';
  }
  if (/no active device|device not found|404/.test(normalized)) {
    return 'Spotify has no active device. Keep DuoSync open and reconnect the player.';
  }
  if (/notallowed|autoplay|user gesture|user interaction/.test(normalized)) {
    return 'Your browser needs a tap before it can play audio. Tap “Enable Audio” to continue.';
  }
  if (/player is not ready|player is still connecting|connect a spotify player/.test(normalized)) {
    return 'The Spotify player is still connecting. Keep this room open and try again shortly.';
  }
  if (/401|unauthorized|token.*expired|expired.*token/.test(normalized)) {
    return 'Your Spotify session expired. Reconnect Spotify and try again.';
  }

  return 'Spotify could not complete playback. Check your connection and try again.';
}

export async function refreshBrowserAccessToken(): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('Spotify browser token refresh is unavailable.');
  }

  if (!browserTokenRefresh) {
    browserTokenRefresh = (async () => {
      const response = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!response.ok) throw new Error('Spotify session refresh failed.');

      const getCookie = (name: string) => document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith(`${name}=`))
        ?.split('=')
        .slice(1)
        .join('=');
      const accessToken = getCookie('spotify_access_token');
      const refreshToken = getCookie('spotify_refresh_token');
      const expiresAt = Number(getCookie('spotify_access_token_expires_at'));
      if (!accessToken || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw new Error('Spotify refresh did not return a valid access token.');
      }

      const { useAuthStore } = await import('@/stores/authStore');
      useAuthStore.setState({
        accessToken: decodeURIComponent(accessToken),
        ...(refreshToken && { refreshToken: decodeURIComponent(refreshToken) }),
        expiresAt,
      });
      return decodeURIComponent(accessToken);
    })();
  }

  try {
    return await browserTokenRefresh;
  } finally {
    browserTokenRefresh = null;
  }
}

async function spotifyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let response = await fetch(input, init);
  if (response.status !== 401 || typeof document === 'undefined') return response;

  let accessToken: string;
  try {
    accessToken = await refreshBrowserAccessToken();
  } catch (error) {
    console.error('Automatic Spotify token refresh failed:', error);
    return response;
  }
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  response = await fetch(input, { ...init, headers });
  return response;
}

const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ');

export async function generatePKCEChallenge(): Promise<{ codeVerifier: string; codeChallenge: string }> {
  const codeVerifier = generateRandomString(128);
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  return { codeVerifier, codeChallenge };
}

function generateRandomString(length: number): string {
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  let text = '';
  const randomValues = new Uint8Array(length);
  crypto.getRandomValues(randomValues);
  for (let i = 0; i < length; i++) {
    text += possible[randomValues[i] % possible.length];
  }
  return text;
}

async function generateCodeChallenge(codeVerifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64URLEncode(new Uint8Array(digest));
}

function base64URLEncode(buffer: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < buffer.length; i++) {
    binary += String.fromCharCode(buffer[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

export function getAuthUrl(codeChallenge: string, state: string): string {
  const clientId = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID!;
  const redirectUri = process.env.NEXT_PUBLIC_REDIRECT_URI!;
  
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: redirectUri,
    state: state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    show_dialog: 'true',
  });
  
  return `${SPOTIFY_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string, codeVerifier: string): Promise<TokenResponse> {
  const clientId = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID!;
  const redirectUri = process.env.NEXT_PUBLIC_REDIRECT_URI!;
  
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code: code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  });
  
  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  
  if (!response.ok) {
    throw new Error('Failed to exchange code for tokens');
  }
  
  return response.json();
}

export async function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  const clientId = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID!;
  
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  });
  
  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  
  if (!response.ok) {
    throw new Error('Failed to refresh access token');
  }
  
  return response.json();
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  scope: string;
}

export async function getUserProfile(accessToken: string): Promise<SpotifyUser> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok) {
    throw new Error('Failed to get user profile');
  }
  
  return response.json();
}

export async function getUserDevices(accessToken: string): Promise<SpotifyDevice[]> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me/player/devices`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok) {
    throw new Error('Failed to get user devices');
  }
  
  const data = await response.json();
  return data.devices;
}

export async function transferPlayback(accessToken: string, deviceId: string): Promise<void> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me/player`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      device_ids: [deviceId],
      play: false,
    }),
  });
  
  if (!response.ok && response.status !== 204) {
    throw await spotifyError(response, 'playback transfer');
  }
}

export async function searchTracks(accessToken: string, query: string): Promise<SpotifyTrack[]> {
  const params = new URLSearchParams({
    q: query,
    type: 'track',
    limit: '10',
  });
  
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/search?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok) {
    let providerMessage: string | undefined;
    try {
      const errorBody = await response.json();
      providerMessage = errorBody?.error?.message;
    } catch {
      providerMessage = undefined;
    }
    throw new Error(
      providerMessage
        ? `Spotify search failed (${response.status}): ${providerMessage}`
        : `Spotify search failed (${response.status})`
    );
  }
  
  const data = await response.json();
  return data.tracks.items;
}

export async function getCurrentUserPlaylists(accessToken: string, offset = 0): Promise<SpotifyPlaylistPage> {
  const params = new URLSearchParams({
    limit: '50',
    offset: String(offset),
  });
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me/playlists?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!response.ok) throw await spotifyError(response, 'playlist list');

  const data = await response.json() as {
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      images: SpotifyImage[];
      uri: string;
      owner?: { display_name?: string | null } | null;
      items?: { total?: number } | null;
      tracks?: { total?: number } | null;
    }>;
    total: number;
    offset: number;
    limit: number;
    next: string | null;
  };

  return {
    items: data.items.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      description: playlist.description,
      images: playlist.images ?? [],
      uri: playlist.uri,
      ownerName: playlist.owner?.display_name || 'Spotify user',
      trackCount: playlist.items?.total ?? playlist.tracks?.total ?? 0,
    })),
    total: data.total,
    nextOffset: data.next ? data.offset + data.limit : null,
  };
}

export async function getPlaylistTracks(
  accessToken: string,
  playlistId: string,
  offset = 0
): Promise<SpotifyPlaylistTracksPage> {
  const params = new URLSearchParams({
    limit: '50',
    offset: String(offset),
  });
  const response = await spotifyFetch(
    `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}/items?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!response.ok) throw await spotifyError(response, 'playlist tracks');

  const data = await response.json() as {
    items: Array<{ item?: AppSpotifyTrack | null; track?: AppSpotifyTrack | null }>;
    total: number;
    offset: number;
    limit: number;
    next: string | null;
  };
  const items = data.items.flatMap(({ item, track }) => {
    const playlistTrack = item ?? track;
    if (
      !playlistTrack
      || !playlistTrack.uri?.startsWith('spotify:track:')
      || playlistTrack.is_playable === false
    ) {
      return [];
    }
    return [playlistTrack];
  });

  return {
    items,
    total: data.total,
    nextOffset: data.next ? data.offset + data.limit : null,
  };
}

export async function getTrack(accessToken: string, trackId: string): Promise<SpotifyTrack> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/tracks/${trackId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok) {
    throw new Error('Failed to get track');
  }
  
  return response.json();
}

export async function startPlayback(accessToken: string, deviceId: string | null, uris: string[], positionMs?: number): Promise<void> {
  // No uris means "resume what is loaded": send no list at all (an empty one is rejected).
  const body: { uris?: string[]; position_ms?: number } = {};
  if (uris.length > 0) {
    body.uris = uris;
  }
  if (positionMs !== undefined) {
    body.position_ms = Math.max(0, Math.round(positionMs));
  }
  
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/play?device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/play`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: Object.keys(body).length > 0 ? JSON.stringify(body) : undefined,
  });
  
  if (!response.ok && response.status !== 204) {
    throw await spotifyError(response, 'playback');
  }
}

export async function startPlaylistPlayback(
  accessToken: string,
  deviceId: string | null,
  playlistUri: string,
  firstTrackUri: string
): Promise<void> {
  const url = deviceId
    ? `${SPOTIFY_API_BASE}/me/player/play?device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/play`;
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      context_uri: playlistUri,
      offset: { uri: firstTrackUri },
    }),
  });

  if (!response.ok && response.status !== 204) {
    throw await spotifyError(response, 'playlist playback');
  }
}

export async function pausePlayback(accessToken: string, deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/pause?device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/pause`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to pause playback');
  }
}

export async function seekPlayback(accessToken: string, positionMs: number, deviceId: string | null): Promise<void> {
  const safePositionMs = Math.max(0, Math.round(positionMs));
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/seek?position_ms=${safePositionMs}&device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/seek?position_ms=${safePositionMs}`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to seek playback');
  }
}

export async function nextTrack(accessToken: string, deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/next?device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/next`;
  
  const response = await spotifyFetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to skip to next track');
  }
}

export async function previousTrack(accessToken: string, deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/previous?device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/previous`;
  
  const response = await spotifyFetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to skip to previous track');
  }
}

export async function setVolume(accessToken: string, volumePercent: number, deviceId: string | null): Promise<void> {
  const safeVolume = Math.min(100, Math.max(0, Math.round(volumePercent)));
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/volume?volume_percent=${safeVolume}&device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/volume?volume_percent=${safeVolume}`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to set volume');
  }
}

export async function setShuffle(accessToken: string, state: boolean, deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/shuffle?state=${state}&device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/shuffle?state=${state}`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to set shuffle');
  }
}

export async function setRepeat(accessToken: string, state: 'off' | 'track' | 'context', deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/repeat?state=${state}&device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/repeat?state=${state}`;
  
  const response = await spotifyFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw new Error('Failed to set repeat');
  }
}

export async function addToQueue(accessToken: string, uri: string, deviceId: string | null): Promise<void> {
  const url = deviceId 
    ? `${SPOTIFY_API_BASE}/me/player/queue?uri=${encodeURIComponent(uri)}&device_id=${deviceId}`
    : `${SPOTIFY_API_BASE}/me/player/queue?uri=${encodeURIComponent(uri)}`;
  
  const response = await spotifyFetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (!response.ok && response.status !== 204) {
    throw await spotifyError(response, 'queue request');
  }
}

export async function getPlaybackState(accessToken: string): Promise<PlaybackState | null> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me/player`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  
  if (response.status === 204) {
    return null;
  }
  
  if (!response.ok) {
    throw new Error('Failed to get playback state');
  }
  
  return response.json();
}

export async function saveTrack(accessToken: string, trackId: string): Promise<void> {
  const response = await spotifyFetch(`${SPOTIFY_API_BASE}/me/tracks?ids=${encodeURIComponent(trackId)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok && response.status !== 200 && response.status !== 201) {
    throw new Error('Failed to save track');
  }
}

export interface SpotifyUser {
  id: string;
  display_name: string | null;
  email: string;
  images: { url: string; height: number | null; width: number | null }[];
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

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: { id: string; name: string; external_urls: { spotify: string } }[];
  album: { id: string; name: string; images: { url: string; height: number | null; width: number | null }[]; external_urls: { spotify: string } };
  duration_ms: number;
  uri: string;
  preview_url: string | null;
  external_urls: { spotify: string };
}

export interface PlaybackState {
  is_playing: boolean;
  progress_ms: number;
  item: SpotifyTrack | null;
  device: SpotifyDevice | null;
  shuffle_state: boolean;
  repeat_state: 'off' | 'track' | 'context';
}