'use client';

import { useEffect, useRef, useState } from 'react';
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
  Heart,
  Mic,
  ListMusic,
  Search,
  MoreHorizontal,
  Monitor,
  Smartphone,
  Tablet,
  Speaker,
  Headphones,
  Tv,
  Gamepad2,
  Cast,
  Music,
} from 'lucide-react';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';
import { usePlayerStore } from '@/stores/playerStore';
import { useRoomStore } from '@/stores/roomStore';
import type { SpotifyTrack } from '@/types';

const formatTime = (ms: number): string => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

const getDeviceIcon = (deviceType: string) => {
  switch (deviceType?.toLowerCase()) {
    case 'mobile':
    case 'smartphone':
      return <Smartphone className="w-4 h-4" />;
    case 'tablet':
      return <Tablet className="w-4 h-4" />;
    case 'computer':
    case 'desktop':
      return <Monitor className="w-4 h-4" />;
    case 'speaker':
      return <Speaker className="w-4 h-4" />;
    case 'headphones':
      return <Headphones className="w-4 h-4" />;
    case 'tv':
      return <Tv className="w-4 h-4" />;
    case 'cast':
    case 'cast_video':
      return <Cast className="w-4 h-4" />;
    case 'game_console':
      return <Gamepad2 className="w-4 h-4" />;
    default:
      return <Smartphone className="w-4 h-4" />;
  }
};

function PartnerBadge({ name, avatar, status, device }: {
  name: string | null;
  avatar: string | null;
  status: 'synced' | 'searching' | 'buffering' | 'disconnected';
  device: string | null;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto mb-6 w-fit max-w-full px-4 py-2 bg-black/80 backdrop-blur-sm rounded-full border border-white/10 flex flex-wrap items-center justify-center gap-2 text-sm"
    >
      {avatar && (
        <img
          src={avatar}
          alt={name || 'Partner'}
          className="w-6 h-6 rounded-full border border-spotify-green"
        />
      )}
      <span className="text-white font-medium">{name || 'Partner'}</span>
      <span className={`w-2 h-2 rounded-full ${
        status === 'synced' ? 'bg-spotify-green' :
        status === 'searching' ? 'bg-yellow-500' :
        status === 'buffering' ? 'bg-blue-500' :
        'bg-gray-500'
      }`} />
      <span className="text-spotify-lightgray text-xs capitalize">{status}</span>
      {device && (
        <span className="text-spotify-lightgray/70 text-xs">{device}</span>
      )}
    </motion.div>
  );
}

