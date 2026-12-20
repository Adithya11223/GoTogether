import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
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

  // Send real free Firebase email verification link immediately on account creation
  sendEmailVerification(credential.user).catch(() => {});

  // Creates public-safe users/{uid} (with privateId) + owner-only users/{uid}/private/account
  return ensureUserProfile(credential.user, {
    fullName: params.fullName.trim(),
    phoneNumber: params.phoneNumber?.trim(),
    travelRole: params.travelRole ?? 'both',
  });
}

export async function sendVerificationEmail(user?: User | null): Promise<void> {
  const target = user ?? requireAuth().currentUser;
  if (!target) {
    throw new Error('Please sign in first to resend the verification email.');
  }
  await sendEmailVerification(target);
}

export async function refreshEmailVerified(): Promise<boolean> {
  const current = requireAuth().currentUser;
  if (!current) return false;
  await reload(current);
  return Boolean(requireAuth().currentUser?.emailVerified);
}

export async function requestPasswordReset(email: string) {
  await sendPasswordResetEmail(requireAuth(), email.trim());
}

export async function signOut() {
  await firebaseSignOut(requireAuth());
}
