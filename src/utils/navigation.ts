import { Href, router } from 'expo-router';

/**
 * Navigates back if history exists; otherwise safely replaces to a fallback route
 * so back buttons never become unresponsive after router.replace() or deep links.
 */
export function safeBack(fallback: Href = '/(tabs)') {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}

let voiceCallRouteActive = false;
let lastVoiceCallNavAt = 0;

/** Tracked by `/voice-call` so only ONE call screen can ever be on the stack. */
export function setVoiceCallRouteActive(active: boolean) {
  voiceCallRouteActive = active;
}

/**
 * Single-instance navigator for `/voice-call`.
 * - Prevents duplicate stacked call screens (double taps, notification + banner races).
 * - Updates params in-place if `/voice-call` is already open (zero slide/flicker!).
 */
export function openVoiceCall(params: Record<string, string | undefined>) {
  const cleanParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') cleanParams[k] = v;
  }

  if (voiceCallRouteActive) {
    router.setParams(cleanParams);
    return;
  }

  const now = Date.now();
  if (now - lastVoiceCallNavAt < 450) {
    return;
  }
  lastVoiceCallNavAt = now;

  router.push({
    pathname: '/voice-call',
    params: cleanParams,
  });
}
