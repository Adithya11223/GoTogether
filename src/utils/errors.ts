/**
 * Centralized exception / error handling helpers for GoTogether.
 * Converts raw Firebase Auth, Firestore, Storage, and network errors into
 * clear, plain-English messages safe to display directly to users.
 */

const FIREBASE_ERROR_MAP: Record<string, string> = {
  // Auth
  'auth/invalid-credential': 'Incorrect email or password. Please check and try again.',
  'auth/user-not-found': 'No account found with this email address.',
  'auth/wrong-password': 'Incorrect password. Please try again.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Please choose a stronger password (at least 6 characters).',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled. Please contact GoTogether support.',
  'auth/requires-recent-login': 'Please sign out and sign in again to complete this action.',
  'auth/network-request-failed': 'No internet connection. Please check your network and try again.',
  'auth/operation-not-allowed': 'This sign-in method is currently unavailable.',

  // Firestore
  'permission-denied': 'You do not have permission to view or update this item.',
  unavailable: 'Server is temporarily unreachable. Please check your connection and try again.',
  'deadline-exceeded': 'Request timed out. Please check your internet and try again.',
  'resource-exhausted': 'Too many requests right now. Please try again in a moment.',
  'not-found': 'This record could not be found. It may have been deleted.',
  'already-exists': 'This record already exists.',
  aborted: 'Another update happened at the same time. Please try again.',
  unauthenticated: 'Your session expired. Please sign in again.',
  'failed-precondition': 'Unable to complete this action right now. Please refresh and try again.',

  // Storage
  'storage/unauthorized': 'Photo upload permission denied. Please sign in again.',
  'storage/canceled': 'Upload was cancelled.',
  'storage/quota-exceeded': 'Cloud storage limit reached. Please try again later.',
  'storage/retry-limit-exceeded': 'Upload timed out. Check your internet and try again.',
};

function extractCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code.toLowerCase().trim() : '';
}

export function isNetworkError(error: unknown): boolean {
  const code = extractCode(error);
  if (
    code === 'auth/network-request-failed' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded'
  ) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('internet') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  );
}

/**
 * Maps any thrown value to a concise, user-friendly message (never leaks stack traces).
 */
export function getFriendlyErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (!error) return fallback;

  const code = extractCode(error);
  if (code && FIREBASE_ERROR_MAP[code]) {
    return FIREBASE_ERROR_MAP[code];
  }

  if (isNetworkError(error)) {
    return 'No internet connection or request timed out. Please check your network and try again.';
  }

  if (error instanceof Error) {
    const raw = error.message.trim();
    if (!raw) return fallback;
    // Hide raw Firebase wrapper text like "Firebase: Error (auth/invalid-credential)."
    const parenMatch = raw.match(/\(([^)]+)\)/);
    if (parenMatch) {
      const inner = parenMatch[1].toLowerCase().trim();
      if (FIREBASE_ERROR_MAP[inner]) return FIREBASE_ERROR_MAP[inner];
    }
    if (/^firebase:/i.test(raw) || /firestore/i.test(raw) && raw.includes('index')) {
      return fallback;
    }
    return raw.length > 180 ? `${raw.slice(0, 177)}...` : raw;
  }

  if (typeof error === 'string' && error.trim().length > 0) {
    return error.trim();
  }

  return fallback;
}

/**
 * Dev-only structured error logger so production stays clean.
 */
export function logError(context: string, error: unknown): void {
  if (__DEV__) {
    console.warn(`[GoTogether:${context}]`, error);
  }
}
