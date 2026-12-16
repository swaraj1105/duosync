'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  LogIn,
  Copy,
  Check,
  X,
  Share2,
  Users,
  Loader2,
  AlertCircle,
  Home,
  ArrowLeft,
} from 'lucide-react';
import { useRoomSync } from '@/hooks/useRoomSync';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { getStoredRoomSession, useRoomStore } from '@/stores/roomStore';

const LOGIN_ERRORS: Record<string, string> = {
  state_mismatch: "The Spotify login didn't finish. Please try Connect again.",
  no_code_verifier: "The Spotify login didn't finish. Please try Connect again.",
  auth_failed: 'Spotify did not allow the login. Please try again.',
  no_code: 'Spotify did not allow the login. Please try again.',
  token_exchange_failed: 'Could not complete the Spotify login. Please try again.',
  login_failed: 'Could not start the Spotify login. Please try again.',
  join_failed: 'Could not join this room. It may be full or the invite link may be invalid.',
};

export function RoomLobby() {
  const { isAuthenticated, user } = useAuthStore();
  const { currentRoom, isHost, roomCode, members, isCreating, isJoining, error, createRoom, joinRoom, leaveRoom, copyInviteLink, getInviteLink, clearError } = useRoomSync();
  const clearRoom = useRoomStore((state) => state.clearRoom);
  const { resetPlayer, addToast } = usePlayerStore();
  
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isRestoringRoom, setIsRestoringRoom] = useState(false);
  const roomRestoreAttemptedRef = useRef(false);

  // Show why a Spotify login failed (the callback sends ?error=...)
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('error');
    if (code) setLoginError(LOGIN_ERRORS[code] || 'Something went wrong with the Spotify login.');
  }, []);

  useEffect(() => {
    if (!isAuthenticated || currentRoom || roomRestoreAttemptedRef.current) return;

    const savedRoom = getStoredRoomSession();
    if (!savedRoom) return;
    roomRestoreAttemptedRef.current = true;

    if (savedRoom.userId !== user?.id) {
      clearRoom();
      return;
    }

    setIsRestoringRoom(true);
    void joinRoom(savedRoom.roomCode).then((success) => {
      if (!success) {
        addToast({
          message: 'Could not reconnect to your room. Check your connection and refresh to retry.',
          type: 'error',
        });
      }
    }).finally(() => setIsRestoringRoom(false));
  }, [isAuthenticated, currentRoom, user?.id, clearRoom, joinRoom, addToast]);
  
  // If in a room, show room view
  if (currentRoom) {
    return <RoomView />;
  }

  if (isRestoringRoom) {
    return (
      <div className="min-h-screen bg-spotify-dark flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 border-4 border-spotify-green border-t-transparent rounded-full animate-spin" />
          <p className="text-spotify-lightgray">Reconnecting to your room...</p>
        </div>
      </div>
    );
  }
  
  // If not authenticated, show login prompt
  if (!isAuthenticated) {
    return (
      <motion.div
        className="min-h-screen bg-spotify-dark flex items-center justify-center p-8"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <motion.div
          className="text-center max-w-md"
          initial={{ y: 20 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <motion.div
            className="w-24 h-24 mx-auto mb-8 rounded-2xl bg-gradient-to-br from-spotify-green to-green-600 flex items-center justify-center shadow-2xl"
            animate={{ rotate: [0, 0, 360] }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
          >
            <Music className="w-12 h-12 text-black" />
          </motion.div>
          
          <h1 className="text-4xl font-bold text-white mb-4">DuoSync</h1>
          <p className="text-spotify-lightgray text-lg mb-8">
            Listen to music together in perfect sync with a friend.
          </p>
          
          {loginError && (
            <p className="mb-4 flex items-center justify-center gap-2 text-sm text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {loginError}
            </p>
          )}

          <motion.button
            whileTap={{ scale: 0.98 }}
            whileHover={{ scale: 1.02 }}
            className="w-full py-4 px-8 bg-spotify-green text-black font-semibold rounded-xl text-lg flex items-center justify-center gap-2 mx-auto shadow-lg shadow-spotify-green/30"
            onClick={() => window.location.href = '/api/auth/login'}
          >
            <LogIn className="w-5 h-5" />
            Connect with Spotify
          </motion.button>
          
          <p className="mt-6 text-sm text-spotify-lightgray/60">
            Requires Spotify Premium for full playback control
          </p>
        </motion.div>
      </motion.div>
    );
  }
  
  // Authenticated but not in a room - show lobby
  return (
    <motion.div
      className="min-h-screen bg-spotify-dark flex flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-8">
        <motion.div
          className="w-full max-w-2xl"
          initial={{ y: 20 }}
          animate={{ y: 0 }}
        >
          {/* Create Room Card */}
          <motion.div
            className="bg-spotify-gray rounded-2xl p-8 border border-white/10"
            whileHover={{ y: -4, boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="w-14 h-14 rounded-xl bg-spotify-green/20 flex items-center justify-center">
                <Plus className="w-7 h-7 text-spotify-green" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Create a Room</h2>
                <p className="text-spotify-lightgray/70 text-sm">Start a new listening session</p>
              </div>
            </div>
            
            <motion.button
              whileTap={{ scale: 0.98 }}
              whileHover={{ scale: 1.01 }}
              className="w-full py-4 px-6 bg-spotify-green text-black font-semibold rounded-xl text-lg flex items-center justify-center gap-2 shadow-lg shadow-spotify-green/30 disabled:opacity-50"
              onClick={createRoom}
              disabled={isCreating}
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <Music className="w-5 h-5" />
                  Create Room
                </>
              )}
            </motion.button>
            
            <p className="mt-4 text-center text-sm text-spotify-lightgray/60">
              Share the 6-character code or invite link with a friend
            </p>
          </motion.div>
          
          {/* Or Divider */}
          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-spotify-dark text-spotify-lightgray/50">OR</span>
            </div>
          </div>
          
          {/* Join Room Card */}
          <motion.div
            className="bg-spotify-gray rounded-2xl p-8 border border-white/10"
            whileHover={{ y: -4, boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="w-14 h-14 rounded-xl bg-blue-500/20 flex items-center justify-center">
                <LogIn className="w-7 h-7 text-blue-500" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Join a Room</h2>
                <p className="text-spotify-lightgray/70 text-sm">Enter a room code from a friend</p>
              </div>
            </div>
            
            <motion.button
              whileTap={{ scale: 0.98 }}
              whileHover={{ scale: 1.01 }}
              className="w-full py-4 px-6 bg-white/10 text-white font-semibold rounded-xl text-lg flex items-center justify-center gap-2 hover:bg-white/20 transition-colors"
              onClick={() => setShowJoinModal(true)}
            >
              <Users className="w-5 h-5" />
              Join Room
            </motion.button>
          </motion.div>
        </motion.div>
      </main>
      
      {/* Join Modal */}
      <AnimatePresence>
        {showJoinModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50"
            onClick={() => setShowJoinModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-spotify-gray rounded-2xl p-6 w-full max-w-md border border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white">Join Room</h2>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  className="w-11 h-11 flex items-center justify-center rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
                  onClick={() => setShowJoinModal(false)}
                  aria-label="Close join room dialog"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>
              
              <div className="mb-6">
                <label className="block text-sm text-spotify-lightgray mb-2">Room Code</label>
                <div className="relative">
                  <input
                    type="text"
                    value={joinCode.toUpperCase()}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    maxLength={6}
                    className="w-full px-4 py-3 bg-spotify-dark border border-white/10 rounded-xl text-white text-2xl font-mono tracking-widest text-center placeholder-spotify-lightgray/30 focus:outline-none focus:border-spotify-green focus:ring-2 focus:ring-spotify-green/20"
                    autoFocus
                  />
                </div>
              </div>
              
              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-4 text-red-500 text-sm flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </motion.p>
              )}
              
              <div className="flex gap-3">
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  className="flex-1 py-3 px-4 bg-white/10 text-white font-semibold rounded-xl hover:bg-white/20 transition-colors"
                  onClick={() => setShowJoinModal(false)}
                >
                  Cancel
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  className="flex-1 py-3 px-4 bg-spotify-green text-black font-semibold rounded-xl disabled:opacity-50"
                  onClick={async () => {
                    const success = await joinRoom(joinCode);
                    if (success) setShowJoinModal(false);
                  }}
                  disabled={isJoining || joinCode.length !== 6}
                >
                  {isJoining ? (
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  ) : (
                    'Join'
                  )}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function RoomView() {
  const { currentRoom, roomCode, members, isHost, userId, leaveRoom, copyInviteLink, getInviteLink, updateMemberStatus } = useRoomSync();
  const { resetPlayer, addToast, partnerConnected } = usePlayerStore();
  const [showInviteLink, setShowInviteLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
  }, []);

  useEffect(() => {
    if (!currentRoom?.id || !userId) return;

    const heartbeat = () => {
      void updateMemberStatus('synced', 'Web Player');
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, 30000);
    return () => window.clearInterval(interval);
  }, [currentRoom?.id, userId, updateMemberStatus]);
  
  const handleLeave = async () => {
    await leaveRoom();
    resetPlayer();
  };
  
  const handleCopyInvite = async () => {
    const success = await copyInviteLink();
    if (!success) {
      addToast({ message: 'Could not copy the invite link. Please copy the room code instead.', type: 'error' });
      return;
    }

    setCopied(true);
    addToast({ message: 'Invite link copied!', type: 'success' });
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleShareInvite = async () => {
    const link = getInviteLink();
    if (!link) return;

    if (typeof navigator.share !== 'function') {
      await handleCopyInvite();
      return;
    }

    try {
      await navigator.share({ title: 'Join my DuoSync listening room', url: link });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      console.error('Share invite error:', error);
      addToast({ message: 'Could not share the invite link. Try copying it instead.', type: 'error' });
    }
  };
  
  return (
    <motion.div
      className="w-full bg-spotify-dark"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* Header */}
      <header className="px-1 sm:px-2 py-3 sm:py-4 flex items-center gap-3 sm:gap-5 border-b border-white/10">
        <motion.button
          whileTap={{ scale: 0.95 }}
          className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
          onClick={handleLeave}
          aria-label="Leave room"
        >
          <ArrowLeft className="w-5 h-5" />
        </motion.button>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-white truncate">Room {roomCode}</h1>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-xs text-spotify-lightgray">
              <span className="w-1.5 h-1.5 rounded-full bg-spotify-green" />
              {members.length}/5 here
            </span>
          </div>
          <p className="text-xs sm:text-sm text-spotify-lightgray/60 truncate">
            {isHost ? 'You are the host' : 'Joined as a guest'}
          </p>
        </div>

        <div className="flex items-center -space-x-2 shrink-0" aria-label="Room members currently online">
          {members.slice(0, 5).map((member) => (
            <div key={member.user_id} className="relative" title={`${member.display_name} is online`}>
              {member.avatar_url ? (
                <img
                  src={member.avatar_url}
                  alt={member.display_name}
                  className="w-8 h-8 rounded-full border-2 border-spotify-dark object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full border-2 border-spotify-dark bg-spotify-gray flex items-center justify-center text-xs text-white">
                  {member.display_name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-spotify-dark ${
                member.user_id === userId || partnerConnected ? 'bg-spotify-green' : 'bg-gray-500'
              }`} />
            </div>
          ))}
        </div>
        
        <motion.button
          whileTap={{ scale: 0.95 }}
          className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
          onClick={() => setShowInviteLink(true)}
          aria-label="Invite friends"
        >
          <Share2 className="w-5 h-5" />
        </motion.button>
      </header>
      
      {/* Members */}
      <div className="hidden px-1 py-4 sm:block sm:px-2">
        <div className="flex items-center justify-center gap-4 flex-wrap">
          {members.map((member, index) => (
            <motion.div
              key={member.user_id}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.1 }}
              className="flex flex-col items-center gap-2"
            >
              <div className="relative">
                {member.avatar_url ? (
                  <img
                    src={member.avatar_url}
                    alt={member.display_name}
                    className={`w-16 h-16 rounded-full border-2 ${
                      member.status === 'synced' ? 'border-spotify-green' :
                      member.status === 'searching' ? 'border-yellow-500' :
                      member.status === 'buffering' ? 'border-blue-500' :
                      'border-gray-500'
                    }`}
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full border-2 border-white/20 flex items-center justify-center bg-spotify-dark">
                    <Music className="w-8 h-8 text-spotify-lightgray/50" />
                  </div>
                )}
                <div className={`absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-spotify-dark ${
                  member.user_id === userId || partnerConnected ? 'bg-spotify-green' : 'bg-gray-500'
                }`} />
                {member.is_host && (
                  <div className="absolute top-0 right-0 w-5 h-5 bg-spotify-green rounded-full flex items-center justify-center">
                    <span className="text-[10px] font-bold text-black">★</span>
                  </div>
                )}
              </div>
              <span className="text-sm font-medium text-white truncate w-24 text-center">{member.display_name}</span>
              <span className="text-xs text-spotify-lightgray/60 capitalize">{member.status}</span>
            </motion.div>
          ))}
        </div>
      </div>
      
      {/* Invite Info */}
      <div className="hidden px-1 pb-4 sm:block sm:px-2">
        <motion.div
          className="bg-spotify-gray/50 rounded-xl p-3 sm:p-4 border border-white/10"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-spotify-green/20 flex items-center justify-center">
                <Share2 className="w-5 h-5 text-spotify-green" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">Invite friends</p>
                <p className="text-xs text-spotify-lightgray/60">Up to 5 people can join this room</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <motion.button
                whileTap={{ scale: 0.95 }}
                className={`min-h-11 flex items-center justify-center gap-2 px-3 text-sm font-medium rounded-lg transition-colors ${
                  copied ? 'bg-spotify-green/15 text-spotify-green' : 'text-spotify-lightgray hover:text-white hover:bg-white/10'
                }`}
                onClick={handleCopyInvite}
                aria-label={copied ? 'Invite link copied' : 'Copy invite link'}
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span className="text-xs">{copied ? 'Copied!' : 'Copy link'}</span>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.95 }}
                className="sm:hidden w-11 h-11 flex items-center justify-center rounded-lg text-spotify-lightgray hover:text-white hover:bg-white/10"
                onClick={handleShareInvite}
                aria-label="Share invite link"
              >
                <Share2 className="w-4 h-4" />
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
      
      {/* Invite Link Modal */}
      <AnimatePresence>
        {showInviteLink && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50"
            onClick={() => setShowInviteLink(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-spotify-gray rounded-2xl p-6 w-full max-w-md border border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white">Invite Link</h2>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  className="w-11 h-11 flex items-center justify-center rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
                  onClick={() => setShowInviteLink(false)}
                  aria-label="Close invite link dialog"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>
              
              <div className="mb-4">
                <label className="block text-sm text-spotify-lightgray mb-2">Copy this link to share</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={getInviteLink() || ''}
                    readOnly
                    className="flex-1 px-4 py-3 bg-spotify-dark border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-spotify-green"
                  />
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    className="min-w-12 px-4 py-3 bg-spotify-green text-black font-semibold rounded-xl"
                    onClick={handleCopyInvite}
                    aria-label={copied ? 'Invite link copied' : 'Copy invite link'}
                  >
                    {copied ? 'Copied!' : <Copy className="w-5 h-5" />}
                  </motion.button>
                </div>
              </div>

              <button
                type="button"
                className="sm:hidden w-full min-h-11 mb-4 flex items-center justify-center gap-2 rounded-xl bg-white/10 text-white"
                onClick={handleShareInvite}
              >
                <Share2 className="w-4 h-4" />
                Share invite
              </button>
              
              <p className="text-xs text-spotify-lightgray/60 text-center">
                Room code: <span className="font-mono text-white">{roomCode}</span>
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// Placeholder Music icon
function Music({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}