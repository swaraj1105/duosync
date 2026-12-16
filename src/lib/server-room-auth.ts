import 'server-only';

import { createHash, createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';

export class RoomApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'RoomApiError';
  }
}

interface SpotifyIdentity {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

const identityCache = new Map<string, { identity: SpotifyIdentity; expiresAt: number }>();
const IDENTITY_CACHE_MS = 60_000;

export async function verifySpotifyIdentity(request: Request): Promise<SpotifyIdentity> {
  const authorization = request.headers.get('authorization');
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) {
    throw new RoomApiError('Connect Spotify to continue.', 401);
  }

  const tokenHash = createHash('sha256').update(accessToken).digest('hex');
  const cachedIdentity = identityCache.get(tokenHash);
  if (cachedIdentity && cachedIdentity.expiresAt > Date.now()) {
    return cachedIdentity.identity;
  }

  const response = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (response.status === 401) {
    throw new RoomApiError('Your Spotify session expired. Reconnect Spotify and try again.', 401);
  }
  if (!response.ok) {
    throw new RoomApiError('Could not verify your Spotify account right now.', 502);
  }

  const profile = await response.json() as {
    id?: string;
    display_name?: string | null;
    images?: Array<{ url?: string }>;
  };
  if (!profile.id) {
    throw new RoomApiError('Spotify returned an invalid account profile.', 502);
  }

  const identity = {
    id: profile.id,
    displayName: profile.display_name || 'Anonymous',
    avatarUrl: profile.images?.[0]?.url ?? null,
  };
  if (identityCache.size > 1000) {
    for (const [hash, entry] of identityCache) {
      if (entry.expiresAt <= Date.now()) identityCache.delete(hash);
    }
    if (identityCache.size > 1000) {
      const oldestHash = identityCache.keys().next().value;
      if (oldestHash) identityCache.delete(oldestHash);
    }
  }
  identityCache.set(tokenHash, { identity, expiresAt: Date.now() + IDENTITY_CACHE_MS });
  return identity;
}

export function createRoomRealtimeJwt(userId: string): string {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) {
    throw new RoomApiError('Realtime authorization is not configured on the server.', 503);
  }

  const base64Url = (value: string) => Buffer.from(value).toString('base64url');
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    aud: 'authenticated',
    role: 'authenticated',
    sub: userId,
    iat: issuedAt,
    exp: issuedAt + 900,
  }));
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(unsignedToken).digest('base64url');
  return `${unsignedToken}.${signature}`;
}

export function roomApiErrorResponse(error: unknown, logMessage: string) {
  if (error instanceof RoomApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  console.error(logMessage, error);
  return NextResponse.json({ error: 'The room request failed. Please try again.' }, { status: 500 });
}

export function validateRoomCode(code: string): string {
  const normalizedCode = code.toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalizedCode)) {
    throw new RoomApiError('Invalid room code.', 400);
  }
  return normalizedCode;
}
