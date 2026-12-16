'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Plus, Play, Check, Music, Clock, ListMusic } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { getSpotifyPlaybackErrorMessage, searchTracks } from '@/lib/spotify';
import { PlaylistBrowser } from '@/components/PlaylistBrowser';
import type { SpotifyPlaylist, SpotifyTrack } from '@/types';

interface SearchPanelProps {
  onClose?: () => void;
  embedded?: boolean;
  active?: boolean;
  focusOnActive?: boolean;
}

export function SearchPanel({
  onClose,
  embedded = false,
  active = true,
  focusOnActive = !embedded,
}: SearchPanelProps) {
  const { accessToken } = useAuthStore();
  const {
    isSearching,
    searchResults,
    setSearching,
    setSearchResults,
    addToast,
    queueTrack,
    playTrack,
    playPlaylist,
  } = usePlayerStore();
  
  const [activeTab, setActiveTab] = useState<'search' | 'playlists'>('search');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addedTrackId, setAddedTrackId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const addedFeedbackTimeoutRef = useRef<number | null>(null);
  const playTrackHandlerRef = useRef<(track: SpotifyTrack) => Promise<void>>(async () => {});

  useEffect(() => () => {
    if (addedFeedbackTimeoutRef.current !== null) {
      window.clearTimeout(addedFeedbackTimeoutRef.current);
    }
  }, []);
  
  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  
  // Perform search
  useEffect(() => {
    if (!active || activeTab !== 'search') {
      setSearching(false);
      return;
    }

    if (!debouncedQuery.trim()) {
      setSearchResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    if (!accessToken) {
      setSearchResults([]);
      setSearching(false);
      setSearchError('Connect to Spotify before searching.');
      return;
    }
    
    setSearchError(null);
    const performSearch = async () => {
      setSearching(true);
      try {
        const results = await searchTracks(accessToken, debouncedQuery);
        if (!cancelled) setSearchResults(results);
      } catch (error) {
        console.error('Search error:', error);
        if (!cancelled) {
          setSearchResults([]);
          setSearchError(error instanceof Error ? error.message : 'Spotify search failed. Please try again.');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    };
    
    let cancelled = false;
    performSearch();
    return () => {
      cancelled = true;
    };
  }, [active, activeTab, debouncedQuery, accessToken, setSearching, setSearchResults]);
  
  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!inputRef.current?.contains(document.activeElement)) return;
      
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setSelectedIndex(prev => Math.min(prev + 1, searchResults.length - 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setSelectedIndex(prev => Math.max(prev - 1, -1));
          break;
        case 'Enter':
          e.preventDefault();
          if (selectedIndex >= 0 && searchResults[selectedIndex]) {
            playTrackHandlerRef.current(searchResults[selectedIndex]);
          }
          break;
        case 'Escape':
          setQuery('');
          setSelectedIndex(-1);
          inputRef.current?.blur();
          onClose?.();
          break;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchResults, selectedIndex, onClose]);
  
  // Focus input on mount
  useEffect(() => {
    if (active && focusOnActive) inputRef.current?.focus();
  }, [active, focusOnActive]);
  
  const handleAddTrack = async (track: SpotifyTrack, closeAfterAdd = !embedded) => {
    try {
      await queueTrack({ ...track, addedBy: 'local', addedAt: Date.now() });
      setAddedTrackId(track.id);
      if (addedFeedbackTimeoutRef.current !== null) {
        window.clearTimeout(addedFeedbackTimeoutRef.current);
      }
      addedFeedbackTimeoutRef.current = window.setTimeout(() => setAddedTrackId(null), 1600);
      
      addToast({
        message: `Added "${track.name}" to queue`,
        type: 'success',
      });
      
      if (closeAfterAdd) {
        setQuery('');
        setSelectedIndex(-1);
        onClose?.();
      }
    } catch (error) {
      console.error('Add track error:', error);
      addToast({
        message: error instanceof Error ? error.message : 'Failed to add track to queue',
        type: 'error',
      });
    }
  };

  const handlePlayNow = useCallback(async (track: SpotifyTrack) => {
    try {
      const started = await playTrack(track.uri);
      if (!started) {
        addToast({
          message: 'Spotify player is not ready. Wait for it to connect and try again.',
          type: 'error',
        });
        return;
      }

      addToast({ message: `Playing "${track.name}"`, type: 'success' });
      setQuery('');
      setSelectedIndex(-1);
      onClose?.();
    } catch (error) {
      console.error('Play track error:', error);
      addToast({
        message: getSpotifyPlaybackErrorMessage(error),
        type: 'error',
      });
    }
  }, [addToast, playTrack, onClose]);

  playTrackHandlerRef.current = handlePlayNow;

  const handlePlayPlaylist = useCallback(async (playlist: SpotifyPlaylist, firstTrack: SpotifyTrack) => {
    try {
      const started = await playPlaylist(playlist.uri, firstTrack.uri);
      if (!started) {
        addToast({
          message: 'Spotify player is not ready. Wait for it to connect and try again.',
          type: 'error',
        });
        return;
      }

      addToast({ message: `Playing "${playlist.name}" for the room`, type: 'success' });
      setQuery('');
      setSelectedIndex(-1);
      onClose?.();
    } catch (error) {
      console.error('Play playlist error:', error);
      addToast({
        message: getSpotifyPlaybackErrorMessage(error),
        type: 'error',
      });
    }
  }, [addToast, onClose, playPlaylist]);
  
  const formatDuration = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };
  
  return (
    <motion.div
      className={embedded ? 'w-full min-w-0' : 'fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={embedded ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className={`bg-spotify-gray rounded-2xl w-full ${embedded ? 'h-[calc(100dvh-13rem)] min-h-[18rem] lg:h-[min(20rem,calc(100dvh-25rem))]' : 'max-w-2xl max-h-[calc(100dvh-2rem)] sm:max-h-[80vh]'} flex flex-col border border-white/10 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 p-4 border-b border-white/10">
          {!embedded && onClose && (
            <motion.button
              whileTap={{ scale: 0.9 }}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
              onClick={onClose}
              aria-label="Close search"
            >
              <X className="w-5 h-5" />
            </motion.button>
          )}
          
          {activeTab === 'search' ? (
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-spotify-lightgray/50" />
              <input
                ref={inputRef}
                id={embedded ? 'spotify-search-input' : undefined}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(-1);
                }}
                placeholder="Search for tracks, artists, albums..."
                className="w-full px-12 py-3 pl-12 bg-spotify-dark border border-white/10 rounded-xl text-white text-lg placeholder-spotify-lightgray/40 focus:outline-none focus:border-spotify-green focus:ring-2 focus:ring-spotify-green/20"
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-full text-spotify-lightgray/50 hover:text-white hover:bg-white/10"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuery('');
                    setSelectedIndex(-1);
                  }}
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              )}
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-white">Your Spotify playlists</p>
              <p className="text-xs text-spotify-lightgray/60">Only visible to you</p>
            </div>
          )}
        </div>
        
        <div className="flex gap-2 p-3 border-b border-white/10">
          <button
            type="button"
            className={`flex-1 min-h-11 flex items-center justify-center gap-2 rounded-xl text-sm font-medium ${
              activeTab === 'search' ? 'bg-white/10 text-white' : 'text-spotify-lightgray hover:bg-white/5'
            }`}
            onClick={() => setActiveTab('search')}
            aria-pressed={activeTab === 'search'}
          >
            <Search className="w-4 h-4" />
            Search
          </button>
          <button
            type="button"
            className={`flex-1 min-h-11 flex items-center justify-center gap-2 rounded-xl text-sm font-medium ${
              activeTab === 'playlists' ? 'bg-white/10 text-white' : 'text-spotify-lightgray hover:bg-white/5'
            }`}
            onClick={() => setActiveTab('playlists')}
            aria-pressed={activeTab === 'playlists'}
          >
            <ListMusic className="w-4 h-4" />
            Your Playlists
          </button>
        </div>

        {/* Results */}
        <div
          ref={resultsRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-4"
        >
          {activeTab === 'search' ? (
            <>
          {isSearching && (
          <div className="space-y-2 py-2" role="status" aria-label="Searching Spotify">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex items-center gap-3 p-2 sm:p-3 rounded-xl animate-pulse">
                <div className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 rounded bg-white/10" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-2/3 rounded bg-white/10" />
                  <div className="h-2.5 w-1/2 rounded bg-white/5" />
                </div>
                <div className="w-10 h-10 rounded-full bg-white/5" />
                <div className="w-10 h-10 rounded-full bg-white/5" />
              </div>
            ))}
            <span className="sr-only">Searching Spotify…</span>
          </div>
          )}
          
          {!isSearching && !query && (
            <motion.div
              className="text-center py-12"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <Music className="w-16 h-16 mx-auto mb-4 text-spotify-lightgray/20" />
              <p className="text-spotify-lightgray/60">Start typing to search for music</p>
            </motion.div>
          )}
          
          {!isSearching && searchError && (
            <motion.div
              className="text-center py-12"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <Search className="w-16 h-16 mx-auto mb-4 text-red-400/50" />
              <p className="text-red-300">{searchError}</p>
            </motion.div>
          )}

          {!isSearching && query && !searchError && searchResults.length === 0 && (
            <motion.div
              className="text-center py-12"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <Search className="w-16 h-16 mx-auto mb-4 text-spotify-lightgray/20" />
              <p className="text-spotify-lightgray/60">No results found for "{query}"</p>
            </motion.div>
          )}
          
          <AnimatePresence>
            {!isSearching && searchResults.map((track, index) => (
              <motion.div
                key={track.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ delay: index * 0.02 }}
                className={`grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2 p-2 sm:flex sm:gap-3 sm:p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer ${
                  index === selectedIndex ? 'bg-white/10 outline outline-1 outline-spotify-green' : ''
                }`}
                onClick={() => handlePlayNow(track)}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                <img
                  src={track.album.images[1]?.url || track.album.images[0]?.url}
                  alt=""
                  className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 rounded object-cover"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-white font-medium truncate">{track.name}</p>
                  <p className="text-spotify-lightgray/60 text-xs sm:text-sm truncate">
                    {track.artists.map(a => a.name).join(', ')} · {track.album.name}
                  </p>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-spotify-lightgray/60 text-sm">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {formatDuration(track.duration_ms)}
                  </span>
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    whileHover={{ scale: 1.03 }}
                    className={`min-h-11 flex min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 sm:rounded-full sm:px-3 transition-colors ${
                      addedTrackId === track.id
                        ? 'border-spotify-green/30 bg-spotify-green/10 text-spotify-green'
                        : 'border-white/10 bg-white/5 text-spotify-lightgray/80 hover:text-spotify-green hover:bg-white/10'
                    }`}
                    aria-label={`Add ${track.name} to queue`}
                    title={addedTrackId === track.id ? 'Added to queue' : 'Add to queue'}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddTrack(track);
                    }}
                  >
                    {addedTrackId === track.id ? <Check className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
                    <span className="truncate text-xs font-medium">
                      {addedTrackId === track.id ? 'Added ✓' : 'Add to queue'}
                    </span>
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    whileHover={{ scale: 1.03 }}
                    className="min-h-11 flex min-w-0 items-center justify-center gap-1.5 rounded-lg border border-spotify-green/30 bg-spotify-green/10 px-2 text-spotify-green transition-colors hover:bg-spotify-green/20 sm:rounded-full sm:px-3"
                    aria-label={`Play ${track.name} now`}
                    title="Play now"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayNow(track);
                    }}
                  >
                    <Play className="h-4 w-4 shrink-0 fill-current" />
                    <span className="truncate text-xs font-medium">Play now</span>
                  </motion.button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
            </>
          ) : (
            <PlaylistBrowser
              accessToken={accessToken}
              active={active && activeTab === 'playlists'}
              onPlayTrack={handlePlayNow}
              onAddTrack={(track) => handleAddTrack(track, false)}
              onPlayPlaylist={handlePlayPlaylist}
            />
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}