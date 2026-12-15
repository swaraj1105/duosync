'use client';

import { useEffect, useCallback, useRef } from 'react';

export function useWakeLock(enabled: boolean = true) {
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const isSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  
  const requestWakeLock = useCallback(async () => {
    if (!isSupported || !enabled) return;
    
    try {
      const wakeLock = await (navigator as any).wakeLock.request('screen');
      wakeLockRef.current = wakeLock;
      wakeLock.addEventListener('release', () => {
        console.log('Wake lock released');
        wakeLockRef.current = null;
      });
      console.log('Wake lock acquired');
    } catch (error) {
      console.error('Wake lock error:', error);
    }
  }, [isSupported, enabled]);
  
  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        console.log('Wake lock released manually');
      } catch (error) {
        console.error('Wake lock release error:', error);
      }
    }
  }, []);
  
  // Handle visibility change
  useEffect(() => {
    if (!isSupported) return;
    
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible' && enabled && !wakeLockRef.current) {
        await requestWakeLock();
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    // Initial request
    if (enabled && document.visibilityState === 'visible') {
      requestWakeLock();
    }
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      releaseWakeLock();
    };
  }, [enabled, isSupported, requestWakeLock, releaseWakeLock]);
  
  return {
    isSupported,
    isActive: !!wakeLockRef.current,
    requestWakeLock,
    releaseWakeLock,
  };
}