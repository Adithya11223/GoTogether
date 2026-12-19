import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { auth, db, requireDb } from '@/config/firebase';
import { PrivateUserAccount, TravelRole, UserProfile, Vehicle } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';

const USERS_COLLECTION = 'users';
const PRIVATE_SUBCOLLECTION = 'private';
const PRIVATE_ACCOUNT_DOC = 'account';
const VEHICLES_COLLECTION = 'vehicles';

const PRIVATE_KEYS = new Set<keyof PrivateUserAccount>([
  'email',
  'phoneNumber',
  'trustedContacts',
  'liveTripSharingEnabled',
  'governmentIdDocURL',
  'driverLicenseDocURL',
  'appSettings',
]);

const PROTECTED_VERIFICATION_KEYS = new Set([
  'isVerified',
  'isGovernmentIdVerified',
  'isDriverLicenseVerified',
]);

/**
 * Generates a unique, human-friendly masked GoTogether ID (e.g. `GT-K8P4M2`)
 * using unambiguous alphanumeric characters.
 */
export function generatePrivateId(seed?: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  if (seed && seed.length >= 6) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    let code = '';
    let value = Math.abs(hash);
    for (let i = 0; i < 6; i++) {
      code += alphabet[value % alphabet.length];
      value = Math.floor(value / alphabet.length) || ((hash >>> (i * 4)) + i * 17);
      value = Math.abs(value);
    }
    return `GT-${code}`;
  }
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `GT-${code}`;
}

function getPrivateAccountRef(firestore: ReturnType<typeof requireDb>, uid: string) {
  return doc(firestore, USERS_COLLECTION, uid, PRIVATE_SUBCOLLECTION, PRIVATE_ACCOUNT_DOC);
}

/**
 * Reads a user profile. When reading the currently signed-in owner's own profile,
 * also merges their owner-only `users/{uid}/private/account` sub-doc.
 */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!db) return null;
  const publicSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
  if (!publicSnap.exists()) return null;

  const publicData = publicSnap.data() as Partial<UserProfile>;
  const isSelf = auth?.currentUser?.uid === uid;

  let privateData: PrivateUserAccount = {};
  if (isSelf) {
    try {
      const privateSnap = await getDoc(
        doc(db, USERS_COLLECTION, uid, PRIVATE_SUBCOLLECTION, PRIVATE_ACCOUNT_DOC)
      );
      if (privateSnap.exists()) {
        privateData = privateSnap.data() as PrivateUserAccount;
      }
    } catch {
      // Fall back gracefully to any legacy fields on users/{uid}
    }
  }

  return {
    ...(publicData as UserProfile),
    uid: publicData.uid ?? uid,
    privateId: publicData.privateId ?? generatePrivateId(uid),
    fullName: publicData.fullName ?? 'GoTogether Member',
    email: isSelf ? (privateData.email ?? publicData.email ?? '') : '',
    phoneNumber: isSelf ? (privateData.phoneNumber ?? publicData.phoneNumber) : undefined,
    trustedContacts: isSelf
      ? (privateData.trustedContacts ?? publicData.trustedContacts)
      : undefined,
    liveTripSharingEnabled: isSelf
      ? (privateData.liveTripSharingEnabled ?? publicData.liveTripSharingEnabled)
      : undefined,
    governmentIdDocURL: isSelf
      ? (privateData.governmentIdDocURL ?? publicData.governmentIdDocURL)
      : undefined,
    driverLicenseDocURL: isSelf
      ? (privateData.driverLicenseDocURL ?? publicData.driverLicenseDocURL)
      : undefined,
    appSettings: isSelf ? (privateData.appSettings ?? publicData.appSettings) : undefined,
    isVerified: Boolean(publicData.isVerified),
    isGovernmentIdVerified: Boolean(publicData.isGovernmentIdVerified),
    isDriverLicenseVerified: Boolean(publicData.isDriverLicenseVerified),
    rating: publicData.rating ?? null,
    ratingSum: publicData.ratingSum ?? 0,
    ratingCount: publicData.ratingCount ?? 0,
    totalRidesPublished: publicData.totalRidesPublished ?? 0,
    totalRidesCompleted: publicData.totalRidesCompleted ?? 0,
    totalBookingsCancelled: publicData.totalBookingsCancelled ?? 0,
    createdAt: publicData.createdAt ?? Date.now(),
    updatedAt: publicData.updatedAt ?? Date.now(),
  };
}

/**
 * Splits profile updates cleanly between public `users/{uid}` and owner-only
 * `users/{uid}/private/account`, while never allowing client writes to admin-only
 * verification flags.
 */
