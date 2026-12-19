import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';

import { auth, requireAuth } from '@/config/firebase';
import { ensureUserProfile } from '@/services/users';
import { UserProfile, TravelRole } from '@/types/models';

export function subscribeToAuthChanges(callback: (user: User | null) => void) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInWithEmail(email: string, password: string) {
  const credential = await signInWithEmailAndPassword(requireAuth(), email.trim(), password);
  return credential.user;
}

export async function signUpWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
  phoneNumber?: string;
  travelRole?: TravelRole;
}): Promise<UserProfile> {
  const credential = await createUserWithEmailAndPassword(
    requireAuth(),
    params.email.trim(),
    params.password
  );

  await updateProfile(credential.user, {
    displayName: params.fullName.trim(),
  });

  // Creates public-safe users/{uid} (with privateId) + owner-only users/{uid}/private/account
  return ensureUserProfile(credential.user, {
    fullName: params.fullName.trim(),
    phoneNumber: params.phoneNumber?.trim(),
    travelRole: params.travelRole ?? 'both',
  });
}

export async function requestPasswordReset(email: string) {
  await sendPasswordResetEmail(requireAuth(), email.trim());
}

export async function signOut() {
  await firebaseSignOut(requireAuth());
}
