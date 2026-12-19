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
