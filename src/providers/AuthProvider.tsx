import { User } from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { isFirebaseConfigured } from '@/config/firebase';
import { subscribeToAuthChanges } from '@/services/auth';
import { ensureUserProfile, getUserProfile } from '@/services/users';
import { UserProfile } from '@/types/models';
import { clearUserPhotoCache, setCachedUserPhoto } from '@/utils/user-photo-cache';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isGuest: boolean;
  isFirebaseConfigured: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  isLoading: true,
  isGuest: false,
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

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges(async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setIsGuest(false);
        try {
          const ensured = await ensureUserProfile(firebaseUser);
          setProfile(ensured);
          setCachedUserPhoto(firebaseUser.uid, ensured.photoURL ?? null);
        } catch (error) {
          console.warn('Failed to ensure user profile:', error);
          await loadProfile(firebaseUser.uid);
        }
      } else {
        setProfile(null);
        clearUserPhotoCache();
      }
      setIsLoading(false);
    });

    return unsubscribe;
  }, [loadProfile]);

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
