export function getFriendlyFirebaseError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');

  if (raw.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (raw.includes('auth/user-not-found') || raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Password is too weak. Use at least 8 characters.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error. Check your internet connection and try again.';
  }
  if (raw.includes('auth/configuration-not-found')) {
    return 'Firebase Authentication is not turned on yet. Open Firebase Console → Authentication → Get Started → enable Email/Password.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return "You don't have permission for this action. Please make sure your profile is verified and try again.";
  }
  if (raw.includes('failed-precondition') || raw.includes('requires an index')) {
    return 'A Firestore index is still building. Please try again in a minute.';
  }
  return error instanceof Error ? error.message : fallback;
}
