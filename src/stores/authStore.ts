import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SpotifyUser, TokenResponse } from '@/types';

interface AuthState {
  user: SpotifyUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
  codeVerifier: string | null;
  isAuthenticated: boolean;
  isPremium: boolean;
  
  setAuth: (tokens: TokenResponse, user: SpotifyUser) => void;
  updateTokens: (tokens: TokenResponse) => void;
  setCodeVerifier: (codeVerifier: string) => void;
  logout: () => void;
  isTokenExpired: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      codeVerifier: null,
      isAuthenticated: false,
      isPremium: false,
      
      setAuth: (tokens, user) => {
        const expiresAt = Date.now() + tokens.expires_in * 1000;
        set({
          user,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token ?? null,
          expiresAt,
          isAuthenticated: true,
          isPremium: user.product === 'premium',
        });
      },
      
      updateTokens: (tokens) => {
        const expiresAt = Date.now() + tokens.expires_in * 1000;
        set({
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || get().refreshToken,
          expiresAt,
        });
      },
      
      setCodeVerifier: (codeVerifier) => {
        set({ codeVerifier });
      },
      
      logout: () => {
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          expiresAt: null,
          codeVerifier: null,
          isAuthenticated: false,
          isPremium: false,
        });
        if (typeof window !== 'undefined') {
          void fetch('/api/auth/logout', { method: 'POST' }).catch((error) => {
            console.error('Logout cookie cleanup failed:', error);
          });
        }
      },
      
      isTokenExpired: () => {
        const { expiresAt } = get();
        if (!expiresAt) return true;
        // Consider token expired 60 seconds before actual expiry for safety
        return Date.now() >= expiresAt - 60000;
      },
    }),
    {
      name: 'duosync-auth',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        expiresAt: state.expiresAt,
        isAuthenticated: state.isAuthenticated,
        isPremium: state.isPremium,
      }),
    }
  )
);