export async function updateUserProfile(
  uid: string,
  updates: Partial<Omit<UserProfile, 'uid' | 'createdAt'>>
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  const publicPatch: Record<string, unknown> = {};
  const privatePatch: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(updates)) {
    if (PROTECTED_VERIFICATION_KEYS.has(key)) continue;
    if (PRIVATE_KEYS.has(key as keyof PrivateUserAccount)) {
      privatePatch[key] = value;
    } else {
      publicPatch[key] = value;
    }
  }

  const tasks: Promise<unknown>[] = [];

  if (Object.keys(publicPatch).length > 0) {
    tasks.push(
      updateDoc(
        doc(firestore, USERS_COLLECTION, uid),
        stripUndefined({
          ...publicPatch,
          updatedAt: now,
        })
      )
    );
  }

  if (Object.keys(privatePatch).length > 0) {
    tasks.push(
      setDoc(
        getPrivateAccountRef(firestore, uid),
        stripUndefined({
          ...privatePatch,
          updatedAt: now,
        }),
        { merge: true }
      )
    );
  }

  await Promise.all(tasks);
}

/**
 * Ensures the signed-in user has both a public profile (`users/{uid}`) with a `privateId`
 * and a private owner-only account doc (`users/{uid}/private/account`).
 * Safe to call on every sign-in / session restore.
 */
export async function ensureUserProfile(
  firebaseUser: User,
  defaults?: { fullName?: string; phoneNumber?: string; travelRole?: TravelRole }
): Promise<UserProfile> {
  const firestore = requireDb();
  const publicRef = doc(firestore, USERS_COLLECTION, firebaseUser.uid);
  const privateRef = getPrivateAccountRef(firestore, firebaseUser.uid);
  const now = Date.now();

  const publicSnap = await getDoc(publicRef);

  if (!publicSnap.exists()) {
    const privateId = generatePrivateId(firebaseUser.uid);
    const fullName =
      defaults?.fullName?.trim() || firebaseUser.displayName?.trim() || 'GoTogether Member';
    const email = (firebaseUser.email || '').trim().toLowerCase();
    const phoneNumber = defaults?.phoneNumber?.trim() || undefined;

    const publicDoc = stripUndefined({
      uid: firebaseUser.uid,
      privateId,
      fullName,
      photoURL: firebaseUser.photoURL || undefined,
      travelRole: defaults?.travelRole ?? 'both',
      isVerified: false,
      isGovernmentIdVerified: false,
      isDriverLicenseVerified: false,
      ratingSum: 0,
      ratingCount: 0,
      rating: null,
      totalRidesPublished: 0,
      totalRidesCompleted: 0,
      totalBookingsCancelled: 0,
      createdAt: now,
      updatedAt: now,
    });

    const privateDoc = stripUndefined({
      email,
      phoneNumber,
      updatedAt: now,
    });

    await Promise.all([setDoc(publicRef, publicDoc), setDoc(privateRef, privateDoc, { merge: true })]);

    return {
      ...publicDoc,
      email,
      phoneNumber,
    } as UserProfile;
  }

  // Backfill privateId or migrate private email/phone if missing on legacy docs
  const existingPublic = publicSnap.data() as Partial<UserProfile>;
  if (!existingPublic.privateId) {
    await updateDoc(publicRef, {
      privateId: generatePrivateId(firebaseUser.uid),
      updatedAt: now,
    });
  }

  const privateSnap = await getDoc(privateRef);
  if (!privateSnap.exists()) {
    const email = (existingPublic.email || firebaseUser.email || '').trim().toLowerCase();
    const phoneNumber = existingPublic.phoneNumber || undefined;
    await setDoc(
      privateRef,
      stripUndefined({
        email,
        phoneNumber,
        trustedContacts: existingPublic.trustedContacts,
        liveTripSharingEnabled: existingPublic.liveTripSharingEnabled,
        governmentIdDocURL: existingPublic.governmentIdDocURL,
        driverLicenseDocURL: existingPublic.driverLicenseDocURL,
        appSettings: existingPublic.appSettings,
        updatedAt: now,
      }),
      { merge: true }
    );
  }

  const merged = await getUserProfile(firebaseUser.uid);
  return merged as UserProfile;
}

export async function getUserVehicles(ownerId: string): Promise<Vehicle[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(collection(db, VEHICLES_COLLECTION), where('ownerId', '==', ownerId))
  );
  return snapshot.docs.map((item) => item.data() as Vehicle);
}

export async function addVehicle(input: Omit<Vehicle, 'id' | 'createdAt'>): Promise<Vehicle> {
  const firestore = requireDb();
  const ref = doc(collection(firestore, VEHICLES_COLLECTION));
  const vehicle: Vehicle = {
    ...input,
    id: ref.id,
    createdAt: Date.now(),
  };
  await setDoc(ref, stripUndefined(vehicle));
  return vehicle;
}

export async function deleteVehicle(vehicleId: string): Promise<void> {
  const firestore = requireDb();
  const vehicleRef = doc(firestore, VEHICLES_COLLECTION, vehicleId);
  const snap = await getDoc(vehicleRef);
  if (snap.exists()) {
    const vehicle = snap.data() as Vehicle;
    if (vehicle.activeRideId) {
      throw new Error(
        'This vehicle is currently assigned to an active ride. Complete or cancel that ride first.'
      );
    }
  }
  await deleteDoc(vehicleRef);
}
