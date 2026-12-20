import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useCallback } from 'react';
import { Platform } from 'react-native';

export type AppSoundKind = 'bookingSuccess' | 'poolPublished' | 'itemSaved' | 'cancel';

const SOUND_ASSETS: Record<AppSoundKind, number> = {
  bookingSuccess: require('@/assets/sounds/booking-success.wav'),
  poolPublished: require('@/assets/sounds/pool-published.wav'),
  itemSaved: require('@/assets/sounds/item-saved.wav'),
  cancel: require('@/assets/sounds/action-cancel.wav'),
};

const WEB_PATTERNS: Record<AppSoundKind, [number, number, number][]> = {
  bookingSuccess: [
    [0.0, 783.99, 0.24], // G5
    [0.11, 1046.5, 0.28], // C6
    [0.11, 1318.51, 0.12], // E6 shimmer
  ],
  poolPublished: [
    [0.0, 523.25, 0.2], // C5
    [0.09, 659.25, 0.22], // E5
    [0.18, 783.99, 0.24], // G5
    [0.27, 1046.5, 0.28], // C6
  ],
  itemSaved: [
    [0.0, 880.0, 0.2], // A5
    [0.08, 1174.66, 0.24], // D6
  ],
  cancel: [
    [0.0, 523.25, 0.18], // C5
    [0.11, 392.0, 0.2], // G4
  ],
};

let audioModeReady = false;

async function ensureAudioMode() {
  if (audioModeReady || Platform.OS === 'web') return;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
    });
    audioModeReady = true;
  } catch {
    // Non-fatal: still attempt playback
  }
}

function playWebChime(kind: AppSoundKind) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    for (const [offset, freq, peak] of WEB_PATTERNS[kind]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(peak, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.54);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1050);
  } catch {
    // Ignore restricted browser autoplay errors
  }
}

/**
 * Plays a short milestone chime independently of component lifecycle
 * (so navigating back or opening an Alert never cuts the sound off).
 * Automatically disposes native audio resources after playback finishes.
 */
export function playAppSound(kind: AppSoundKind): void {
  if (Platform.OS === 'web') {
    playWebChime(kind);
    return;
  }

  ensureAudioMode().then(() => {
    try {
      const player = createAudioPlayer(SOUND_ASSETS[kind]);
      player.volume = 1.0;
      player.play();
      setTimeout(() => {
        try {
          player.release();
        } catch {
          // Ignore double-release
        }
      }, 1800);
    } catch (err) {
      if (__DEV__) {
        console.warn(`[GoTogether:Sound:${kind}]`, err);
      }
    }
  });
}

export function useAppSound(kind: AppSoundKind): () => void {
  return useCallback(() => {
    playAppSound(kind);
  }, [kind]);
}

export function useBookingSuccessSound(): () => void {
  return useAppSound('bookingSuccess');
}
