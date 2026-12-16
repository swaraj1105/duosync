'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Plus, Play, Loader2, Music, Clock } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { searchTracks } from '@/lib/spotify';
import type { SpotifyTrack } from '@/types';

interface SearchPanelProps {
  onClose: () => void;
}

export function SearchPanel({ onClose }: SearchPanelProps) {
  const { accessToken, isPremium } = useAuthStore();
  const { isSearching, searchResults, setSearching, setSearchResults, addToast, queueTrack, playTrack } = usePlayerStore();
  
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const playTrackHandlerRef = useRef<(track: SpotifyTrack) => Promise<void>>(async () => {});
  
  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  
  // Perform search
  useEffect(() => {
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
  }, [debouncedQuery, accessToken, setSearching, setSearchResults]);
  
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
          onClose();
          break;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchResults, selectedIndex, onClose]);
  
  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  
  const handleAddTrack = async (track: SpotifyTrack) => {
    if (!isPremium) {
      addToast({
        message: 'Spotify Premium required to queue tracks',
        type: 'warning',
      });
      return;
    }
    
    try {
      await queueTrack({ ...track, addedBy: 'local', addedAt: Date.now() });
      
      addToast({
        message: `Added "${track.name}" to queue`,
        type: 'success',
      });
      
      setQuery('');
      setSelectedIndex(-1);
      onClose();
    } catch (error) {
      console.error('Add track error:', error);
      addToast({
        message: 'Failed to add track to queue',
        type: 'error',
      });
    }
  };

  const handlePlayNow = useCallback(async (track: SpotifyTrack) => {
    if (!isPremium) {
      addToast({
        message: 'Spotify Premium is required to play tracks',
        type: 'warning',
      });
      return;
    }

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
      onClose();
    } catch (error) {
      console.error('Play track error:', error);
      addToast({ message: 'Failed to play this track', type: 'error' });
    }
  }, [isPremium, addToast, playTrack, onClose]);

  playTrackHandlerRef.current = handlePlayNow;
  
  const formatDuration = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };
  
  return (
    <motion.div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-spotify-gray rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 p-4 border-b border-white/10">
          <motion.button
            whileTap={{ scale: 0.9 }}
            className="p-2 rounded-full text-spotify-lightgray/70 hover:text-white hover:bg-white/10"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </motion.button>
          
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-spotify-lightgray/50" />
            <input
              ref={inputRef}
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
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-spotify-lightgray/50 hover:text-white hover:bg-white/10"
                onClick={(e) => {
                  e.stopPropagation();
                  setQuery('');
                  setSelectedIndex(-1);
                }}
              >
                <X className="w-4 h-4" />
              </motion.button>
            )}
          </div>
        </div>
        
        {/* Results */}
        <div
          ref={resultsRef}
          className="flex-1 overflow-y-auto p-4"
        >
          {isSearching && (
            <motion.div
              className="flex items-center justify-center py-12"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <Loader2 className="w-8 h-8 animate-spin text-spotify-green" />
              <span className="ml-3 text-spotify-lightgray">Searching...</span>
            </motion.div>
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
            {searchResults.map((track, index) => (
              <motion.div
                key={track.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ delay: index * 0.02 }}
                className={`flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer ${
                  index === selectedIndex ? 'bg-white/10 outline outline-1 outline-spotify-green' : ''
                }`}
                onClick={() => handlePlayNow(track)}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                <img
                  src={track.album.images[1]?.url || track.album.images[0]?.url}
                  alt=""
                  className="w-12 h-12 rounded object-cover"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-white font-medium truncate">{track.name}</p>
                  <p className="text-spotify-lightgray/60 text-sm truncate">
                    {track.artists.map(a => a.name).join(', ')} · {track.album.name}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-spotify-lightgray/60 text-sm">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {formatDuration(track.duration_ms)}
                  </span>
                  {!isPremium && (
                    <span className="px-2 py-0.5 text-xs bg-yellow-500/20 text-yellow-400 rounded">
                      Premium
                    </span>
                  )}
                </div>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  whileHover={{ scale: 1.1 }}
                  className="p-2 rounded-full text-spotify-lightgray/50 hover:text-spotify-green hover:bg-white/10 transition-colors"
                  aria-label={`Add ${track.name} to queue`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAddTrack(track);
                  }}
                >
                  <Plus className="w-5 h-5" />
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  whileHover={{ scale: 1.1 }}
                  className="p-2 rounded-full text-spotify-green hover:bg-white/10 transition-colors"
                  aria-label={`Play ${track.name} now`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePlayNow(track);
                  }}
                >
                  <Play className="w-5 h-5 fill-current" />
                </motion.button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
}