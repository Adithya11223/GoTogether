import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { auth, db, requireDb } from '@/config/firebase';
import { PrivateUserAccount, TravelRole, UserProfile, Vehicle } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { secureRandomToken } from '@/utils/crypto';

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
  return `GT-${secureRandomToken(6, alphabet)}`;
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
    isSuspended: Boolean((publicData as { isSuspended?: boolean }).isSuspended),
    suspendedReason: (publicData as { suspendedReason?: string }).suspendedReason || undefined,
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
 * Subscribes in real time to a user's profile (`users/{uid}`), merging owner-only
 * `users/{uid}/private/account` when reading the signed-in user's own profile.
 * Immediately reflects admin verification approvals (Aadhaar / DL) without restarting.
 */
export function subscribeToUserProfile(
  uid: string,
  onChange: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  if (!db) {
    onChange(null);
    return () => {};
  }

  let latestPublic: Partial<UserProfile> | null = null;
  let latestPrivate: PrivateUserAccount = {};
  const isSelf = auth?.currentUser?.uid === uid;

  const emit = () => {
    if (!latestPublic) {
      onChange(null);
      return;
    }
    const pub = latestPublic;
    const priv = latestPrivate;
    onChange({
      ...(pub as UserProfile),
      uid: pub.uid ?? uid,
      privateId: pub.privateId ?? generatePrivateId(uid),
      fullName: pub.fullName ?? 'GoTogether Member',
      email: isSelf ? (priv.email ?? pub.email ?? '') : '',
      phoneNumber: isSelf ? (priv.phoneNumber ?? pub.phoneNumber) : undefined,
      trustedContacts: isSelf ? (priv.trustedContacts ?? pub.trustedContacts) : undefined,
      liveTripSharingEnabled: isSelf
        ? (priv.liveTripSharingEnabled ?? pub.liveTripSharingEnabled)
        : undefined,
      governmentIdDocURL: isSelf
        ? (priv.governmentIdDocURL ?? pub.governmentIdDocURL)
        : undefined,
      driverLicenseDocURL: isSelf
        ? (priv.driverLicenseDocURL ?? pub.driverLicenseDocURL)
        : undefined,
      appSettings: isSelf ? (priv.appSettings ?? pub.appSettings) : undefined,
      isVerified: Boolean(pub.isVerified),
      isGovernmentIdVerified: Boolean(pub.isGovernmentIdVerified),
      isDriverLicenseVerified: Boolean(pub.isDriverLicenseVerified),
      isSuspended: Boolean(pub.isSuspended),
      suspendedReason: pub.suspendedReason || undefined,
      rating: pub.rating ?? null,
      ratingSum: pub.ratingSum ?? 0,
      ratingCount: pub.ratingCount ?? 0,
      totalRidesPublished: pub.totalRidesPublished ?? 0,
      totalRidesCompleted: pub.totalRidesCompleted ?? 0,
      totalBookingsCancelled: pub.totalBookingsCancelled ?? 0,
      createdAt: pub.createdAt ?? Date.now(),
      updatedAt: pub.updatedAt ?? Date.now(),
    });
  };

  const unsubPublic = onSnapshot(
    doc(db, USERS_COLLECTION, uid),
    (snap) => {
      latestPublic = snap.exists() ? (snap.data() as Partial<UserProfile>) : null;
      emit();
    },
    (err) => onError?.(err)
  );

  let unsubPrivate = () => {};
  if (isSelf) {
    unsubPrivate = onSnapshot(
      doc(db, USERS_COLLECTION, uid, PRIVATE_SUBCOLLECTION, PRIVATE_ACCOUNT_DOC),
      (snap) => {
        latestPrivate = snap.exists() ? (snap.data() as PrivateUserAccount) : {};
        if (latestPublic) emit();
      },
      () => {
        // Non-fatal if private sub-doc does not exist yet
      }
    );
  }

  return () => {
    unsubPublic();
    unsubPrivate();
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

  // Scrub any legacy private PII fields from public users/{uid} once migrated safely
  const legacyScrub: Record<string, unknown> = {};
  for (const key of PRIVATE_KEYS) {
    if (key in existingPublic) {
      legacyScrub[key] = deleteField();
    }
  }
  if (Object.keys(legacyScrub).length > 0) {
    await updateDoc(publicRef, { ...legacyScrub, updatedAt: now }).catch(() => {});
  }

  const merged = await getUserProfile(firebaseUser.uid);
  return merged as UserProfile;
}

export async function getVehicleById(vehicleId: string): Promise<Vehicle | null> {
  if (!db || !vehicleId) return null;
  const snap = await getDoc(doc(db, VEHICLES_COLLECTION, vehicleId));
  return snap.exists() ? (snap.data() as Vehicle) : null;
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

  // Only Aadhaar/Govt ID AND Driving License verified members can register vehicles
  const ownerSnap = await getDoc(doc(firestore, USERS_COLLECTION, input.ownerId));
  const ownerData = ownerSnap.exists()
    ? (ownerSnap.data() as {
        isGovernmentIdVerified?: boolean;
        isDriverLicenseVerified?: boolean;
      })
    : {};
  const hasGovId = Boolean(ownerData.isGovernmentIdVerified);
  const hasDl = Boolean(ownerData.isDriverLicenseVerified);
  if (!hasGovId || !hasDl) {
    const missing = [!hasGovId ? 'Government ID (Aadhaar)' : null, !hasDl ? 'Driving License' : null]
      .filter(Boolean)
      .join(' and ');
    throw new Error(
      `Verify your ${missing} before adding a vehicle. Passengers booking seats do not need verification.`
    );
  }

  const ref = doc(collection(firestore, VEHICLES_COLLECTION));
  const vehicle: Vehicle = {
    ...input,
    id: ref.id,
    createdAt: Date.now(),
  };
  await setDoc(ref, stripUndefined(vehicle));
  return vehicle;
}

export async function updateVehicle(
  vehicleId: string,
  patch: Partial<Omit<Vehicle, 'id' | 'ownerId' | 'createdAt'>>
): Promise<Vehicle> {
  const firestore = requireDb();
  const vehicleRef = doc(firestore, VEHICLES_COLLECTION, vehicleId);
  const existingSnap = await getDoc(vehicleRef);
  if (!existingSnap.exists()) {
    throw new Error('Vehicle not found.');
  }
  const existing = existingSnap.data() as Vehicle;
  const cleanPatch = stripUndefined(patch);
  await updateDoc(vehicleRef, cleanPatch);
  const updated: Vehicle = { ...existing, ...cleanPatch };

  // Keep active ride cover photo & vehicle details in sync immediately
  if (existing.activeRideId) {
    updateDoc(
      doc(firestore, 'rides', existing.activeRideId),
      stripUndefined({
        vehicleSnapshot: {
          make: updated.make,
          model: updated.model,
          color: updated.color,
          plateNumber: updated.plateNumber,
          photoURL: updated.photoURL,
          extraHelmetProvided: updated.extraHelmetProvided,
        },
        updatedAt: Date.now(),
      })
    ).catch(() => {});
  }

  return updated;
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

/**
 * Best-effort background sync so a newly uploaded profile photo propagates to
 * existing rides (including signed-out Explore views), bookings, co-traveller
 * rosters, and chat conversations belonging to this user.
 */
export async function syncUserPhotoAcrossApp(uid: string, photoURL: string): Promise<void> {
  if (!db || !uid || !photoURL) return;
  const now = Date.now();
  const tasks: Promise<unknown>[] = [];

  // 1) Rides where user is the driver
  try {
    const ridesSnap = await getDocs(query(collection(db, 'rides'), where('driverId', '==', uid)));
    for (const d of ridesSnap.docs) {
      tasks.push(
        updateDoc(d.ref, {
          'driverSnapshot.photoURL': photoURL,
          updatedAt: now,
        }).catch(() => {})
      );
    }
  } catch {
    // Non-fatal
  }

  // 2) Bookings where user is the driver (sync rideSnapshot.driverPhotoURL)
  try {
    const driverBookings = await getDocs(
      query(collection(db, 'bookings'), where('driverId', '==', uid))
    );
    for (const d of driverBookings.docs) {
      tasks.push(
        updateDoc(d.ref, {
          'rideSnapshot.driverPhotoURL': photoURL,
          updatedAt: now,
        }).catch(() => {})
      );
    }
  } catch {
    // Non-fatal
  }

  // 3) Bookings where user is the passenger + matching public coTravellers entries
  try {
    const passengerBookings = await getDocs(
      query(collection(db, 'bookings'), where('passengerId', '==', uid))
    );
    for (const d of passengerBookings.docs) {
      const booking = d.data() as { rideId?: string };
      tasks.push(
        updateDoc(d.ref, {
          'passengerSnapshot.photoURL': photoURL,
          updatedAt: now,
        }).catch(() => {})
      );
      if (booking.rideId) {
        tasks.push(
          updateDoc(doc(db, 'rides', booking.rideId, 'coTravellers', d.id), {
            photoURL,
          }).catch(() => {})
        );
      }
    }
  } catch {
    // Non-fatal
  }

  // 4) Chat conversations where user is a participant
  try {
    const convSnap = await getDocs(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid))
    );
    for (const d of convSnap.docs) {
      tasks.push(
        updateDoc(d.ref, {
          [`participants.${uid}.photoURL`]: photoURL,
        }).catch(() => {})
      );
    }
  } catch {
    // Non-fatal
  }

  await Promise.all(tasks);
}
