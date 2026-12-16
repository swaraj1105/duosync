'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useRoomStore } from '@/stores/roomStore';
import { useRoomSync } from '@/hooks/useRoomSync';
import { createRoomChannel, getRoomRealtimeToken, supabase } from '@/lib/supabase';
import {
  transferPlayback,
  startPlayback,
  startPlaylistPlayback,
  pausePlayback,
  seekPlayback,
  nextTrack,
  previousTrack,
  setVolume,
  setShuffle,
  setRepeat,
  addToQueue,
  getPlaybackState,
  saveTrack,
  refreshBrowserAccessToken,
  getSpotifyPlaybackErrorMessage,
} from '@/lib/spotify';
import type { SyncEvent, SpotifyTrack, RoomMember, RoomReactionEmoji } from '@/types';

declare global {
  interface Window {
    Spotify: any;
    onSpotifyWebPlaybackSDKReady: () => void;
  }
}

const SPOTIFY_SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
const SYNC_THRESHOLD_MS = 1200;
const SEEK_DEBOUNCE_MS = 300;
let spotifySdkPromise: Promise<void> | null = null;
const ROOM_REACTION_EMOJIS: readonly RoomReactionEmoji[] = ['❤️', '🔥', '😭', '✨'];

function isRoomReactionEmoji(value: unknown): value is RoomReactionEmoji {
  return typeof value === 'string' && ROOM_REACTION_EMOJIS.some((emoji) => emoji === value);
}

