import * as Location from 'expo-location';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Platform, Share } from 'react-native';

import { db, requireDb } from '@/config/firebase';
import { ensurePermission } from '@/services/permissions';
import type { LiveTripShare, Ride } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';

const LIVE_TRIPS_COLLECTION = 'liveTrips';
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours max safety expiry

function generateShareToken(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const length = 24;
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint8Array(length);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, (n) => alphabet[n % alphabet.length]).join('');
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function buildLiveTrackUrl(token: string): string {
  const configured = (process.env.EXPO_PUBLIC_APP_URL?.trim() || '').replace(/\/+$/, '');
  if (configured) {
    return `${configured}/track/${token}`;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/track/${token}`;
  }
  return `gotogether://track/${token}`;
}

export function buildOsmPinUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=15/${latitude.toFixed(6)}/${longitude.toFixed(6)}`;
}

/**
 * Fetches an active share token owned by this user for the given ride (if one already exists).
 */
export async function getActiveLiveTripShare(
  rideId: string,
  ownerId: string
): Promise<LiveTripShare | null> {
  if (!db || !rideId || !ownerId) return null;
  try {
    const snap = await getDocs(
      query(collection(db, LIVE_TRIPS_COLLECTION), where('ownerId', '==', ownerId))
    );
    const now = Date.now();
    const matches = snap.docs
      .map((d) => d.data() as LiveTripShare)
      .filter((t) => t.rideId === rideId && t.status === 'active' && t.expiresAt > now)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return matches[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Starts (or reuses) a live trip share link for the given ride using current GPS.
 */
export async function startLiveTripShare(params: {
  ride: Ride;
  ownerId: string;
  ownerName: string;
  ownerRole: 'driver' | 'passenger';
  bookingId?: string;
}): Promise<LiveTripShare> {
  const firestore = requireDb();

  const existing = await getActiveLiveTripShare(params.ride.id, params.ownerId);
  if (existing) {
    return existing;
  }

  let latitude = params.ride.origin.latitude;
  let longitude = params.ride.origin.longitude;
  const hasLoc = await ensurePermission('location', { silent: false });
  if (hasLoc) {
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      latitude = pos.coords.latitude;
      longitude = pos.coords.longitude;
    } catch {
      // Fall back to origin coordinates if GPS lock is temporarily unavailable
    }
  }

  const now = Date.now();
  const token = generateShareToken();
  const estimatedEnd = params.ride.estimatedArrivalTime ?? params.ride.departureTime + 6 * 3600 * 1000;
  const shareDoc: LiveTripShare = {
    token,
    rideId: params.ride.id,
    bookingId: params.bookingId,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    ownerRole: params.ownerRole,
    driverName: params.ride.driverSnapshot.fullName,
    originCity: params.ride.origin.city,
    destinationCity: params.ride.destination.city,
    origin: params.ride.origin,
    destination: params.ride.destination,
    routePolyline: params.ride.routePolyline,
    vehicleType: params.ride.vehicleType,
    vehicleLabel: `${params.ride.vehicleSnapshot.make} ${params.ride.vehicleSnapshot.model}`.trim(),
    plateNumber: params.ride.vehicleSnapshot.plateNumber,
    latitude,
    longitude,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    expiresAt: Math.max(estimatedEnd + 6 * 3600 * 1000, now + DEFAULT_TTL_MS),
  };

  await setDoc(doc(firestore, LIVE_TRIPS_COLLECTION, token), stripUndefined(shareDoc));
  return shareDoc;
}

/**
 * Publishes the user's current foreground GPS position to an active share link.
 */
export async function pushLiveTripLocation(token: string): Promise<{ latitude: number; longitude: number } | null> {
  if (!db || !token) return null;
  try {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const latitude = pos.coords.latitude;
    const longitude = pos.coords.longitude;
    await updateDoc(doc(db, LIVE_TRIPS_COLLECTION, token), {
      latitude,
      longitude,
      updatedAt: Date.now(),
    });
    return { latitude, longitude };
  } catch {
    return null;
  }
}

/**
 * Stops/expires a live trip tracking link immediately.
 */
export async function stopLiveTripShare(
  token: string,
  reason: 'ended' | 'cancelled' = 'ended'
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, LIVE_TRIPS_COLLECTION, token), {
    status: reason,
    updatedAt: Date.now(),
  });
}

/**
 * Closes all live share tokens owned by this user for a ride (called when ride ends/cancels).
 */
export async function stopRideLiveShares(
  rideId: string,
  ownerId: string,
  reason: 'ended' | 'cancelled' = 'ended'
): Promise<void> {
  if (!db || !rideId || !ownerId) return;
  try {
    const snap = await getDocs(
      query(collection(db, LIVE_TRIPS_COLLECTION), where('ownerId', '==', ownerId))
    );
    const activeDocs = snap.docs
      .map((d) => d.data() as LiveTripShare)
      .filter((t) => t.rideId === rideId && t.status === 'active');

    await Promise.all(
      activeDocs.map((t) =>
        updateDoc(doc(requireDb(), LIVE_TRIPS_COLLECTION, t.token), {
          status: reason,
          updatedAt: Date.now(),
        })
      )
    );
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Public real-time subscription used by `/track/[token]` (works without signing in).
 */
export function subscribeToLiveTrip(
  token: string,
  onChange: (share: LiveTripShare | null) => void,
  onError?: (err: Error) => void
) {
  if (!db || !token) {
    onChange(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, LIVE_TRIPS_COLLECTION, token),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as LiveTripShare) : null);
    },
    (err) => onError?.(err)
  );
}

/**
 * Opens native Share sheet (WhatsApp / SMS / etc.) with the live tracking link & current map pin.
 */
export async function shareLiveTripLink(share: LiveTripShare): Promise<void> {
  const trackUrl = buildLiveTrackUrl(share.token);
  const osmUrl = buildOsmPinUrl(share.latitude, share.longitude);
  const message = [
    `I'm travelling on GoTogether: ${share.originCity} → ${share.destinationCity}`,
    `Vehicle: ${share.vehicleLabel} (${share.plateNumber}) • Host: ${share.driverName}`,
    `Live tracking link: ${trackUrl}`,
    `Current map pin: ${osmUrl}`,
  ].join('\n');

  await Share.share({ message });
}
