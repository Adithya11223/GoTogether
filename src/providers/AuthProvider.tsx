import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from 'firebase/auth';
import { Href, router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { isFirebaseConfigured } from '@/config/firebase';
import { subscribeToAuthChanges } from '@/services/auth';
import { createNotification } from '@/services/notifications';
import { showLocalBannerNotification } from '@/services/push-notifications';
import {
  ensureUserProfile,
  getUserProfile,
  subscribeToUserProfile,
} from '@/services/users';
import { UserProfile } from '@/types/models';
import { hapticSuccess } from '@/utils/haptics';
import { clearUserPhotoCache, setCachedUserPhoto } from '@/utils/user-photo-cache';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isGuest: boolean;
  isBlocked: boolean;
  isFirebaseConfigured: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  refreshProfile: () => Promise<void>;
}

type VerificationMilestone = 'none' | 'id_only' | 'dl_only' | 'full_verified';

function getVerificationMilestone(p: UserProfile | null): VerificationMilestone {
  if (!p) return 'none';
  const hasId = Boolean(p.isGovernmentIdVerified);
  const hasDl = Boolean(p.isDriverLicenseVerified);
  if (hasId && hasDl) return 'full_verified';
  if (hasId) return 'id_only';
  if (hasDl) return 'dl_only';
  return 'none';
}

function getMilestoneKey(uid: string): string {
  return `@gotogether/verification_notified_v1_${uid}`;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  isLoading: true,
  isGuest: false,
  isBlocked: false,
  isFirebaseConfigured,
  enterGuestMode: () => {},
  exitGuestMode: () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const handlingMilestoneRef = useRef<Set<string>>(new Set());
  const prevSuspendedRef = useRef<boolean>(false);

  const loadProfile = useCallback(async (uid: string) => {
    try {
      const nextProfile = await getUserProfile(uid);
      setProfile(nextProfile);
      if (nextProfile) {
        setCachedUserPhoto(uid, nextProfile.photoURL ?? null);
      }
    } catch (error) {
      console.warn('Failed to load user profile:', error);
      setProfile(null);
    }
  }, []);

  // Automatically notify user (in-app + Notification Center + OS push banner)
  // the moment their Aadhaar ID and/or Driving License gets verified.
  const maybeNotifyVerification = useCallback(async (uid: string, nextProfile: UserProfile) => {
    const milestone = getVerificationMilestone(nextProfile);
    if (milestone === 'none') return;

    const dedupeToken = `${uid}:${milestone}`;
    if (handlingMilestoneRef.current.has(dedupeToken)) return;
    handlingMilestoneRef.current.add(dedupeToken);

    try {
      const storageKey = getMilestoneKey(uid);
      const raw = await AsyncStorage.getItem(storageKey);
      const notified: Record<string, boolean> = raw ? JSON.parse(raw) : {};
      if (notified[milestone]) return;

      // Save flag before firing so concurrent snapshots never duplicate
      notified[milestone] = true;
      await AsyncStorage.setItem(storageKey, JSON.stringify(notified));

      const isFull = milestone === 'full_verified';
      const title = isFull
        ? 'Profile Verified!'
        : milestone === 'id_only'
          ? 'Aadhaar ID Verified!'
          : 'Driving License Verified!';
      const body = isFull
        ? 'Your profile is verified! You can now add a vehicle and pool your car or bike on GoTogether.'
        : milestone === 'id_only'
          ? 'One step left — verify your Driving License to add a vehicle and pool your car or bike.'
          : 'One step left — verify your Aadhaar ID to add a vehicle and pool your car or bike.';
      const targetRoute = isFull ? '/(tabs)/publish' : '/verification-status';

      const created = await createNotification({
        userId: uid,
        category: 'alerts',
        type: 'profile_verified',
        title,
        body,
        targetRoute,
      }).catch(() => null);

      // Show instant OS notification banner (status bar / lock screen) too
      await showLocalBannerNotification(
        created ?? {
          id: `verify-${uid}-${milestone}`,
          userId: uid,
          category: 'alerts',
          type: 'profile_verified',
          title,
          body,
          targetRoute,
          isRead: false,
          createdAt: Date.now(),
        }
      ).catch(() => {});

      hapticSuccess();
      Alert.alert(
        title,
        body,
        isFull
          ? [
              { text: 'Later', style: 'cancel' },
              { text: 'Start Pooling', onPress: () => router.push('/(tabs)/publish') },
            ]
          : [
              { text: 'Later', style: 'cancel' },
              { text: 'Verify Next', onPress: () => router.push('/verification-status') },
            ]
      );
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubscribeAuth = subscribeToAuthChanges(async (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setUser(firebaseUser);
      if (firebaseUser) {
        setIsGuest(false);
        try {
          const ensured = await ensureUserProfile(firebaseUser);
          setProfile(ensured);
          setCachedUserPhoto(firebaseUser.uid, ensured.photoURL ?? null);
          if (ensured.isSuspended) {
            prevSuspendedRef.current = true;
            router.replace('/account-blocked' as Href);
          } else {
            prevSuspendedRef.current = false;
            maybeNotifyVerification(firebaseUser.uid, ensured).catch(() => {});
          }
        } catch (error) {
          console.warn('Failed to ensure user profile:', error);
          await loadProfile(firebaseUser.uid);
        }

        // Live subscription so admin approvals unlock pooling AND admin blocks force-logout immediately
        unsubProfile = subscribeToUserProfile(firebaseUser.uid, (liveProfile) => {
          if (!liveProfile) return;
          setProfile(liveProfile);
          setCachedUserPhoto(firebaseUser.uid, liveProfile.photoURL ?? null);

          const wasSuspended = prevSuspendedRef.current;
          const nowSuspended = Boolean(liveProfile.isSuspended);
          prevSuspendedRef.current = nowSuspended;

          if (nowSuspended && !wasSuspended) {
            router.replace('/account-blocked' as Href);
            return;
          }
          if (!nowSuspended && wasSuspended) {
            Alert.alert(
              'Account Unblocked!',
              'You are unblocked and can use GoTogether now. Please use the app responsibly to keep your account safe from a permanent ban.'
            );
            router.replace('/(tabs)');
            return;
          }
          if (!nowSuspended) {
            maybeNotifyVerification(firebaseUser.uid, liveProfile).catch(() => {});
          }
        });
      } else {
        handlingMilestoneRef.current.clear();
        prevSuspendedRef.current = false;
        setProfile(null);
        clearUserPhotoCache();
      }
      setIsLoading(false);
    });

    return () => {
      if (unsubProfile) unsubProfile();
      unsubscribeAuth();
    };
  }, [loadProfile, maybeNotifyVerification]);

  const enterGuestMode = useCallback(() => setIsGuest(true), []);
  const exitGuestMode = useCallback(() => setIsGuest(false), []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfile(user.uid);
  }, [user, loadProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isLoading,
        isGuest,
        isBlocked: Boolean(profile?.isSuspended),
        isFirebaseConfigured,
        enterGuestMode,
        exitGuestMode,
        refreshProfile,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