export function useSpotifyPlayer() {
  const { user, accessToken, isTokenExpired, refreshToken } = useAuthStore();
  const {
    currentTrack,
    isPlaying,
    progressMs,
    durationMs,
    volume,
    shuffle,
    repeat,
    deviceId,
    setDevice,
    setPlaybackState,
    setCurrentTrack,
    setProgress,
    setDuration,
    setVolume: setVolumeStore,
    setShuffle: setShuffleStore,
    setRepeat: setRepeatStore,
    queue,
    addToQueue: addToQueueStore,
    removeFromQueue: removeFromQueueStore,
    reorderQueue,
    setQueue,
    clearQueue: clearQueueStore,
    incrementQueueVersion,
    setSynced,
    setPartnerInfo,
    addRoomReaction,
    setAmbientColor,
    setQueueTrackHandler,
    setPlayTrackHandler,
    setPlayPlaylistHandler,
  } = usePlayerStore();
  
  const { currentRoom, userId, isHost } = useRoomStore();
  const { updateRoomState } = useRoomSync();
  
  const playerRef = useRef<any>(null);
  const initializingRef = useRef(false);
  const [audioActivationRequired, setAudioActivationRequired] = useState(false);
  const lastPlaybackErrorRef = useRef<{ message: string; at: number } | null>(null);
  // Newest values for code that lives as long as the Spotify player does. If the player
  // were rebuilt whenever these change (volume slider, hourly token refresh), the old
  // player would stay connected and show up as another "DuoSync Web Player" device.
  const accessTokenRef = useRef(accessToken);
  const volumeRef = useRef(volume);
  const broadcastEventRef = useRef<typeof broadcastEvent | null>(null);
  const updateRoomStateRef = useRef(updateRoomState);
  const deviceIdRef = useRef<string | null>(null);
  const channelRef = useRef<any>(null);
  const animationFrameRef = useRef<number | null>(null);
  const lastProgressUpdateRef = useRef<number>(0);
  const seekDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const volumeDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const eventIdCounterRef = useRef(0);
  const seenEventIdsRef = useRef(new Set<string>());
  const controlLockUntilRef = useRef(0);
  const lastTrackBroadcastRef = useRef<string | null>(null);
  const playlistControllerIdRef = useRef<string | null>(null);
  const sdkAuthErrorNotifiedRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const reportPlaybackError = useCallback((error: unknown) => {
    const message = getSpotifyPlaybackErrorMessage(error);
    const previousError = lastPlaybackErrorRef.current;
    const now = Date.now();
    if (previousError?.message === message && now - previousError.at < 4000) return;

    lastPlaybackErrorRef.current = { message, at: now };
    if (message.includes('browser needs a tap')) setAudioActivationRequired(true);
    usePlayerStore.getState().addToast({ message, type: 'error' });
  }, []);
  
  // Generate unique event ID
  const generateEventId = useCallback(() => {
    return `${userId}-${Date.now()}-${eventIdCounterRef.current++}`;
  }, [userId]);
  
  // Broadcast event to room
  const broadcastEvent = useCallback(async (type: SyncEvent['type'], payload: any) => {
    if (!channelRef.current || !currentRoom) return;
    
    const event: SyncEvent = {
      eventId: generateEventId(),
      senderId: userId!,
      type,
      payload,
      timestamp: Date.now(),
      updatedAt: Date.now(),
    };
    seenEventIdsRef.current.add(event.eventId);
    
    await channelRef.current.send({
      type: 'broadcast',
      event: 'sync',
      payload: event,
    });
  }, [currentRoom, userId, generateEventId]);
  
  useEffect(() => {
    accessTokenRef.current = accessToken;
    volumeRef.current = volume;
    broadcastEventRef.current = broadcastEvent;
  }, [accessToken, volume, broadcastEvent]);

  useEffect(() => {
    updateRoomStateRef.current = updateRoomState;
  }, [updateRoomState]);
  
  // Handle incoming sync events
  const handleSyncEvent = useCallback(async (event: SyncEvent) => {
    // Ignore own events (echo prevention)
    if (event.senderId === userId) return;
    if (seenEventIdsRef.current.has(event.eventId)) return;
    seenEventIdsRef.current.add(event.eventId);
    if (seenEventIdsRef.current.size > 500) {
      seenEventIdsRef.current.clear();
      seenEventIdsRef.current.add(event.eventId);
    }
    
    // Do not target Spotify's default device before this browser's SDK device is active.
    // Guests request the latest state again after their device is ready.
    if (event.type !== 'request_sync' && event.type !== 'reaction' && !deviceIdRef.current) return;

    const latency = Date.now() - event.updatedAt;
    const shouldHardSeek = latency > SYNC_THRESHOLD_MS;
    const adjustedPosition = (positionMs: number | undefined) =>
      positionMs === undefined ? undefined : positionMs + Math.max(0, latency);
    
    try {
      switch (event.type) {
        case 'play': {
          playlistControllerIdRef.current = event.payload.playlistControllerId ?? null;
          const { uri, positionMs } = event.payload;
          const targetPosition = adjustedPosition(positionMs);
          if (uri && uri !== currentTrack?.uri) {
            // A different song: load it at the sender's position.
            await startPlayback(accessToken!, deviceIdRef.current, [uri], targetPosition);
          } else {
            // Same song: just resume, then catch up if we are off.
            await startPlayback(accessToken!, deviceIdRef.current, []);
            if (targetPosition !== undefined && Math.abs(progressMs - targetPosition) > SYNC_THRESHOLD_MS) {
              await seekPlayback(accessToken!, targetPosition, deviceIdRef.current);
            }
          }
          setPlaybackState({ is_playing: true, ...(targetPosition !== undefined && { progress_ms: targetPosition }) });
          break;
        }
          
        case 'pause':
          if (isPlaying) {
            await pausePlayback(accessToken!, deviceIdRef.current);
            setPlaybackState({ is_playing: false });
          }
          break;
          
        case 'seek':
          {
            const targetPosition = adjustedPosition(event.payload.positionMs);
            if (targetPosition !== undefined && (shouldHardSeek || Math.abs(progressMs - targetPosition) > SYNC_THRESHOLD_MS)) {
              await seekPlayback(accessToken!, targetPosition, deviceIdRef.current);
              setProgress(targetPosition);
            }
          }
          break;
          
        case 'next':
          if (Date.now() < controlLockUntilRef.current) break;
          controlLockUntilRef.current = Date.now() + 500;
          if (playlistControllerIdRef.current && playlistControllerIdRef.current !== userId) break;
          await nextTrack(accessToken!, deviceIdRef.current);
          break;
          
        case 'previous':
          if (Date.now() < controlLockUntilRef.current) break;
          controlLockUntilRef.current = Date.now() + 500;
          if (playlistControllerIdRef.current && playlistControllerIdRef.current !== userId) break;
          await previousTrack(accessToken!, deviceIdRef.current);
          break;
          
        case 'queue_add':
          if (event.payload.track) {
            addToQueueStore({ ...event.payload.track, addedBy: event.senderId, addedAt: Date.now() });
            // Also add to Spotify queue
            await addToQueue(accessToken!, event.payload.track.uri, deviceIdRef.current);
          }
          break;
          
        case 'queue_remove':
          removeFromQueueStore(event.payload.trackId);
          break;
          
        case 'queue_reorder':
          reorderQueue(event.payload.fromIndex, event.payload.toIndex);
          break;
          
        case 'volume':
          await setVolume(accessToken!, event.payload.volume, deviceIdRef.current);
          setVolumeStore(event.payload.volume);
          break;
          
        case 'shuffle':
          await setShuffle(accessToken!, event.payload.shuffle, deviceIdRef.current);
          setShuffleStore(event.payload.shuffle);
          break;
          
        case 'repeat':
          await setRepeat(accessToken!, event.payload.repeat, deviceIdRef.current);
          setRepeatStore(event.payload.repeat);
          break;
          
        case 'track_change':
        case 'sync_state':
          {
            if (
              event.type === 'sync_state'
              && event.payload.playlistControllerId !== undefined
            ) {
              playlistControllerIdRef.current = event.payload.playlistControllerId;
            }
            const track = event.payload.track as SpotifyTrack | null;
            if (!track) {
              if (isPlaying) await pausePlayback(accessToken!, deviceIdRef.current);
              setCurrentTrack(null);
              setPlaybackState({ is_playing: false });
              break;
            }

            const targetPosition = Math.min(
              Math.max(0, Math.round(adjustedPosition(event.payload.positionMs) || 0)),
              track.duration_ms
            );
            const trackChanged = track.uri !== currentTrack?.uri;
            if (trackChanged) {
              await startPlayback(accessToken!, deviceIdRef.current, [track.uri], targetPosition);
              if (!event.payload.isPlaying) await pausePlayback(accessToken!, deviceIdRef.current);
            } else {
              if (Math.abs(progressMs - targetPosition) > SYNC_THRESHOLD_MS) {
                await seekPlayback(accessToken!, targetPosition, deviceIdRef.current);
              }
              if (event.payload.isPlaying && !isPlaying) {
                await startPlayback(accessToken!, deviceIdRef.current, [], targetPosition);
              } else if (!event.payload.isPlaying && isPlaying) {
                await pausePlayback(accessToken!, deviceIdRef.current);
              }
            }

            setCurrentTrack(track);
            setDuration(track.duration_ms);
            setProgress(targetPosition);
            setPlaybackState({ is_playing: event.payload.isPlaying });
          }
          break;

        case 'request_sync':
          if (isHost) {
            await broadcastEvent('sync_state', {
              track: currentTrack,
              positionMs: progressMs,
              isPlaying,
              playlistControllerId: playlistControllerIdRef.current,
            });
          }
          break;

        case 'queue_clear':
          usePlayerStore.getState().clearQueue();
          break;

        case 'reaction':
          if (isRoomReactionEmoji(event.payload?.emoji)) {
            addRoomReaction({
              id: typeof event.payload.id === 'string' ? event.payload.id : event.eventId,
              emoji: event.payload.emoji,
              senderId: event.senderId,
              senderName: typeof event.payload.senderName === 'string'
                ? event.payload.senderName
                : 'Partner',
            });
          }
          break;
      }
    } catch (error) {
      console.error('Error handling sync event:', error);
      reportPlaybackError(error);
    }
  }, [
    userId,
    accessToken,
    deviceId,
    isPlaying,
    progressMs,
    currentTrack,
    isHost,
    broadcastEvent,
    startPlayback,
    pausePlayback,
    seekPlayback,
    nextTrack,
    previousTrack,
    addToQueue,
    setPlaybackState,
    setProgress,
    setCurrentTrack,
    setDuration,
    setVolumeStore,
    setShuffleStore,
    setRepeatStore,
    addToQueueStore,
    removeFromQueueStore,
    reorderQueue,
    addRoomReaction,
    reportPlaybackError,
  ]);
  
  // Initialize Spotify Web Playback SDK
  const roomCodeForPlayer = currentRoom?.code;
  const initializePlayer = useCallback(async () => {
    if (!accessTokenRef.current || !roomCodeForPlayer) return;
    // Only ever one player (also covers a second call while the first is still connecting)
    if (playerRef.current || initializingRef.current) return;
    initializingRef.current = true;
    try {
    
    await loadSpotifySDK();
    
    // Create player instance
    const player = new window.Spotify.Player({
      name: 'DuoSync Web Player',
      getOAuthToken: (cb: (token: string) => void) => {
        const auth = useAuthStore.getState();
        if (auth.accessToken && !auth.isTokenExpired()) {
          cb(auth.accessToken);
          return;
        }

        void refreshBrowserAccessToken().then((token) => {
          accessTokenRef.current = token;
          cb(token);
        }).catch((error) => {
          console.error('Spotify SDK token refresh failed:', error);
          if (!sdkAuthErrorNotifiedRef.current) {
            sdkAuthErrorNotifiedRef.current = true;
            usePlayerStore.getState().addToast({
              message: 'Spotify rejected the playback session. Reconnect Spotify and approve Web Playback access.',
              type: 'error',
            });
          }
          cb(auth.accessToken ?? '');
        });
      },
      volume: volumeRef.current / 100,
    });
    
    // Error handling
    player.addListener('initialization_error', ({ message }: { message: string }) => {
      console.error('Spotify Player initialization error:', message);
      reportPlaybackError(message);
    });
    
    player.addListener('authentication_error', ({ message }: { message: string }) => {
      console.error('Spotify Player authentication error:', message);
      if (!sdkAuthErrorNotifiedRef.current) {
        sdkAuthErrorNotifiedRef.current = true;
        reportPlaybackError(message);
      }
    });
    
    player.addListener('account_error', ({ message }: { message: string }) => {
      console.error('Spotify Player account error:', message);
      reportPlaybackError(message);
    });
    
    player.addListener('playback_error', ({ message }: { message: string }) => {
      console.error('Spotify Player playback error:', message);
      reportPlaybackError(message);
    });

    player.addListener('autoplay_failed', () => {
      setAudioActivationRequired(true);
    });
    
    // Ready - player is loaded and ready to play
    player.addListener('ready', async ({ device_id }: { device_id: string }) => {
      console.log('Spotify Player ready with device ID:', device_id);
      sdkAuthErrorNotifiedRef.current = false;
      deviceIdRef.current = null;
      setDevice(null, null);
      
      // Transfer playback to this device
      try {
        await transferPlayback(accessTokenRef.current!, device_id);
      } catch (error) {
        console.error('Error transferring playback:', error);
        reportPlaybackError(error);
        return;
      }

      deviceIdRef.current = device_id;
      setDevice(device_id, 'DuoSync Web Player');

      let state = null;
      try {
        state = await getPlaybackState(accessTokenRef.current!);
      } catch (error) {
        console.error('Error reading Spotify playback state:', error);
      }
      if (state) {
        setPlaybackState(state);
        if (state.item) {
          setCurrentTrack(state.item);
          setDuration(state.item.duration_ms);
          setProgress(state.progress_ms);
        }
      }

      // Re-request after device activation in case the initial room handshake arrived early.
      try {
        if (useRoomStore.getState().isHost) {
          lastTrackBroadcastRef.current = state?.item?.id ?? null;
          await broadcastEventRef.current?.('track_change', {
            track: state?.item,
            positionMs: state?.progress_ms || 0,
            isPlaying: state?.is_playing || false,
          });
        } else {
          await broadcastEventRef.current?.('request_sync', {});
        }
      } catch (error) {
        console.error('Room sync handshake failed:', error);
      }
    });

    player.addListener('not_ready', ({ device_id }: { device_id: string }) => {
      if (deviceIdRef.current !== device_id) return;
      deviceIdRef.current = null;
      setDevice(null, null);
    });
    
    // State changes
    player.addListener('player_state_changed', (state: any) => {
      if (!state) return;
      
      const { position, duration, track_window: { current_track } } = state;
      
      setPlaybackState({ is_playing: !state.paused });
      if (!state.paused) setAudioActivationRequired(false);
      
      if (current_track) {
        const track = {
          id: current_track.id,
          name: current_track.name,
          artists: current_track.artists.map((a: any) => ({ id: a.id, name: a.name, external_urls: { spotify: a.uri } })),
          album: {
            id: current_track.album.id,
            name: current_track.album.name,
            images: current_track.album.images.map((img: any) => ({ url: img.url, height: img.height, width: img.width })),
            external_urls: { spotify: current_track.album.uri },
          },
          duration_ms: current_track.duration_ms,
          uri: current_track.uri,
          preview_url: null,
          external_urls: { spotify: `https://open.spotify.com/track/${current_track.id}` },
        };
        
        setCurrentTrack(track);
        
        // Extract ambient color from album art
        if (current_track.album.images[0]?.url) {
          extractAmbientColor(current_track.album.images[0].url);
        }
      }
      
      // After setCurrentTrack, which resets the progress to 0.
      setProgress(position);
      setDuration(duration);

      const trackId = current_track?.id ?? null;
      const trackChanged = lastTrackBroadcastRef.current !== trackId;
      const isHost = useRoomStore.getState().isHost;
      const isPlaylistController = Boolean(userId) && playlistControllerIdRef.current === userId;
      if ((isHost && !playlistControllerIdRef.current) || isPlaylistController) {
        if (!trackChanged) return;
        lastTrackBroadcastRef.current = trackId;
        broadcastEventRef.current?.('track_change', {
          track: current_track ? {
            id: current_track.id,
            name: current_track.name,
            artists: current_track.artists,
            album: current_track.album,
            duration_ms: current_track.duration_ms,
            uri: current_track.uri,
            preview_url: null,
            external_urls: { spotify: `https://open.spotify.com/track/${current_track.id}` },
          } : null,
          positionMs: position,
          isPlaying: !state.paused,
        });
      }
    });
    
    // Connect to player
    const connected = await player.connect();
    if (connected) {
      playerRef.current = player;
    }
    } finally {
      initializingRef.current = false;
    }
  }, [
    roomCodeForPlayer,
    setDevice,
    setPlaybackState,
    setCurrentTrack,
    setDuration,
    setProgress,
    reportPlaybackError,
  ]);
  
  // Load Spotify SDK script
  const loadSpotifySDK = (): Promise<void> => {
    if (window.Spotify?.Player) return Promise.resolve();
    if (spotifySdkPromise) return spotifySdkPromise;

    spotifySdkPromise = new Promise((resolve, reject) => {
      let timeout: ReturnType<typeof setTimeout>;
      const handleReady = () => {
        clearTimeout(timeout);
        resolve();
      };
      const handleError = () => {
        clearTimeout(timeout);
        spotifySdkPromise = null;
        reject(new Error('Failed to load Spotify SDK'));
      };

      window.onSpotifyWebPlaybackSDKReady = handleReady;
      timeout = setTimeout(() => {
        spotifySdkPromise = null;
        reject(new Error('Timed out waiting for Spotify SDK'));
      }, 15000);

      const existingScript = document.getElementById('spotify-sdk');
      if (existingScript) {
        existingScript.addEventListener('error', handleError, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.id = 'spotify-sdk';
      script.src = SPOTIFY_SDK_URL;
      script.async = true;
      script.onerror = handleError;
      document.head.appendChild(script);
    });

    return spotifySdkPromise;
  };
  
  // Extract ambient color from album artwork
  const extractAmbientColor = useCallback(async (imageUrl: string) => {
    try {
      const { FastAverageColor } = await import('fast-average-color');
      const fac = new FastAverageColor();
      const color = await fac.getColorAsync(imageUrl, { algorithm: 'dominant' });
      setAmbientColor(color.hexa);
    } catch (error) {
      console.error('Error extracting ambient color:', error);
    }
  }, [setAmbientColor]);
  
  // Smooth progress bar animation (60fps)
  const animateProgress = useCallback(() => {
    if (!isPlaying) return;
    
    const now = Date.now();
    const elapsed = now - lastProgressUpdateRef.current;
    
    if (elapsed >= 16) { // ~60fps
      setProgress((prev) => Math.min(prev + elapsed, durationMs));
      lastProgressUpdateRef.current = now;
    }
    
    animationFrameRef.current = requestAnimationFrame(animateProgress);
  }, [isPlaying, durationMs, setProgress]);
  
  // Start/stop progress animation
  useEffect(() => {
    if (isPlaying) {
      lastProgressUpdateRef.current = Date.now();
      animationFrameRef.current = requestAnimationFrame(animateProgress);
    } else {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    }
    
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPlaying, animateProgress]);
  
  // Screen Wake Lock
  const requestWakeLock = useCallback(async () => {
    if ('wakeLock' in navigator && isPlaying) {
      try {
        const wakeLock = await (navigator as any).wakeLock.request('screen');
        wakeLockRef.current = wakeLock;
        wakeLock.addEventListener('release', () => {
          console.log('Wake lock released');
          wakeLockRef.current = null;
        });
      } catch (error) {
        console.error('Wake lock error:', error);
      }
    }
  }, [isPlaying]);
  
  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      await wakeLockRef.current.release();
      wakeLockRef.current = null;
    }
  }, []);
  
  useEffect(() => {
    if (isPlaying) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
    
    return () => {
      releaseWakeLock();
    };
  }, [isPlaying, requestWakeLock, releaseWakeLock]);
  
  // The channel must not be rebuilt every time handleSyncEvent changes (it changes whenever
  // the progress bar moves, ~60 times a second). Keep the newest handler in a ref instead.
  const handleSyncEventRef = useRef(handleSyncEvent);
  useEffect(() => {
    handleSyncEventRef.current = handleSyncEvent;
  }, [handleSyncEvent]);
  
  // Initialize Supabase Realtime channel (once per room)
  const roomCode = currentRoom?.code;
  useEffect(() => {
    if (!roomCode || !userId || !accessToken) return;

    const noPartner = { connected: false, name: null, avatar: null, status: 'disconnected' as const, device: null };
    let active = true;
    let channel: ReturnType<typeof createRoomChannel> | null = null;
    let authRefreshInterval: number | null = null;
    let authRefreshErrorNotified = false;
    let channelErrorNotified = false;

    const initializeRoomChannel = async () => {
      try {
        const realtimeToken = await getRoomRealtimeToken(roomCode, accessToken);
        if (!active) return;
        await supabase.realtime.setAuth(realtimeToken);
        if (!active) return;

        const roomChannel = createRoomChannel(roomCode, userId);
        channel = roomChannel;
        roomChannel
          .on('broadcast', { event: 'sync' }, ({ payload }: { payload: SyncEvent }) => {
            handleSyncEventRef.current(payload);
          });

        // Presence: who else is in the room right now. Someone who closes their tab or loses
        // their connection drops out by themselves, so the badge never gets stuck.
        roomChannel.on('presence', { event: 'sync' }, () => {
          const others = Object.entries(roomChannel.presenceState() as Record<string, any[]>)
            .filter(([key, metas]) => key !== userId && metas.length > 0);

          // Keep the member list in the room lobby live too: me, plus whoever is here now.
          const { currentRoom: room, members, setMembers } = useRoomStore.getState();
          const self = members.find((member) => member.user_id === userId);
          const present: RoomMember[] = others.map(([key, metas]) => ({
            user_id: key,
            display_name: metas[0].name || 'Anonymous',
            avatar_url: metas[0].avatar ?? null,
            device_name: metas[0].device ?? null,
            status: metas[0].status ?? 'synced',
            is_host: room?.host_id === key,
            last_seen: new Date().toISOString(),
          }));
          setMembers([...(self ? [self] : []), ...present].sort((a, b) => Number(b.is_host) - Number(a.is_host)));

          if (others.length === 0) {
            setPartnerInfo(noPartner);
            return;
          }
          const partner = others[0][1][0];
          setPartnerInfo({
            connected: true,
            name: partner.name ?? null,
            avatar: partner.avatar ?? null,
            status: partner.status ?? 'synced',
            device: partner.device ?? null,
          });
        });

        channelRef.current = roomChannel;
        roomChannel.subscribe((status) => {
          console.log('Realtime channel status:', status);
          if (
            (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
            && !channelErrorNotified
          ) {
            channelErrorNotified = true;
            usePlayerStore.getState().addToast({
              message: 'Could not join the secure room channel. Check the Supabase security migration and try again.',
              type: 'error',
            });
          }
          if (status === 'SUBSCRIBED') {
            channelErrorNotified = false;
            const me = useAuthStore.getState().user;
            roomChannel.track({
              name: me?.display_name || 'Anonymous',
              avatar: me?.images?.[0]?.url || null,
              device: 'Web Player',
              status: 'synced',
            });
            const roomState = useRoomStore.getState();
            if (!roomState.isHost) {
              roomChannel.send({
                type: 'broadcast',
                event: 'sync',
                payload: {
                  eventId: generateEventId(),
                  senderId: userId,
                  type: 'request_sync',
                  payload: {},
                  timestamp: Date.now(),
                  updatedAt: Date.now(),
                } satisfies SyncEvent,
              });
            }
          }
        });

        authRefreshInterval = window.setInterval(() => {
          void (async () => {
            try {
              const refreshedToken = await getRoomRealtimeToken(roomCode, accessTokenRef.current || accessToken);
              if (!active) return;
              await supabase.realtime.setAuth(refreshedToken);
              authRefreshErrorNotified = false;
            } catch (error) {
              console.error('Realtime authorization refresh failed:', error);
              if (active && !authRefreshErrorNotified) {
                authRefreshErrorNotified = true;
                usePlayerStore.getState().addToast({
                  message: 'Your secure room connection could not be refreshed. Reload the room to reconnect.',
                  type: 'error',
                });
              }
            }
          })();
        }, 10 * 60 * 1000);
      } catch (error) {
        console.error('Realtime channel authorization failed:', error);
        if (active) {
          setPartnerInfo(noPartner);
          usePlayerStore.getState().addToast({
            message: 'Could not securely connect to the room. Check the room configuration and reload.',
            type: 'error',
          });
        }
      }
    };

    void initializeRoomChannel();

    return () => {
      active = false;
      if (authRefreshInterval !== null) window.clearInterval(authRefreshInterval);
      if (channel) {
        if (channelRef.current === channel) channelRef.current = null;
        void supabase.removeChannel(channel);
      }
      setPartnerInfo(noPartner);
    };
  }, [roomCode, userId, accessToken, setPartnerInfo, generateEventId]);

  useEffect(() => {
    if (!roomCode || !isHost || !deviceId) return;

    const interval = window.setInterval(() => {
      const broadcast = broadcastEventRef.current;
      if (!broadcast) return;

      const playback = usePlayerStore.getState();
      void broadcast('sync_state', {
        track: playback.currentTrack,
        positionMs: playback.progressMs,
        isPlaying: playback.isPlaying,
        playlistControllerId: playlistControllerIdRef.current,
      }).catch((error) => {
        console.error('Playback heartbeat failed:', error);
      });
      void updateRoomStateRef.current({
        current_track_id: playback.currentTrack?.id ?? null,
        is_playing: playback.isPlaying,
        progress_ms: Math.max(0, Math.round(playback.progressMs)),
      });
    }, 10000);

    return () => window.clearInterval(interval);
  }, [roomCode, isHost, deviceId]);
  
  // Token refresh check
  useEffect(() => {
    const checkToken = async () => {
      if (isTokenExpired() && refreshToken) {
        try {
          await refreshBrowserAccessToken();
        } catch (error) {
          console.error('Token refresh failed:', error);
          useAuthStore.getState().logout();
        }
      }
    };
    
    const interval = setInterval(checkToken, 30000); // Check every 30 seconds
    return () => clearInterval(interval);
  }, [isTokenExpired, refreshToken]);
  
  // Player control functions with optimistic updates
  const play = useCallback(async (trackUri?: string, positionMs?: number, throwOnError = false): Promise<boolean> => {
    if (!accessToken || !deviceId) {
      if (throwOnError) throw new Error('Spotify player is not ready. Wait for it to connect and try again.');
      return false;
    }

    playerRef.current?.activateElement?.();
    if (trackUri) playlistControllerIdRef.current = null;
    
    // Optimistic update
    setPlaybackState({ is_playing: true });
    
    try {
      if (trackUri) {
        await startPlayback(accessToken, deviceId, [trackUri], positionMs);
      } else {
        await startPlayback(accessToken, deviceId, [], positionMs);
      }
      
      // Resuming sends no uri of its own, so tell the partner which song to resume.
      broadcastEvent('play', {
        uri: trackUri ?? currentTrack?.uri,
        positionMs: positionMs ?? progressMs,
        playlistControllerId: playlistControllerIdRef.current,
      });
      return true;
    } catch (error) {
      console.error('Play error:', error);
      setPlaybackState({ is_playing: false });
      if (!throwOnError) reportPlaybackError(error);
      if (throwOnError) throw error;
      return false;
    }
  }, [accessToken, deviceId, progressMs, currentTrack, setPlaybackState, broadcastEvent, reportPlaybackError]);

  const playTrackNow = useCallback((trackUri: string) => play(trackUri, 0, true), [play]);

  useEffect(() => {
    setPlayTrackHandler(playTrackNow);
    return () => setPlayTrackHandler(null);
  }, [playTrackNow, setPlayTrackHandler]);

  const playPlaylistNow = useCallback(async (playlistUri: string, firstTrackUri: string): Promise<boolean> => {
    if (!accessToken || !deviceId || !userId) return false;

    playerRef.current?.activateElement?.();
    playlistControllerIdRef.current = userId;
    lastTrackBroadcastRef.current = null;
    setPlaybackState({ is_playing: true });

    try {
      await startPlaylistPlayback(accessToken, deviceId, playlistUri, firstTrackUri);
      void broadcastEvent('play', {
        uri: firstTrackUri,
        positionMs: 0,
        playlistControllerId: userId,
      }).catch((error) => {
        console.error('Playlist sync broadcast error:', error);
      });
      return true;
    } catch (error) {
      playlistControllerIdRef.current = null;
      setPlaybackState({ is_playing: false });
      throw error;
    }
  }, [accessToken, deviceId, userId, setPlaybackState, broadcastEvent]);

  useEffect(() => {
    setPlayPlaylistHandler(playPlaylistNow);
    return () => setPlayPlaylistHandler(null);
  }, [playPlaylistNow, setPlayPlaylistHandler]);
  
  const pause = useCallback(async () => {
    if (!accessToken || !deviceId) return;
    
    // Optimistic update
    setPlaybackState({ is_playing: false });
    
    try {
      await pausePlayback(accessToken, deviceId);
      broadcastEvent('pause', {});
    } catch (error) {
      console.error('Pause error:', error);
      setPlaybackState({ is_playing: true });
      reportPlaybackError(error);
    }
  }, [accessToken, deviceId, setPlaybackState, broadcastEvent, reportPlaybackError]);
  
  const seek = useCallback(async (positionMs: number) => {
    if (!accessToken || !deviceId) return;
    const safePositionMs = Math.max(0, Math.round(positionMs));
    
    // Optimistic update
    setProgress(safePositionMs);
    
    // Debounce seek requests
    if (seekDebounceRef.current) {
      clearTimeout(seekDebounceRef.current);
    }
    
    pendingSeekRef.current = safePositionMs;
    
    seekDebounceRef.current = setTimeout(async () => {
      const seekPosition = pendingSeekRef.current;
      if (seekPosition === null) return;
      
      try {
        await seekPlayback(accessToken, seekPosition, deviceId);
        broadcastEvent('seek', { positionMs: seekPosition });
      } catch (error) {
        console.error('Seek error:', error);
        reportPlaybackError(error);
      }
      pendingSeekRef.current = null;
    }, SEEK_DEBOUNCE_MS);
  }, [accessToken, deviceId, setProgress, broadcastEvent, reportPlaybackError]);
  
  const next = useCallback(async () => {
    if (!accessToken || !deviceId) return;
    if (Date.now() < controlLockUntilRef.current) return;
    controlLockUntilRef.current = Date.now() + 500;
    
    try {
      if (!playlistControllerIdRef.current || playlistControllerIdRef.current === userId) {
        await nextTrack(accessToken, deviceId);
      }
      broadcastEvent('next', {});
    } catch (error) {
      console.error('Next track error:', error);
      reportPlaybackError(error);
    }
  }, [accessToken, deviceId, userId, broadcastEvent, reportPlaybackError]);
  
  const previous = useCallback(async () => {
    if (!accessToken || !deviceId) return;
    if (Date.now() < controlLockUntilRef.current) return;
    controlLockUntilRef.current = Date.now() + 500;
    
    try {
      if (!playlistControllerIdRef.current || playlistControllerIdRef.current === userId) {
        await previousTrack(accessToken, deviceId);
      }
      broadcastEvent('previous', {});
    } catch (error) {
      console.error('Previous track error:', error);
      reportPlaybackError(error);
    }
  }, [accessToken, deviceId, userId, broadcastEvent, reportPlaybackError]);
  
  const changeVolume = useCallback((newVolume: number) => {
    if (!accessToken || !deviceId) return;
    const safeVolume = Math.min(100, Math.max(0, Math.round(newVolume)));
    
    // Optimistic update
    setVolumeStore(safeVolume);

    if (volumeDebounceRef.current) clearTimeout(volumeDebounceRef.current);
    volumeDebounceRef.current = setTimeout(async () => {
      volumeDebounceRef.current = null;
      const currentAccessToken = accessTokenRef.current;
      const currentDeviceId = deviceIdRef.current;
      if (!currentAccessToken || !currentDeviceId) return;

      try {
        await setVolume(currentAccessToken, safeVolume, currentDeviceId);
        await broadcastEventRef.current?.('volume', { volume: safeVolume });
      } catch (error) {
        console.error('Volume error:', error);
        reportPlaybackError(error);
      }
    }, 180);
  }, [accessToken, deviceId, setVolumeStore, reportPlaybackError]);
  
  const toggleShuffle = useCallback(async () => {
    if (!accessToken || !deviceId) return;
    
    const newShuffle = !shuffle;
    setShuffleStore(newShuffle);
    
    try {
      await setShuffle(accessToken, newShuffle, deviceId);
      broadcastEvent('shuffle', { shuffle: newShuffle });
    } catch (error) {
      console.error('Shuffle error:', error);
      setShuffleStore(shuffle);
      reportPlaybackError(error);
    }
  }, [accessToken, deviceId, shuffle, setShuffleStore, broadcastEvent, reportPlaybackError]);
  
  const toggleRepeat = useCallback(async () => {
    if (!accessToken || !deviceId) return;
    
    const repeatStates: ('off' | 'track' | 'context')[] = ['off', 'context', 'track'];
    const currentIndex = repeatStates.indexOf(repeat);
    const newRepeat = repeatStates[(currentIndex + 1) % repeatStates.length];
    
    setRepeatStore(newRepeat);
    
    try {
      await setRepeat(accessToken, newRepeat, deviceId);
      broadcastEvent('repeat', { repeat: newRepeat });
    } catch (error) {
      console.error('Repeat error:', error);
      setRepeatStore(repeat);
      reportPlaybackError(error);
    }
  }, [accessToken, deviceId, repeat, setRepeatStore, broadcastEvent, reportPlaybackError]);
  
  const queueTrack = useCallback(async (track: SpotifyTrack) => {
    if (!accessToken || !deviceId) {
      throw new Error('Connect a Spotify player before adding tracks.');
    }
    
    const queuedTrack = { ...track, addedBy: userId ?? 'unknown', addedAt: Date.now() };
    
    // Optimistic update
    addToQueueStore(queuedTrack);
    
    try {
      await addToQueue(accessToken, track.uri, deviceId);
      broadcastEvent('queue_add', { track: queuedTrack });
    } catch (error) {
      console.error('Queue error:', error);
      removeFromQueueStore(track.id);
      throw error;
    }
  }, [accessToken, deviceId, userId, addToQueueStore, removeFromQueueStore, broadcastEvent]);
  
  const removeQueuedTrack = useCallback(async (trackId: string) => {
    if (!accessToken || !deviceId) return;
    
    // Optimistic update
    removeFromQueueStore(trackId);
    
    // Note: Spotify API doesn't support removing from queue directly
    // This would require re-queueing all tracks except the removed one
    broadcastEvent('queue_remove', { trackId });
  }, [accessToken, deviceId, removeFromQueueStore, broadcastEvent]);
  
  const reorderQueuedTracks = useCallback(async (fromIndex: number, toIndex: number) => {
    if (!accessToken || !deviceId) return;
    
    // Optimistic update
    reorderQueue(fromIndex, toIndex);
    
    // Note: Spotify API doesn't support reordering queue directly
    broadcastEvent('queue_reorder', { fromIndex, toIndex });
  }, [accessToken, deviceId, reorderQueue, broadcastEvent]);

  const clearQueuedTracks = useCallback(async () => {
    clearQueueStore();
    broadcastEvent('queue_clear', {});
  }, [broadcastEvent, clearQueueStore]);

  const likeTrack = useCallback(async () => {
    if (!accessToken || !currentTrack) return;
    await saveTrack(accessToken, currentTrack.id);
  }, [accessToken, currentTrack]);

  const activateAudio = useCallback(async (): Promise<boolean> => {
    const activateElement = playerRef.current?.activateElement;
    if (!activateElement) return false;

    try {
      await activateElement.call(playerRef.current);
      setAudioActivationRequired(false);
      return true;
    } catch (error) {
      console.error('Audio activation failed:', error);
      reportPlaybackError(error);
      return false;
    }
  }, [reportPlaybackError]);

  const sendReaction = useCallback(async (emoji: RoomReactionEmoji): Promise<boolean> => {
    if (!currentRoom || !userId || !channelRef.current) return false;

    const reactionId = generateEventId();
    const senderName = user?.display_name || 'You';
    addRoomReaction({ id: reactionId, emoji, senderId: userId, senderName });

    try {
      await broadcastEvent('reaction', { id: reactionId, emoji, senderName });
      return true;
    } catch (error) {
      console.error('Room reaction broadcast failed:', error);
      return false;
    }
  }, [currentRoom, userId, user?.display_name, addRoomReaction, generateEventId, broadcastEvent]);

  useEffect(() => {
    setQueueTrackHandler(queueTrack);
    return () => setQueueTrackHandler(null);
  }, [queueTrack, setQueueTrackHandler]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (seekDebounceRef.current) {
        clearTimeout(seekDebounceRef.current);
      }
      if (volumeDebounceRef.current) {
        clearTimeout(volumeDebounceRef.current);
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (playerRef.current) {
        playerRef.current.disconnect();
        playerRef.current = null;
      }
      releaseWakeLock();
    };
  }, [releaseWakeLock]);
  
  return {
    // State
    currentTrack,
    isPlaying,
    progressMs,
    durationMs,
    volume,
    shuffle,
    repeat,
    deviceId,
    deviceName: usePlayerStore.getState().deviceName,
    queue,
    isSynced: usePlayerStore.getState().isSynced,
    partnerConnected: usePlayerStore.getState().partnerConnected,
    partnerName: usePlayerStore.getState().partnerName,
    partnerAvatar: usePlayerStore.getState().partnerAvatar,
    partnerStatus: usePlayerStore.getState().partnerStatus,
    partnerDevice: usePlayerStore.getState().partnerDevice,
    ambientColor: usePlayerStore.getState().ambientColor,
    roomReactions: usePlayerStore.getState().roomReactions,
    audioActivationRequired,
    
    // Actions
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
    activateAudio,
    sendReaction,
    initializePlayer,
  };
}