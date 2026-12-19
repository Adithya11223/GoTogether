import { Platform } from 'react-native';

/**
 * Lightweight Web Audio API ringtone/ringback helper for Web preview.
 * On native iOS/Android, callers pair this with Vibration + expo-haptics
 * (custom native audio ringtones require a dev build with expo-audio).
 */
export function startWebRingtone(kind: 'incoming' | 'outgoing'): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return () => {};
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return () => {};
  }

  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const playBurst = () => {
    if (stopped) return;
    try {
      if (!ctx) {
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const freqs = kind === 'incoming' ? [523.25, 659.25] : [440, 480];
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(kind === 'incoming' ? 0.12 : 0.06, now + 0.04);
      gain.gain.setValueAtTime(kind === 'incoming' ? 0.12 : 0.06, now + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      gain.connect(ctx.destination);

      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.78);
      }
    } catch {
      // Ignore autoplay / audio context errors on restricted browsers
    }
  };

  playBurst();
  timer = setInterval(playBurst, kind === 'incoming' ? 2000 : 3200);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
  };
}
