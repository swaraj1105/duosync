'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { LogOut, Search, X } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useRoomStore } from '@/stores/roomStore';
import { RoomLobby } from '@/components/Room';
import { Player } from '@/components/Player';
import { SearchPanel } from '@/components/Search';
import type { ToastNotification } from '@/types';

function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

function ToastBanner({ toast }: { toast: ToastNotification }) {
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      usePlayerStore.getState().removeToast(toast.id);
    }, toast.duration ?? 5000);

    return () => window.clearTimeout(timeout);
  }, [toast.duration, toast.id]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 50, x: 50 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      exit={{ opacity: 0, y: -20, x: 50 }}
      role={toast.type === 'error' ? 'alert' : 'status'}
      className={`fixed bottom-8 right-8 px-4 py-3 rounded-lg shadow-xl text-sm font-medium z-50 flex items-center gap-2 max-w-sm ${
        toast.type === 'success' ? 'bg-green-600' :
        toast.type === 'error' ? 'bg-red-600' :
        toast.type === 'warning' ? 'bg-yellow-600' :
        'bg-blue-600'
      }`}
    >
      <span className="flex-1">{toast.message}</span>
      <motion.button
        whileTap={{ scale: 0.8 }}
        onClick={() => usePlayerStore.getState().removeToast(toast.id)}
        className="p-1 rounded hover:bg-white/20"
        aria-label="Dismiss notification"
      >
        <X className="w-4 h-4" />
      </motion.button>
    </motion.div>
  );
}

export default function Home() {
  const router = useRouter();
  const { isAuthenticated, user, setAuth, logout } = useAuthStore();
  const { currentRoom } = useRoomStore();
  const { toasts } = usePlayerStore();
  const [showSearch, setShowSearch] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!currentRoom) setShowSearch(false);
  }, [currentRoom]);
  
  // Hydrate auth from cookies on mount
  useEffect(() => {
    const accessToken = getCookie('spotify_access_token');
    const refreshToken = getCookie('spotify_refresh_token');
    const userStr = getCookie('spotify_user');
    const expiresAtCookie = getCookie('spotify_access_token_expires_at');
    const cookieExpiresAt = Number(expiresAtCookie);
    const expiresAt = expiresAtCookie && Number.isFinite(cookieExpiresAt) ? cookieExpiresAt : 0;
    
    if (accessToken && refreshToken && userStr && !useAuthStore.getState().isAuthenticated) {
      try {
        const user = JSON.parse(decodeURIComponent(userStr));
        setAuth({
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: Math.max(0, (expiresAt - Date.now()) / 1000),
          token_type: 'Bearer',
          scope: '',
        }, user);
      } catch (e) {
        console.error('Failed to parse user cookie:', e);
      }
    } else if (useAuthStore.getState().isAuthenticated) {
      useAuthStore.setState({ expiresAt });
    }
    setHydrated(true);
  }, [setAuth]);
  
  // Handle URL room code
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    if (roomCode && !currentRoom) {
      router.replace(`/room/${roomCode.toUpperCase()}`);
    }
  }, [currentRoom, router]);
  
  if (!hydrated) {
    return (
      <div className="min-h-screen bg-spotify-dark flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-spotify-green border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  
  return (
    <motion.div
      className="min-h-screen bg-spotify-dark flex flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* Global Header */}
      {(isAuthenticated || currentRoom) && (
        <motion.header
          initial={{ y: -100 }}
          animate={{ y: 0 }}
          className="fixed top-0 left-0 right-0 z-40 bg-spotify-dark/95 backdrop-blur-xl border-b border-white/10"
        >
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
            <motion.div
              className="flex items-center gap-3"
              whileHover={{ scale: 1.02 }}
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-spotify-green to-green-600 flex items-center justify-center shadow-lg">
                <svg className="w-5 h-5 text-black" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </div>
              <span className="text-xl font-bold gradient-text">DuoSync</span>
            </motion.div>
            
            <div className="flex items-center gap-4">
              {currentRoom && (
                <>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    whileHover={{ scale: 1.05 }}
                    className="hidden md:flex items-center gap-2 px-4 py-2 bg-white/10 rounded-xl text-spotify-lightgray hover:text-white hover:bg-white/20 transition-colors"
                    onClick={() => setShowSearch(true)}
                    aria-label="Search tracks and playlists"
                  >
                    <Search className="w-4 h-4" />
                    <span>Search</span>
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    whileHover={{ scale: 1.05 }}
                    className="md:hidden p-2 rounded-xl text-spotify-lightgray hover:text-white hover:bg-white/10"
                    onClick={() => setShowSearch(true)}
                    aria-label="Search tracks and playlists"
                  >
                    <Search className="w-5 h-5" />
                  </motion.button>
                </>
              )}
              
              {/* User Avatar */}
              {user?.images?.[0]?.url && (
                <img
                  src={user.images[0].url}
                  alt={user.display_name || 'User'}
                  className="w-8 h-8 rounded-full border border-white/10"
                />
              )}
              {isAuthenticated && (
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  className="p-2 rounded-xl text-spotify-lightgray hover:text-white hover:bg-white/10"
                  onClick={logout}
                  aria-label="Logout"
                >
                  <LogOut className="w-5 h-5" />
                </motion.button>
              )}
            </div>
          </div>
        </motion.header>
      )}
      
      {/* Main Content */}
      <main className="flex-1 pt-16 pb-20 px-4">
        <div className="max-w-7xl mx-auto w-full">
          {/* Room Lobby / Player */}
          <RoomLobby />
          
          {/* Player (shown when in room) */}
          {currentRoom && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-8"
            >
              <Player />
            </motion.div>
          )}
        </div>
      </main>
      
      {/* Search Panel */}
      <AnimatePresence>
        {showSearch && (
          <SearchPanel
            onClose={() => setShowSearch(false)}
          />
        )}
      </AnimatePresence>
      
      {/* Global Toast Notifications */}
      <AnimatePresence>
        {toasts.map((toast) => (
          <ToastBanner key={toast.id} toast={toast} />
        ))}
      </AnimatePresence>
    </motion.div>
  );
}