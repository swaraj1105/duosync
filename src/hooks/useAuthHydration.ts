'use client';

import { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';

function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

export function useAuthHydration(): boolean {
  const setAuth = useAuthStore((state) => state.setAuth);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const accessToken = getCookie('spotify_access_token');
    const refreshToken = getCookie('spotify_refresh_token');
    const userStr = getCookie('spotify_user');
    const expiresAtCookie = getCookie('spotify_access_token_expires_at');
    const cookieExpiresAt = Number(expiresAtCookie);
    const expiresAt = expiresAtCookie && Number.isFinite(cookieExpiresAt) ? cookieExpiresAt : 0;
    const auth = useAuthStore.getState();

    if (accessToken && refreshToken && userStr && !auth.isAuthenticated) {
      try {
        const user = JSON.parse(decodeURIComponent(userStr));
        setAuth({
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: Math.max(0, (expiresAt - Date.now()) / 1000),
          token_type: 'Bearer',
          scope: '',
        }, user);
      } catch (error) {
        console.error('Failed to parse user cookie:', error);
      }
    } else if (auth.isAuthenticated) {
      useAuthStore.setState({ expiresAt });
    }

    setHydrated(true);
  }, [setAuth]);

  return hydrated;
}
