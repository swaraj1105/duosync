'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Volume2,
  VolumeX,
  ListMusic,
  Search,
  Trash2,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Music,
  Radio,
} from 'lucide-react';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';
import { getSpotifyPlaybackErrorMessage } from '@/lib/spotify';
import { useRoomStore } from '@/stores/roomStore';
import { usePlayerStore } from '@/stores/playerStore';
import { SearchPanel } from '@/components/Search';
import type { QueuedTrack, RoomMember } from '@/types';

type PlayerTab = 'player' | 'search' | 'queue';

const formatTime = (ms: number): string => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

function SharedQueuePanel({
  queue,
  userId,
  members,
  onPlayTrack,
  onRemoveTrack,
  onReorderTrack,
  onClearQueue,
  onOpenSearch,
}: {
  queue: QueuedTrack[];
  userId: string | null;
  members: RoomMember[];
  onPlayTrack: (track: QueuedTrack) => void;
  onRemoveTrack: (trackId: string) => void;
  onReorderTrack: (fromIndex: number, toIndex: number) => void;
  onClearQueue: () => void;
  onOpenSearch: () => void;
}) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  return (
    <section id="shared-queue" className="h-[min(20rem,calc(100dvh-25rem))] min-h-64 flex flex-col rounded-2xl border border-white/10 bg-spotify-gray/80 overflow-hidden">
      <header className="flex items-center justify-between gap-3 p-4 border-b border-white/10">
        <div>
          <h2 className="font-semibold text-white">Shared queue</h2>
          <p className="text-xs text-spotify-lightgray/60">{queue.length} {queue.length === 1 ? 'track' : 'tracks'}</p>
        </div>
        {queue.length > 0 && (
          <button
            type="button"
            className="min-h-11 px-3 rounded-lg text-xs text-spotify-lightgray hover:text-white hover:bg-white/10"
            onClick={onClearQueue}
          >
            Clear
          </button>
        )}
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-3">
        {queue.length === 0 ? (
          <div className="h-full min-h-48 flex flex-col items-center justify-center text-center text-spotify-lightgray/65">
            <ListMusic className="w-10 h-10 mb-3 opacity-40" />
            <p className="font-medium text-white/80">Your queue is clear</p>
            <p className="mt-1 text-sm">Add something for everyone to hear next.</p>
            <button
              type="button"
              onClick={onOpenSearch}
              className="mt-4 min-h-11 px-4 rounded-full bg-white/10 text-white hover:bg-white/15"
            >
              Find music
            </button>
          </div>
        ) : (
          <ul className="space-y-1">
            {queue.map((track, index) => {
              const addedBy = track.addedBy === userId
                ? 'You'
                : members.find((member) => member.user_id === track.addedBy)?.display_name || 'Partner';

              return (
                <li
                  key={`${track.id}-${index}`}
                  className={`flex min-w-0 items-center gap-1 p-1 rounded-xl transition-colors sm:gap-2 sm:p-2 ${
                    draggedIndex === index ? 'bg-white/10 opacity-50' : 'hover:bg-white/5'
                  }`}
                  onDragOver={(event) => {
                    if (draggedIndex === null || draggedIndex === index) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const fromIndex = Number(event.dataTransfer.getData('text/plain'));
                    if (Number.isInteger(fromIndex) && fromIndex >= 0 && fromIndex < queue.length && fromIndex !== index) {
                      onReorderTrack(fromIndex, index);
                    }
                    setDraggedIndex(null);
                  }}
                >
                  <span className="hidden w-5 text-right text-xs text-spotify-lightgray/45 sm:block">{index + 1}</span>
                  <img
                    src={track.album.images[1]?.url || track.album.images[0]?.url || '/placeholder-album.png'}
                    alt=""
                    className="w-10 h-10 shrink-0 rounded object-cover"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{track.name}</p>
                    <p className="text-xs text-spotify-lightgray/60 truncate">
                      {track.artists.map((artist) => artist.name).join(', ')} · Added by {addedBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    draggable
                    className="hidden h-10 w-8 shrink-0 cursor-grab items-center justify-center rounded-full text-spotify-lightgray/60 hover:bg-white/10 hover:text-white active:cursor-grabbing sm:flex"
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', String(index));
                      setDraggedIndex(index);
                    }}
                    onDragEnd={() => setDraggedIndex(null)}
                    aria-label={`Drag to move ${track.name}`}
                    title="Drag to reorder"
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>
                  <div className="flex shrink-0 flex-col sm:hidden">
                    <button
                      type="button"
                      className="flex h-7 w-8 items-center justify-center rounded text-spotify-lightgray/70 hover:bg-white/10 disabled:opacity-30"
                      onClick={() => onReorderTrack(index, index - 1)}
                      disabled={index === 0}
                      aria-label={`Move ${track.name} up`}
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="flex h-7 w-8 items-center justify-center rounded text-spotify-lightgray/70 hover:bg-white/10 disabled:opacity-30"
                      onClick={() => onReorderTrack(index, index + 1)}
                      disabled={index === queue.length - 1}
                      aria-label={`Move ${track.name} down`}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 flex items-center justify-center rounded-full text-spotify-green hover:bg-white/10"
                    onClick={() => onPlayTrack(track)}
                    aria-label={`Play ${track.name} now`}
                    title="Play now"
                  >
                    <Play className="w-4 h-4 fill-current" />
                  </button>
                  <button
                    type="button"
                    className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 flex items-center justify-center rounded-full text-spotify-lightgray/60 hover:text-red-400 hover:bg-white/10"
                    onClick={() => onRemoveTrack(track.id)}
                    aria-label={`Remove ${track.name} from the shared queue`}
                    title="Remove from shared queue"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export function Player() {
  const {
    currentTrack,
    isPlaying,
    progressMs,
    durationMs,
    volume,
    deviceId,
    deviceName,
    shuffle,
    repeat,
    queue,
    partnerConnected,
    partnerName,
    partnerAvatar,
    partnerStatus,
    partnerDevice,
    ambientColor,
    audioActivationRequired,
    roomReactions,
    play,
    pause,
    seek,
    next,
    previous,
    changeVolume,
    toggleShuffle,
    toggleRepeat,
    removeQueuedTrack,
    reorderQueuedTracks,
    clearQueuedTracks,
    activateAudio,
    sendReaction,
    initializePlayer,
  } = useSpotifyPlayer();
  
  const { userId, members } = useRoomStore();
  const { addToast } = usePlayerStore();
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PlayerTab>('player');
  const [isDesktop, setIsDesktop] = useState(false);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const isProgressDraggingRef = useRef(false);
  const volumeRef = useRef<HTMLDivElement>(null);
  const isVolumeDraggingRef = useRef(false);
  
  // Initialize player on mount
  useEffect(() => {
    initializePlayer();
  }, [initializePlayer]);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const updateViewport = () => setIsDesktop(desktopQuery.matches);
    updateViewport();
    desktopQuery.addEventListener('change', updateViewport);
    return () => desktopQuery.removeEventListener('change', updateViewport);
  }, []);
  
  const getProgressAtPointer = (clientX: number) => {
    if (!progressRef.current || durationMs <= 0) return null;
    const rect = progressRef.current.getBoundingClientRect();
    if (rect.width === 0) return null;
    const percent = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    return percent * durationMs;
  };

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const positionMs = getProgressAtPointer(e.clientX);
    if (positionMs === null) return;

    e.preventDefault();
    isProgressDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setHoverProgress(positionMs);
  };

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const positionMs = getProgressAtPointer(e.clientX);
    if (positionMs === null) return;
    if (isProgressDraggingRef.current || e.pointerType === 'mouse') {
      setHoverProgress(positionMs);
    }
  };

  const handleProgressPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isProgressDraggingRef.current) return;

    isProgressDraggingRef.current = false;
    const positionMs = getProgressAtPointer(e.clientX);
    setHoverProgress(null);
    if (positionMs !== null) seek(positionMs);
  };

  const handleProgressPointerCancel = () => {
    isProgressDraggingRef.current = false;
    setHoverProgress(null);
  };

  const handleProgressKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let positionMs: number;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        positionMs = Math.max(progressMs - 5000, 0);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        positionMs = Math.min(progressMs + 5000, durationMs);
        break;
      case 'Home':
        positionMs = 0;
        break;
      case 'End':
        positionMs = durationMs;
        break;
      default:
        return;
    }

    e.preventDefault();
    e.stopPropagation();
    seek(positionMs);
  };
  
  // Handle volume slider
  const handleVolumePointer = (clientX: number) => {
    if (!volumeRef.current) return;
    const rect = volumeRef.current.getBoundingClientRect();
    if (rect.width === 0) return;
    const percent = (clientX - rect.left) / rect.width;
    const newVolume = Math.min(Math.max(percent * 100, 0), 100);
    changeVolume(newVolume);
  };

  const handleVolumePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isVolumeDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    handleVolumePointer(e.clientX);
  };

  const handleVolumePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isVolumeDraggingRef.current) handleVolumePointer(e.clientX);
  };

  const stopVolumeDragging = () => {
    isVolumeDraggingRef.current = false;
  };

  const handleVolumeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let newVolume: number;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        newVolume = Math.max(volume - 10, 0);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        newVolume = Math.min(volume + 10, 100);
        break;
      case 'Home':
        newVolume = 0;
        break;
      case 'End':
        newVolume = 100;
        break;
      default:
        return;
    }

    e.preventDefault();
    e.stopPropagation();
    changeVolume(newVolume);
  };
  
  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          isPlaying ? pause() : play();
          break;
        case 'ArrowRight':
          e.preventDefault();
          seek(Math.min(progressMs + 5000, durationMs));
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seek(Math.max(progressMs - 5000, 0));
          break;
        case 'ArrowUp':
          e.preventDefault();
          changeVolume(Math.min(volume + 10, 100));
          break;
        case 'ArrowDown':
          e.preventDefault();
          changeVolume(Math.max(volume - 10, 0));
          break;
        case 'KeyN':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            next();
          }
          break;
        case 'KeyP':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            previous();
          }
          break;
        case 'KeyS':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleShuffle();
          }
          break;
        case 'KeyR':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleRepeat();
          }
          break;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, progressMs, durationMs, volume, play, pause, seek, next, previous, changeVolume, toggleShuffle, toggleRepeat]);

  const handleQueueTrackPlay = async (track: QueuedTrack) => {
    try {
      const started = await play(track.uri, 0, true);
      if (!started) {
        addToast({ message: 'Spotify is still connecting. Try again in a moment.', type: 'warning' });
        return;
      }
      setActiveTab('player');
      addToast({ message: `Playing "${track.name}" now`, type: 'success' });
    } catch (error) {
      addToast({ message: getSpotifyPlaybackErrorMessage(error), type: 'error' });
    }
  };

  const renderWorkspace = (playerContent: ReactNode) => (
    <div className="relative w-full min-w-0 max-w-full overflow-x-clip pb-24 lg:pb-0">
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start">
        <section className={activeTab === 'player' ? 'block min-w-0' : 'hidden min-w-0 lg:block'}>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-spotify-dark shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  audioActivationRequired ? 'bg-amber-400' :
                  deviceId && partnerConnected ? 'bg-spotify-green' :
                  'bg-spotify-lightgray/50 animate-pulse'
                }`} />
                <span className={`text-sm font-semibold ${
                  audioActivationRequired ? 'text-amber-300' :
                  deviceId && partnerConnected ? 'text-spotify-green' :
                  'text-spotify-lightgray'
                }`}>
                  {audioActivationRequired ? 'Tap to Enable Audio' : deviceId && partnerConnected ? 'Synced' : 'Connecting...'}
                </span>
                <span className="hidden sm:inline truncate text-xs text-spotify-lightgray/50">
                  {deviceName || (deviceId ? 'Spotify Web Player' : 'Waiting for Spotify device')}
                </span>
              </div>
              {partnerConnected && (
                <div className="flex min-w-0 items-center gap-2 text-xs text-spotify-lightgray">
                  {partnerAvatar && (
                    <img src={partnerAvatar} alt="" className="h-6 w-6 rounded-full object-cover" />
                  )}
                  <span className="truncate">{partnerName || 'Partner'} · {partnerStatus}</span>
                  {partnerDevice && <span className="hidden xl:inline truncate text-spotify-lightgray/50">{partnerDevice}</span>}
                </div>
              )}
            </div>

            {audioActivationRequired && (
              <button
                type="button"
                className="mx-4 mt-4 flex min-h-12 w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 font-semibold text-black transition hover:bg-amber-200"
                onClick={() => {
                  void activateAudio().then((activated) => {
                    if (!activated) addToast({
                      message: 'Tap again after the Spotify player finishes connecting.',
                      type: 'warning',
                    });
                  });
                }}
              >
                <Radio className="h-4 w-4" />
                Tap to Enable Audio
              </button>
            )}

            {playerContent}

            <div className="flex items-center justify-center gap-2 border-t border-white/5 px-3 py-3 sm:gap-3">
              <span className="mr-1 text-xs text-spotify-lightgray/60">React</span>
              {(['❤️', '🔥', '😭', '✨'] as const).map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/5 text-xl transition hover:scale-110 hover:bg-white/10 active:scale-95"
                  aria-label={`Send ${emoji} reaction`}
                  onClick={() => {
                    void sendReaction(emoji).then((sent) => {
                      if (!sent) addToast({
                        message: 'Room connection is still starting. Try your reaction again shortly.',
                        type: 'warning',
                      });
                    });
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className={activeTab === 'player' ? 'hidden w-full min-w-0 lg:block' : 'block w-full min-w-0 lg:block'}>
          <div className="grid min-w-0 gap-4">
            <div className={activeTab === 'search' ? 'block min-w-0' : 'hidden min-w-0 lg:block'}>
              <SearchPanel
                embedded
                active={isDesktop || activeTab === 'search'}
                focusOnActive={!isDesktop && activeTab === 'search'}
                onClose={() => setActiveTab('player')}
              />
            </div>
            <div className={activeTab === 'queue' ? 'block min-w-0' : 'hidden min-w-0 lg:block'}>
              <SharedQueuePanel
                queue={queue}
                userId={userId}
                members={members}
                onPlayTrack={(track) => { void handleQueueTrackPlay(track); }}
                onRemoveTrack={(trackId) => { void removeQueuedTrack(trackId); }}
                onReorderTrack={(fromIndex, toIndex) => { void reorderQueuedTracks(fromIndex, toIndex); }}
                onClearQueue={() => { void clearQueuedTracks(); }}
                onOpenSearch={() => {
                  setActiveTab('search');
                  if (isDesktop) document.getElementById('spotify-search-input')?.focus();
                }}
              />
            </div>
          </div>
        </aside>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-spotify-dark/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur-xl lg:hidden" aria-label="Room panels">
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {([
            { id: 'player', label: 'Player', icon: Music },
            { id: 'search', label: 'Search', icon: Search },
            { id: 'queue', label: 'Queue', icon: ListMusic },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-pressed={activeTab === id}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition ${
                activeTab === id ? 'text-spotify-green' : 'text-spotify-lightgray/70'
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                {id === 'queue' && queue.length > 0 && (
                  <span className="absolute -right-2 -top-2 min-w-4 rounded-full bg-spotify-green px-1 text-[10px] leading-4 text-black">
                    {queue.length > 99 ? '99+' : queue.length}
                  </span>
                )}
              </span>
              {label}
            </button>
          ))}
        </div>
      </nav>

      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] sm:bottom-4">
        <div className="relative mx-auto h-20 max-w-7xl">
          <AnimatePresence>
            {roomReactions.map((reaction, index) => (
              <motion.div
                key={reaction.id}
                initial={{ opacity: 0, y: 18, scale: 0.7 }}
                animate={{ opacity: 1, y: -70, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 1.8, ease: 'easeOut' }}
                className="absolute bottom-0 flex items-center gap-2 rounded-full border border-white/10 bg-black/70 px-3 py-2 shadow-xl backdrop-blur"
                style={{ left: `${8 + (index % 4) * 21}%` }}
                aria-live="polite"
              >
                <span className="text-2xl">{reaction.emoji}</span>
                <span className="max-w-24 truncate text-xs text-white">{reaction.senderName}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
  
  if (!currentTrack) {
    return renderWorkspace(
      <motion.div
        className="flex min-h-[26rem] items-center justify-center bg-gradient-to-br from-spotify-dark via-spotify-dark to-spotify-gray/40 p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        style={{ background: ambientColor ? `radial-gradient(ellipse at center, ${ambientColor}33 0%, #121212 70%)` : undefined }}
      >
        <div className="text-center text-spotify-lightgray">
          <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-white/5">
            <Music className="h-10 w-10 opacity-60" />
          </div>
          <p className="text-xl font-semibold text-white">Your room is ready</p>
          <p className="mt-2 text-sm">Choose a track or playlist to start listening together.</p>
          <button
            type="button"
            className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-spotify-green px-5 font-semibold text-black transition hover:bg-green-400"
            onClick={() => setActiveTab('search')}
          >
            <Search className="h-4 w-4" />
            Find music
          </button>
        </div>
      </motion.div>
    );
  }
  
  const progressPercent = durationMs > 0 ? (progressMs / durationMs) * 100 : 0;
  const hoverPercent = hoverProgress !== null && durationMs > 0 ? (hoverProgress / durationMs) * 100 : 0;
  
  return renderWorkspace(
    <motion.div
      className="relative flex min-h-[34rem] flex-col bg-spotify-dark sm:min-h-[38rem]"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      style={{ background: ambientColor ? `radial-gradient(ellipse at center, ${ambientColor}44 0%, #121212 70%)` : undefined }}
    >
      {/* Ambient glow background */}
      {ambientColor && (
        <motion.div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse 80% 80% at 50% 20%, ${ambientColor}66 0%, transparent 70%)`,
          }}
          animate={{ opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      
      {/* Album Art & Track Info */}
      <motion.div
        className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 relative z-10"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, delay: 0.1 }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentTrack.id}
            className="relative"
            initial={{ opacity: 0, scale: 0.9, rotateY: 10 }}
            animate={{ opacity: 1, scale: 1, rotateY: 0 }}
            exit={{ opacity: 0, scale: 0.9, rotateY: -10 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            {ambientColor && (
              <div
                className="pointer-events-none absolute -inset-8 rounded-full opacity-30 blur-3xl"
                style={{ backgroundColor: ambientColor }}
                aria-hidden="true"
              />
            )}
            {/* Album Art */}
            <div className="relative w-[min(64vw,16rem)] h-[min(64vw,16rem)] sm:w-72 sm:h-72 md:w-80 md:h-80 rounded-xl overflow-hidden shadow-2xl">
              <img
                src={currentTrack.album.images[0]?.url || '/placeholder-album.png'}
                alt={currentTrack.album.name}
                className="w-full h-full object-cover"
              />
              
              {/* Play overlay on hover */}
              <motion.div
                className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0"
                whileHover={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
              >
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  whileHover={{ scale: 1.1 }}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-spotify-green flex items-center justify-center shadow-2xl"
                  onClick={() => isPlaying ? pause() : play()}
                >
                  {isPlaying ? (
                    <Pause className="w-8 h-8 text-black ml-1" />
                  ) : (
                    <Play className="w-8 h-8 text-black ml-2" />
                  )}
                </motion.button>
              </motion.div>
            </div>
            
            {/* Track Info */}
            <div className="mt-6 text-center">
              <AnimatePresence mode="wait">
                <motion.h2
                  key={currentTrack.name}
                  className="text-2xl sm:text-3xl font-bold text-white truncate max-w-xs mx-auto"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                >
                  {currentTrack.name}
                </motion.h2>
              </AnimatePresence>
              
              <AnimatePresence mode="wait">
                <motion.p
                  key={currentTrack.artists.map(a => a.name).join(', ')}
                  className="text-spotify-lightgray mt-1 truncate max-w-xs mx-auto"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.3, delay: 0.05 }}
                >
                  {currentTrack.artists.map((a) => a.name).join(', ')}
                </motion.p>
              </AnimatePresence>
              
              <AnimatePresence mode="wait">
                <motion.p
                  key={currentTrack.album.name}
                  className="text-spotify-lightgray/70 text-sm mt-0.5 truncate max-w-xs mx-auto"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.3, delay: 0.1 }}
                >
                  {currentTrack.album.name}
                </motion.p>
              </AnimatePresence>
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>
      
      {/* Progress Bar */}
      <div className="px-3 sm:px-8 pb-4 relative z-10">
        <div
          ref={progressRef}
          role="slider"
          aria-label="Playback position"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={durationMs}
          aria-valuenow={progressMs}
          aria-valuetext={`${formatTime(progressMs)} of ${formatTime(durationMs)}`}
          tabIndex={0}
          className="group relative h-2 rounded-full bg-spotify-gray cursor-pointer touch-none"
          onPointerDown={handleProgressPointerDown}
          onPointerMove={handleProgressPointerMove}
          onPointerUp={handleProgressPointerUp}
          onPointerCancel={handleProgressPointerCancel}
          onLostPointerCapture={handleProgressPointerCancel}
          onPointerLeave={() => {
            if (!isProgressDraggingRef.current) setHoverProgress(null);
          }}
          onKeyDown={handleProgressKeyDown}
        >
          {/* Background progress */}
          <div
            className="absolute top-0 left-0 h-full rounded-full bg-spotify-lightgray/30"
            style={{ width: '100%' }}
          />
          
          {/* Played progress */}
          <motion.div
            className="absolute top-0 left-0 h-full rounded-full bg-spotify-green"
            style={{ width: `${progressPercent}%` }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.1, ease: 'linear' }}
          />
          
          {/* Hover preview */}
          {hoverProgress !== null && (
            <motion.div
              className="absolute top-0 left-0 h-full rounded-full bg-spotify-green/50"
              style={{ width: `${hoverPercent}%` }}
              initial={{ width: 0 }}
              animate={{ width: `${hoverPercent}%` }}
              transition={{ duration: 0.1 }}
            />
          )}
          
          {/* Progress handle */}
          <motion.div
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-lg transform -translate-x-1/2 opacity-0 transition-opacity group-hover:opacity-100"
            style={{ left: `${progressPercent}%` }}
            animate={{ left: `${progressPercent}%` }}
            transition={{ duration: 0.1, ease: 'linear' }}
          />
          
          {/* Hover handle */}
          {hoverProgress !== null && (
            <motion.div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-lg transform -translate-x-1/2"
              style={{ left: `${hoverPercent}%` }}
              initial={{ left: 0, scale: 0 }}
              animate={{ left: `${hoverPercent}%`, scale: 1 }}
              transition={{ duration: 0.1 }}
            />
          )}
          
          {/* Time tooltip on hover */}
          {hoverProgress !== null && (
            <motion.div
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-black/80 rounded text-xs text-white whitespace-nowrap transition-all"
              style={{ left: `${Math.min(Math.max(hoverPercent, 8), 92)}%` }}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {formatTime(hoverProgress)} / {formatTime(durationMs)}
            </motion.div>
          )}
        </div>
        
        {/* Time labels */}
        <div className="flex justify-between text-xs text-spotify-lightgray mt-1.5">
          <span>{formatTime(progressMs)}</span>
          <span>{formatTime(durationMs)}</span>
        </div>
      </div>
      
      {/* Controls */}
      <div className="px-3 sm:px-8 pb-4 sm:pb-8 relative z-10">
        <div className="flex flex-col items-center gap-4">
          {/* Main Controls */}
          <div className="flex items-center gap-2 sm:gap-6">
            {/* Shuffle */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.1 }}
              className={`p-2 rounded-full transition-colors ${
                shuffle ? 'text-spotify-green' : 'text-spotify-lightgray/70 hover:text-white'
              }`}
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
            >
              <Shuffle className="w-5 h-5" />
            </motion.button>
            
            {/* Previous */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.1 }}
              className="p-2 text-spotify-lightgray hover:text-white transition-colors"
              onClick={previous}
              aria-label="Previous track"
            >
              <SkipBack className="w-6 h-6" />
            </motion.button>
            
            {/* Play/Pause */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.05 }}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-spotify-green flex items-center justify-center shadow-xl shadow-spotify-green/50 transition-all"
              onClick={() => isPlaying ? pause() : play()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 text-black ml-1" />
              ) : (
                <Play className="w-7 h-7 text-black ml-2" />
              )}
            </motion.button>
            
            {/* Next */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.1 }}
              className="p-2 text-spotify-lightgray hover:text-white transition-colors"
              onClick={next}
              aria-label="Next track"
            >
              <SkipForward className="w-6 h-6" />
            </motion.button>
            
            {/* Repeat */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.1 }}
              className={`p-2 rounded-full transition-colors ${
                repeat !== 'off' ? 'text-spotify-green' : 'text-spotify-lightgray/70 hover:text-white'
              }`}
              onClick={toggleRepeat}
              aria-label={`Repeat: ${repeat}`}
            >
              <Repeat className="w-5 h-5" />
              {repeat === 'track' && (
                <span className="absolute -top-1 -right-1 text-[8px] text-spotify-green font-bold">1</span>
              )}
            </motion.button>
          </div>
          
          {/* Secondary Controls */}
          <div className="flex items-center gap-4 w-full max-w-2xl justify-between">
            {/* Queue */}
            <div className="flex items-center gap-2">
              {/* Queue Button */}
              <motion.button
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.1 }}
                className="relative p-2 rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10 transition-colors"
                onClick={() => {
                  setActiveTab('queue');
                  if (isDesktop) {
                    document.getElementById('shared-queue')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }
                }}
                aria-label={`Queue (${queue.length})`}
              >
                <ListMusic className="w-5 h-5" />
                {queue.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 text-xs bg-spotify-green rounded-full flex items-center justify-center">
                    {queue.length > 99 ? '99+' : queue.length}
                  </span>
                )}
              </motion.button>
            </div>
            
            {/* Right side - Volume */}
            <div className="flex items-center gap-2">
              <motion.button
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.1 }}
                className="p-2 rounded-full text-spotify-lightgray/70 hover:text-white transition-colors"
                onClick={() => setIsVolumeOpen(!isVolumeOpen)}
                aria-label="Volume"
              >
                {volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </motion.button>
              
              {isVolumeOpen && (
                <motion.div
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="relative"
                >
                  <div
                    ref={volumeRef}
                    role="slider"
                    aria-label="Volume"
                    aria-orientation="horizontal"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={volume}
                    aria-valuetext={`${volume}%`}
                    tabIndex={0}
                    className="w-32 h-2 bg-spotify-gray rounded-full cursor-pointer relative touch-none"
                    onPointerDown={handleVolumePointerDown}
                    onPointerMove={handleVolumePointerMove}
                    onPointerUp={stopVolumeDragging}
                    onPointerCancel={stopVolumeDragging}
                    onLostPointerCapture={stopVolumeDragging}
                    onKeyDown={handleVolumeKeyDown}
                  >
                    <div
                      className="absolute top-0 left-0 h-full rounded-full bg-spotify-green"
                      style={{ width: `${volume}%` }}
                    />
                    <motion.div
                      className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-lg transform -translate-x-1/2"
                      style={{ left: `${volume}%` }}
                      animate={{ left: `${volume}%` }}
                      transition={{ duration: 0.1, ease: 'linear' }}
                    />
                  </div>
                </motion.div>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}