export function Player() {
  const {
    currentTrack,
    isPlaying,
    progressMs,
    durationMs,
    volume,
    shuffle,
    repeat,
    deviceId,
    deviceName,
    queue,
    partnerConnected,
    partnerName,
    partnerAvatar,
    partnerStatus,
    partnerDevice,
    ambientColor,
    play,
    pause,
    seek,
    next,
    previous,
    changeVolume,
    toggleShuffle,
    toggleRepeat,
    queueTrack,
    removeQueuedTrack,
    reorderQueuedTracks,
    clearQueuedTracks,
    likeTrack,
    initializePlayer,
  } = useSpotifyPlayer();
  
  const { userId } = useRoomStore();
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [isDeviceMenuOpen, setIsDeviceMenuOpen] = useState(false);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const volumeRef = useRef<HTMLDivElement>(null);
  const isVolumeDraggingRef = useRef(false);
  
  // Initialize player on mount
  useEffect(() => {
    initializePlayer();
  }, [initializePlayer]);
  
  // Handle progress bar click
  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current) return;
    const rect = progressRef.current.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    const positionMs = Math.min(Math.max(percent * durationMs, 0), durationMs);
    seek(positionMs);
  };
  
  // Handle progress bar hover
  const handleProgressHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current) return;
    const rect = progressRef.current.getBoundingClientRect();
    const percent = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    setHoverProgress(percent * durationMs);
  };
  
  const handleProgressLeave = () => {
    setHoverProgress(null);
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
  
  if (!currentTrack) {
    return (
      <motion.div
        className="w-full h-full flex items-center justify-center bg-spotify-dark"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        style={{ background: ambientColor ? `radial-gradient(ellipse at center, ${ambientColor}33 0%, #121212 70%)` : undefined }}
      >
        <div className="text-center text-spotify-lightgray">
          <Music className="w-16 h-16 mx-auto mb-4 opacity-50" />
          <p className="text-lg">No track playing</p>
          <p className="text-sm mt-1">Start a session and play something together!</p>
          {partnerConnected && (
            <div className="mt-6">
              <PartnerBadge name={partnerName} avatar={partnerAvatar} status={partnerStatus} device={partnerDevice} />
            </div>
          )}
        </div>
      </motion.div>
    );
  }
  
  const progressPercent = durationMs > 0 ? (progressMs / durationMs) * 100 : 0;
  const hoverPercent = hoverProgress !== null && durationMs > 0 ? (hoverProgress / durationMs) * 100 : 0;
  
  return (
    <motion.div
      className="w-full h-full flex flex-col bg-spotify-dark relative overflow-hidden"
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
        className="flex-1 flex flex-col items-center justify-center p-8 relative z-10"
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
            {/* Album Art */}
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 md:w-80 md:h-80 rounded-xl overflow-hidden shadow-2xl">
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
      
      {/* Partner Status Indicator: in the page flow, so it never covers the controls */}
      {partnerConnected && (
        <PartnerBadge name={partnerName} avatar={partnerAvatar} status={partnerStatus} device={partnerDevice} />
      )}
      
      {/* Progress Bar */}
      <div className="px-8 pb-4 relative z-10">
        <div
          ref={progressRef}
          className="relative h-1.5 rounded-full bg-spotify-gray cursor-pointer"
          onClick={handleProgressClick}
          onMouseMove={handleProgressHover}
          onMouseLeave={handleProgressLeave}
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
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-lg transform -translate-x-1/2 opacity-0 group-hover:opacity-100"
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
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-black/80 rounded text-xs text-white whitespace-nowrap"
              style={{ left: `${hoverPercent}%` }}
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
      <div className="px-8 pb-8 relative z-10">
        <div className="flex flex-col items-center gap-4">
          {/* Main Controls */}
          <div className="flex items-center gap-6">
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
            {/* Left side - Devices, Like, Queue */}
            <div className="flex items-center gap-2">
              {/* Device Menu */}
              <div className="relative">
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  whileHover={{ scale: 1.1 }}
                  className="p-2 rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10 transition-colors"
                  onClick={() => setIsDeviceMenuOpen(!isDeviceMenuOpen)}
                  aria-label="Select device"
                >
                  {getDeviceIcon(deviceName || '')}
                </motion.button>
                
                {isDeviceMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="absolute bottom-full right-0 mb-2 w-48 bg-spotify-gray rounded-xl shadow-2xl py-2 border border-white/10 z-50"
                  >
                    <div className="px-3 py-2 text-xs text-spotify-lightgray/70 border-b border-white/10">
                      Select a device
                    </div>
                    <button
                      className="w-full px-3 py-2 text-left text-sm text-white hover:bg-white/10 flex items-center gap-3"
                      onClick={() => {
                        initializePlayer();
                        setIsDeviceMenuOpen(false);
                      }}
                    >
                      <Monitor className="w-5 h-5" />
                      <span>Web Player (This Browser)</span>
                    </button>
                    <button
                      className="w-full px-3 py-2 text-left text-sm text-spotify-lightgray hover:text-white hover:bg-white/10 flex items-center gap-3"
                      onClick={() => {
                        window.open('https://open.spotify.com', '_blank', 'noopener,noreferrer');
                        setIsDeviceMenuOpen(false);
                      }}
                    >
                      <Smartphone className="w-5 h-5" />
                      <span>Open in Spotify App</span>
                    </button>
                  </motion.div>
                )}
              </div>
              
              {/* Like Button */}
              <motion.button
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.1 }}
                className="p-2 rounded-full text-spotify-lightgray/70 hover:text-spotify-green hover:bg-white/10 transition-colors"
                aria-label="Add to liked songs"
                onClick={async () => {
                  try {
                    await likeTrack();
                  } catch (error) {
                    console.error('Like track error:', error);
                    usePlayerStore.getState().addToast({
                      message: 'Failed to add track to liked songs',
                      type: 'error',
                    });
                  }
                }}
              >
                <Heart className="w-5 h-5" />
              </motion.button>
              
              {/* Queue Button */}
              <motion.button
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.1 }}
                className="p-2 rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10 transition-colors"
                onClick={() => setIsQueueOpen(!isQueueOpen)}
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
      
      
      {/* Queue Panel */}
      {isQueueOpen && (
        <motion.div
          initial={{ opacity: 0, x: 300 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 300 }}
          className="fixed inset-y-0 right-0 w-full max-w-md bg-spotify-dark border-l border-white/10 z-50 flex flex-col"
        >
          <div className="flex items-center justify-between p-4 border-b border-white/10">
            <h3 className="text-lg font-semibold">Queue ({queue.length})</h3>
            <motion.button
              whileTap={{ scale: 0.9 }}
              className="p-2 rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
              onClick={() => setIsQueueOpen(false)}
            >
              <MoreHorizontal className="w-5 h-5" />
            </motion.button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4">
            {queue.length === 0 ? (
              <div className="text-center text-spotify-lightgray/50 py-12">
                <ListMusic className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Queue is empty</p>
                <p className="text-sm mt-1">Add tracks to play next</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {queue.map((track, index) => (
                  <motion.li
                    key={`${track.id}-${index}`}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.03 }}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/5 transition-colors group"
                  >
                    <span className="text-spotify-lightgray/50 w-6 text-right text-sm">{index + 1}</span>
                    <img
                      src={track.album.images[1]?.url || track.album.images[0]?.url}
                      alt=""
                      className="w-10 h-10 rounded object-cover"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-white truncate text-sm font-medium">{track.name}</p>
                      <p className="text-spotify-lightgray/60 truncate text-xs">
                        {track.artists.map(a => a.name).join(', ')}
                      </p>
                    </div>
                    {track.addedBy !== userId && (
                      <span className="text-xs text-spotify-green px-2 py-0.5 rounded bg-spotify-green/10">
                        Added by partner
                      </span>
                    )}
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      className="p-1 rounded text-spotify-lightgray/50 hover:text-red-500 hover:bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => removeQueuedTrack(track.id)}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </motion.button>
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
          
          {queue.length > 0 && (
            <div className="p-4 border-t border-white/10">
              <motion.button
                whileTap={{ scale: 0.98 }}
                className="w-full py-2 px-4 bg-spotify-gray rounded-lg text-white text-sm font-medium hover:bg-white/10 transition-colors"
                onClick={() => { clearQueuedTracks(); setIsQueueOpen(false); }}
              >
                Clear Queue
              </motion.button>
            </div>
          )}
        </motion.div>
      )}
      
    </motion.div>
  );
}