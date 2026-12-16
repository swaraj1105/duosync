'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, ChevronRight, Loader2, Music, Play, Plus } from 'lucide-react';
import { getCurrentUserPlaylists, getPlaylistTracks } from '@/lib/spotify';
import { usePlayerStore } from '@/stores/playerStore';
import type { SpotifyPlaylist, SpotifyTrack } from '@/types';

interface PlaylistBrowserProps {
  accessToken: string | null;
  active: boolean;
  onPlayTrack: (track: SpotifyTrack) => Promise<void>;
  onAddTrack: (track: SpotifyTrack) => Promise<void>;
  onPlayPlaylist: (playlist: SpotifyPlaylist, firstTrack: SpotifyTrack) => Promise<void>;
}

function getPlaylistErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Could not load Spotify playlists.';
  if (message.includes('(403)')) {
    return `${message}. Log out and reconnect Spotify to grant playlist access.`;
  }
  return message;
}

export function PlaylistBrowser({
  accessToken,
  active,
  onPlayTrack,
  onAddTrack,
  onPlayPlaylist,
}: PlaylistBrowserProps) {
  const queue = usePlayerStore((state) => state.queue);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [nextPlaylistOffset, setNextPlaylistOffset] = useState<number | null>(null);
  const [playlistsLoaded, setPlaylistsLoaded] = useState(false);
  const [playlistLoadAttempt, setPlaylistLoadAttempt] = useState(0);
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState(false);
  const [isLoadingMorePlaylists, setIsLoadingMorePlaylists] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<SpotifyPlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<SpotifyTrack[]>([]);
  const [nextTrackOffset, setNextTrackOffset] = useState<number | null>(null);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);
  const [isLoadingMoreTracks, setIsLoadingMoreTracks] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trackRequestIdRef = useRef(0);

  useEffect(() => {
    if (!active || playlistsLoaded) return;
    if (!accessToken) {
      setError('Connect to Spotify to view your playlists.');
      return;
    }

    let cancelled = false;
    setIsLoadingPlaylists(true);
    setError(null);
    getCurrentUserPlaylists(accessToken)
      .then((page) => {
        if (cancelled) return;
        setPlaylists(page.items);
        setNextPlaylistOffset(page.nextOffset);
        setPlaylistsLoaded(true);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(getPlaylistErrorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPlaylists(false);
      });

    return () => {
      cancelled = true;
    };
  }, [active, accessToken, playlistsLoaded, playlistLoadAttempt]);

  const loadMorePlaylists = async () => {
    if (!accessToken || nextPlaylistOffset === null || isLoadingMorePlaylists) return;

    setIsLoadingMorePlaylists(true);
    setError(null);
    try {
      const page = await getCurrentUserPlaylists(accessToken, nextPlaylistOffset);
      setPlaylists((current) => [...current, ...page.items]);
      setNextPlaylistOffset(page.nextOffset);
    } catch (loadError) {
      setError(getPlaylistErrorMessage(loadError));
    } finally {
      setIsLoadingMorePlaylists(false);
    }
  };

  const selectPlaylist = async (playlist: SpotifyPlaylist) => {
    if (!accessToken) return;

    const requestId = ++trackRequestIdRef.current;
    setSelectedPlaylist(playlist);
    setPlaylistTracks([]);
    setNextTrackOffset(null);
    setIsLoadingTracks(true);
    setError(null);
    try {
      const page = await getPlaylistTracks(accessToken, playlist.id);
      if (requestId !== trackRequestIdRef.current) return;
      setPlaylistTracks(page.items);
      setNextTrackOffset(page.nextOffset);
    } catch (loadError) {
      if (requestId === trackRequestIdRef.current) {
        setError(getPlaylistErrorMessage(loadError));
      }
    } finally {
      if (requestId === trackRequestIdRef.current) setIsLoadingTracks(false);
    }
  };

  const loadMoreTracks = async () => {
    if (!accessToken || !selectedPlaylist || nextTrackOffset === null || isLoadingMoreTracks) return;

    const requestId = trackRequestIdRef.current;
    setIsLoadingMoreTracks(true);
    setError(null);
    try {
      const page = await getPlaylistTracks(accessToken, selectedPlaylist.id, nextTrackOffset);
      if (requestId !== trackRequestIdRef.current) return;
      setPlaylistTracks((current) => [...current, ...page.items]);
      setNextTrackOffset(page.nextOffset);
    } catch (loadError) {
      if (requestId === trackRequestIdRef.current) {
        setError(getPlaylistErrorMessage(loadError));
      }
    } finally {
      if (requestId === trackRequestIdRef.current) setIsLoadingMoreTracks(false);
    }
  };

  const goBackToPlaylists = () => {
    trackRequestIdRef.current += 1;
    setSelectedPlaylist(null);
    setPlaylistTracks([]);
    setNextTrackOffset(null);
    setIsLoadingTracks(false);
    setIsLoadingMoreTracks(false);
    setError(null);
  };

  const firstPlayableTrack = playlistTracks.find((track) => track.is_playable !== false);

  return (
    <div className="space-y-2" aria-live="polite">
      {selectedPlaylist ? (
        <>
          <div className="flex items-center gap-2 p-2 border-b border-white/10">
            <button
              type="button"
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-spotify-lightgray hover:text-white hover:bg-white/10"
              onClick={goBackToPlaylists}
              aria-label="Back to your playlists"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-white truncate">{selectedPlaylist.name}</p>
              <p className="text-xs text-spotify-lightgray/70">
                {selectedPlaylist.trackCount} tracks
              </p>
            </div>
            <button
              type="button"
              className="min-h-11 shrink-0 flex items-center gap-2 px-3 rounded-full bg-spotify-green text-black font-medium disabled:opacity-50"
              onClick={() => firstPlayableTrack && onPlayPlaylist(selectedPlaylist, firstPlayableTrack)}
              disabled={!firstPlayableTrack || isLoadingTracks}
              aria-label={`Play playlist ${selectedPlaylist.name} for the room`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play</span>
            </button>
          </div>

          {error && (
            <div role="alert" className="px-3 py-2 text-sm text-red-300">
              <p>{error}</p>
              {!isLoadingTracks && (
                <button
                  type="button"
                  className="mt-2 min-h-11 text-white underline underline-offset-2"
                  onClick={() => void selectPlaylist(selectedPlaylist)}
                >
                  Try again
                </button>
              )}
            </div>
          )}

          {isLoadingTracks && (
            <div className="flex items-center justify-center gap-3 py-10 text-spotify-lightgray">
              <Loader2 className="w-6 h-6 animate-spin text-spotify-green" />
              Loading tracks...
            </div>
          )}

          {!isLoadingTracks && playlistTracks.length === 0 && !error && (
            <p className="py-10 text-center text-sm text-spotify-lightgray/70">
              This playlist has no playable tracks.
            </p>
          )}

          {playlistTracks.map((track, index) => {
            const isQueued = queue.some((queuedTrack) => queuedTrack.id === track.id);

            return (
            <div
              key={`${selectedPlaylist.id}-${track.id}-${index}`}
              className="grid w-full min-w-0 max-w-full grid-cols-[2.5rem_minmax(0,1fr)_5.5rem] items-center gap-2 p-2 rounded-xl hover:bg-white/5 sm:grid-cols-[2.5rem_minmax(0,1fr)_5.5rem] sm:gap-2 sm:p-2"
            >
              <img
                src={track.album.images[0]?.url || '/placeholder-album.png'}
                alt=""
                className="w-10 h-10 shrink-0 rounded object-cover"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{track.name}</p>
                <p className="text-xs text-spotify-lightgray/60 truncate">
                  {track.artists.map((artist) => artist.name).join(', ')}
                </p>
              </div>
              <div className="flex w-[5.5rem] shrink-0 items-center justify-end gap-0">
                <button
                  type="button"
                  className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-full ${
                    isQueued
                      ? 'bg-spotify-green/10 text-spotify-green'
                      : 'text-spotify-lightgray hover:text-spotify-green hover:bg-white/10'
                  }`}
                  onClick={() => onAddTrack(track)}
                  aria-label={isQueued ? `${track.name} is in the queue` : `Add ${track.name} to queue`}
                  title={isQueued ? 'Already in queue' : 'Add to queue'}
                  disabled={isQueued}
                >
                  {isQueued ? <Check className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-spotify-green hover:bg-white/10"
                  onClick={() => onPlayTrack(track)}
                  aria-label={`Play ${track.name} for the room`}
                >
                  <Play className="w-5 h-5 fill-current" />
                </button>
              </div>
            </div>
            );
          })}

          {nextTrackOffset !== null && (
            <button
              type="button"
              className="w-full min-h-11 flex items-center justify-center gap-2 rounded-xl text-sm text-spotify-lightgray hover:bg-white/10"
              onClick={loadMoreTracks}
              disabled={isLoadingMoreTracks}
            >
              {isLoadingMoreTracks ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Load more tracks
            </button>
          )}
        </>
      ) : (
        <>
          {error && (
            <div role="alert" className="px-3 py-2 text-sm text-red-300">
              <p>{error}</p>
              {!playlistsLoaded && accessToken && (
                <button
                  type="button"
                  className="mt-2 min-h-11 text-white underline underline-offset-2"
                  onClick={() => {
                    setError(null);
                    setPlaylistLoadAttempt((attempt) => attempt + 1);
                  }}
                >
                  Try again
                </button>
              )}
            </div>
          )}

          {isLoadingPlaylists && (
            <div className="flex items-center justify-center gap-3 py-10 text-spotify-lightgray">
              <Loader2 className="w-6 h-6 animate-spin text-spotify-green" />
              Loading your Spotify playlists...
            </div>
          )}

          {!isLoadingPlaylists && playlists.length === 0 && !error && (
            <div className="py-10 text-center text-spotify-lightgray/70">
              <Music className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>No playlists found in this Spotify account.</p>
            </div>
          )}

          {playlists.map((playlist) => (
            <motion.button
              key={playlist.id}
              type="button"
              whileTap={{ scale: 0.99 }}
              className="w-full min-h-14 flex items-center gap-3 p-2 rounded-xl text-left hover:bg-white/5"
              onClick={() => void selectPlaylist(playlist)}
            >
              {playlist.images[0]?.url ? (
                <img
                  src={playlist.images[0].url}
                  alt=""
                  className="w-11 h-11 shrink-0 rounded object-cover"
                />
              ) : (
                <div className="w-11 h-11 shrink-0 flex items-center justify-center rounded bg-white/10">
                  <Music className="w-5 h-5 text-spotify-lightgray/60" />
                </div>
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-white truncate">{playlist.name}</span>
                <span className="block text-xs text-spotify-lightgray/60 truncate">
                  {playlist.ownerName} · {playlist.trackCount} tracks
                </span>
              </span>
              <ChevronRight className="w-5 h-5 shrink-0 text-spotify-lightgray/60" />
            </motion.button>
          ))}

          {nextPlaylistOffset !== null && (
            <button
              type="button"
              className="w-full min-h-11 flex items-center justify-center gap-2 rounded-xl text-sm text-spotify-lightgray hover:bg-white/10"
              onClick={loadMorePlaylists}
              disabled={isLoadingMorePlaylists}
            >
              {isLoadingMorePlaylists ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Load more playlists
            </button>
          )}
        </>
      )}
    </div>
  );
}
