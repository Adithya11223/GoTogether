import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  startAfter,
  updateDoc,
  where,
  QueryConstraint,
} from 'firebase/firestore';

import { auth, db, requireDb } from '@/config/firebase';
import { closeRideConversations } from '@/services/chat';
import { stopRideLiveShares } from '@/services/live-tracking';
import { calculateInsertionDetour, getRouteMetrics } from '@/services/location-search';
import { createNotification } from '@/services/notifications';
import { Booking, CoTraveller, Ride, RideSearchFilters } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { secureRandomInt } from '@/utils/crypto';
import {
  computeGeohash,
  computeRouteCorridorGeohashes,
  computeSearchGeohashes,
  decodePolyline,
  DEFAULT_MAX_DETOUR_SEC,
  matchRideToSearch,
  RankedRide,
  runThreeStageRideMatching,
  validatePublishRideRules,
} from '@/utils/ride-matching';

const RIDES_COLLECTION = 'rides';
const BOOKINGS_COLLECTION = 'bookings';
const VEHICLES_COLLECTION = 'vehicles';
const CO_TRAVELLERS_SUBCOLLECTION = 'coTravellers';
const USERS_COLLECTION = 'users';

/**
 * Reads the public-safe passenger roster for a ride (`rides/{rideId}/coTravellers`).
 * Never exposes boarding OTPs, phone numbers, emails, or prices.
 */
export async function getRideCoTravellers(rideId: string): Promise<CoTraveller[]> {
  if (!db) return [];
  try {
    const snapshot = await getDocs(
      collection(db, RIDES_COLLECTION, rideId, CO_TRAVELLERS_SUBCOLLECTION)
    );
    return snapshot.docs.map((item) => item.data() as CoTraveller);
  } catch {
    return [];
  }
}

export interface RideSeatLookup {
  rideId: string;
  driverId: string;
  vehicleType: Ride['vehicleType'];
  totalSeatingCapacity?: number;
  seatStyle?: 'captain' | 'bench';
  drivingSide?: 'rhd' | 'lhd';
  /** Maps passengerId -> assigned seat labels (e.g. `['A1']` or `['B1', 'B2']`). */
  seatsByPassenger: Record<string, string[]>;
}

/**
 * Loads seating layout metadata + passenger-to-seat assignments for chat badges.
 * Uses the public-safe `coTravellers` subcollection; if the viewer is the driver,
 * also checks closed/completed `bookings` so past-trip chats retain seat positions.
 */
export async function getRideSeatLookup(
  rideId: string,
  viewerUid?: string
): Promise<RideSeatLookup | null> {
  const ride = await getRideById(rideId).catch(() => null);
  if (!ride) return null;

  const seatsByPassenger: Record<string, string[]> = {};
  const coTravellers = await getRideCoTravellers(rideId);
  for (const t of coTravellers) {
    if (t.status !== 'confirmed') continue;
    if (t.seatLabels && t.seatLabels.length > 0) {
      seatsByPassenger[t.passengerId] = t.seatLabels;
    } else if (ride.vehicleType === 'bike') {
      seatsByPassenger[t.passengerId] = ['Pillion'];
    }
  }

  if (viewerUid && ride.driverId === viewerUid) {
    const bookings = await getRideBookings(rideId, viewerUid, { includeClosed: true }).catch(
      () => []
    );
    for (const b of bookings) {
      if (b.status !== 'confirmed' && b.status !== 'completed') continue;
      if (seatsByPassenger[b.passengerId]?.length) continue;
      if (b.seatLabels && b.seatLabels.length > 0) {
        seatsByPassenger[b.passengerId] = b.seatLabels;
      } else if (ride.vehicleType === 'bike') {
        seatsByPassenger[b.passengerId] = ['Pillion'];
      }
    }
  }

  return {
    rideId: ride.id,
    driverId: ride.driverId,
    vehicleType: ride.vehicleType,
    totalSeatingCapacity: ride.totalSeatingCapacity,
    seatStyle: ride.seatStyle,
    drivingSide: ride.drivingSide,
    seatsByPassenger,
  };
}

/**
 * Fetches confirmed/pending booking intervals for a ride (Stage 2 segment seat check)
 * directly from the public-safe `coTravellers` subcollection — zero OTP exposure!
 */
async function getRideIntervalBookings(rideId: string) {
  if (!db) return [];
  const roster = await getRideCoTravellers(rideId);
  return roster
    .filter((entry) => entry.status === 'confirmed' || entry.status === 'pending')
    .map((entry) => ({
      pickupPos: entry.pickupPos,
      dropPos: entry.dropPos,
      seatsBooked: entry.seatsBooked,
      status: entry.status,
    }));
}

/**
 * Queries Firestore candidate rides and runs the full 3-stage GoTogether matching pipeline:
 *  - Stage 1: Corridor pre-filter + direction check (`pickupPos < dropPos`), top 25
 *  - Stage 2: Exact sweep-line interval seat availability (`[pickupPos, dropPos)`)
 *  - Stage 3: Parallel OSRM 4-point insertion detour + exact weighted 0–100 ranking
 */
export async function searchRankedRides(filters: RideSearchFilters = {}): Promise<RankedRide[]> {
  if (!db) return [];

  const usingCoordinates = Boolean(filters.originPoint || filters.destinationPoint);
  const byId = new Map<string, Ride>();

  // Fast indexed corridor geohash query (matches intermediate towns along a highway!)
  if (filters.originPoint) {
    try {
      const searchCells = computeSearchGeohashes(filters.originPoint, 4).slice(0, 10);
      if (searchCells.length > 0) {
        const corridorConstraints: QueryConstraint[] = [
          where('status', '==', 'active'),
          where('routeCorridorGeohashes', 'array-contains-any', searchCells),
        ];
        if (filters.departureDateStart !== undefined) {
          corridorConstraints.push(where('departureTime', '>=', filters.departureDateStart));
        }
        if (filters.departureDateEnd !== undefined) {
          corridorConstraints.push(where('departureTime', '<=', filters.departureDateEnd));
        }
        corridorConstraints.push(orderBy('departureTime', 'asc'), limit(60));
        const corridorSnap = await getDocs(
          query(collection(db, RIDES_COLLECTION), ...corridorConstraints)
        );
        for (const item of corridorSnap.docs) {
          const ride = item.data() as Ride;
          byId.set(ride.id, ride);
        }
      }
    } catch {
      // Fallback query below handles index-building or legacy environments seamlessly
    }
  }

  // Primary date/status query (covers exact-city search & legacy rides without corridor geohashes)
  const constraints: QueryConstraint[] = [where('status', '==', 'active')];

  if (filters.vehicleType && filters.vehicleType !== 'all') {
    constraints.push(where('vehicleType', '==', filters.vehicleType));
  }

  // Only restrict by exact city string when coordinate-based matching is unavailable
  if (!usingCoordinates) {
    if (filters.originCity) {
      constraints.push(where('origin.city', '==', filters.originCity.trim()));
    }
    if (filters.destinationCity) {
      constraints.push(where('destination.city', '==', filters.destinationCity.trim()));
    }
  }

  if (filters.departureDateStart !== undefined) {
    constraints.push(where('departureTime', '>=', filters.departureDateStart));
  }

  if (filters.departureDateEnd !== undefined) {
    constraints.push(where('departureTime', '<=', filters.departureDateEnd));
  }

  constraints.push(orderBy('departureTime', 'asc'), limit(byId.size > 0 ? 40 : 100));

  const snapshot = await getDocs(query(collection(db, RIDES_COLLECTION), ...constraints));
  for (const item of snapshot.docs) {
    const ride = item.data() as Ride;
    if (!byId.has(ride.id)) {
      byId.set(ride.id, ride);
    }
  }

  const candidates = Array.from(byId.values());

  return runThreeStageRideMatching(candidates, filters, {
    maxCorridorMeters: filters.maxCorridorMeters,
    getBookingsForRide: getRideIntervalBookings,
    calculateInsertionDetour: ({ origin, pickup, drop, destination, originalDurationSec }) =>
      calculateInsertionDetour(origin, pickup, drop, destination, originalDurationSec),
  });
}

/**
 * Cursor-paginated active ride feed for scalable Explore / "See all" browsing.
 */
export async function listActiveRidesPage(params: {
  pageSize?: number;
  lastDepartureTime?: number;
} = {}): Promise<{ rides: Ride[]; nextCursor: number | null; hasMore: boolean }> {
  if (!db) return { rides: [], nextCursor: null, hasMore: false };
  const pageSize = params.pageSize ?? 25;
  const constraints: QueryConstraint[] = [
    where('status', '==', 'active'),
    orderBy('departureTime', 'asc'),
  ];
  if (params.lastDepartureTime !== undefined) {
    constraints.push(startAfter(params.lastDepartureTime));
  }
  constraints.push(limit(pageSize + 1));

  const snapshot = await getDocs(query(collection(db, RIDES_COLLECTION), ...constraints));
  const all = snapshot.docs.map((item) => item.data() as Ride);
  const hasMore = all.length > pageSize;
  const rides = hasMore ? all.slice(0, pageSize) : all;
  const nextCursor = hasMore && rides.length > 0 ? rides[rides.length - 1].departureTime : null;
  return { rides, nextCursor, hasMore };
}

export async function searchRides(filters: RideSearchFilters = {}): Promise<Ride[]> {
  const ranked = await searchRankedRides(filters);
  return ranked.map((entry) => entry.ride);
}

export interface PopularRouteSummary {
  originCity: string;
  destinationCity: string;
  minPrice: number;
  distanceKm?: number;
  rideCount: number;
  hasCar: boolean;
  hasBike: boolean;
  /** First uploaded vehicle photo URL on this route (falls back to default car/bike image in UI) */
  photoURL?: string;
}

export async function getActiveRoutesSummary(maxRoutes = 6): Promise<PopularRouteSummary[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(collection(db, RIDES_COLLECTION), where('status', '==', 'active'), limit(50))
  );
  const grouped = new Map<string, PopularRouteSummary>();
  for (const docSnap of snapshot.docs) {
    const ride = docSnap.data() as Ride;
    const key = `${ride.origin.city.toLowerCase()}__${ride.destination.city.toLowerCase()}`;
    const existing = grouped.get(key);
    const ridePhoto = ride.vehicleSnapshot?.photoURL?.trim() || undefined;
    if (!existing) {
      grouped.set(key, {
        originCity: ride.origin.city,
        destinationCity: ride.destination.city,
        minPrice: ride.pricePerSeat,
        distanceKm: ride.estimatedDistanceKm,
        rideCount: 1,
        hasCar: ride.vehicleType === 'car',
        hasBike: ride.vehicleType === 'bike',
        photoURL: ridePhoto,
      });
    } else {
      existing.minPrice = Math.min(existing.minPrice, ride.pricePerSeat);
      existing.rideCount += 1;
      existing.hasCar = existing.hasCar || ride.vehicleType === 'car';
      existing.hasBike = existing.hasBike || ride.vehicleType === 'bike';
      if (!existing.distanceKm && ride.estimatedDistanceKm) {
        existing.distanceKm = ride.estimatedDistanceKm;
      }
      if (!existing.photoURL && ridePhoto) {
        existing.photoURL = ridePhoto;
      }
    }
  }
  return Array.from(grouped.values())
    .sort((a, b) => b.rideCount - a.rideCount)
    .slice(0, maxRoutes);
}

export async function getRideById(rideId: string): Promise<Ride | null> {
  if (!db) return null;
  const snapshot = await getDoc(doc(db, RIDES_COLLECTION, rideId));
  return snapshot.exists() ? (snapshot.data() as Ride) : null;
}

export async function publishRide(input: Omit<Ride, 'id' | 'createdAt' | 'updatedAt' | 'status'>) {
  const firestore = requireDb();

  // Only Aadhaar/Govt ID AND Driving License verified members can publish rides.
  // Passengers who only book seats do NOT need any document verification.
  const hostSnap = await getDoc(doc(firestore, USERS_COLLECTION, input.driverId));
  const hostData = hostSnap.exists()
    ? (hostSnap.data() as {
      isGovernmentIdVerified?: boolean;
      isDriverLicenseVerified?: boolean;
    })
    : {};
  const hasGovId = Boolean(hostData.isGovernmentIdVerified);
  const hasDl = Boolean(hostData.isDriverLicenseVerified);
  if (!hasGovId || !hasDl) {
    const missing = [!hasGovId ? 'Government ID (Aadhaar)' : null, !hasDl ? 'Driving License' : null]
      .filter(Boolean)
      .join(' and ');
    throw new Error(
      `Verify your ${missing} before publishing a ride. Passengers booking seats do not need verification.`
    );
  }

  // Compute authoritative road-network distance & polyline when missing
  let routePolyline = input.routePolyline;
  let estimatedDistanceKm = input.estimatedDistanceKm;
  let estimatedDurationMin = input.estimatedDurationMin;
  let totalDurationSec = input.totalDurationSec;

  if (!routePolyline || estimatedDistanceKm === undefined || totalDurationSec === undefined) {
    const metrics = await getRouteMetrics([input.origin, input.destination]);
    routePolyline = routePolyline || metrics.polyline;
    if (estimatedDistanceKm === undefined) estimatedDistanceKm = metrics.distanceKm;
    if (totalDurationSec === undefined) totalDurationSec = metrics.durationSec;
    if (estimatedDurationMin === undefined) estimatedDurationMin = metrics.durationMin;
  }

  // Enforce core business rules: >= 2 km road distance, bike = 1 seat, car = 1–7 seats
  const ruleCheck = validatePublishRideRules({
    vehicleType: input.vehicleType,
    totalSeats: input.totalSeats,
    distanceKm: estimatedDistanceKm ?? 0,
  });
  if (!ruleCheck.valid) {
    throw new Error(ruleCheck.error ?? 'Ride does not meet GoTogether publishing rules.');
  }

  const decodedPoints = routePolyline ? decodePolyline(routePolyline) : [];
  const corridorPoints =
    decodedPoints.length >= 2 ? decodedPoints : [input.origin, input.destination];

  const rideRef = doc(collection(firestore, RIDES_COLLECTION));
  const vehicleRef = doc(firestore, VEHICLES_COLLECTION, input.vehicleId);
  const now = Date.now();

  const ride: Ride = {
    ...input,
    routePolyline,
    routeCorridorGeohashes:
      input.routeCorridorGeohashes ?? computeRouteCorridorGeohashes(corridorPoints, 4, 60),
    estimatedDistanceKm,
    estimatedDurationMin,
    totalDurationSec,
    maxDetourSec: input.maxDetourSec ?? DEFAULT_MAX_DETOUR_SEC,
    acceptingBookings: input.acceptingBookings ?? true,
    originGeohash:
      input.originGeohash ?? computeGeohash(input.origin.latitude, input.origin.longitude),
    destinationGeohash:
      input.destinationGeohash ??
      computeGeohash(input.destination.latitude, input.destination.longitude),
    id: rideRef.id,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  // Prevent the same driver from accidentally publishing overlapping rides (even on a 2nd vehicle)
  const existingDriverRides = await getDriverRides(input.driverId);
  const OVERLAP_WINDOW_MS = 2 * 60 * 60 * 1000;
  const newStart = input.departureTime;
  const newEnd =
    input.estimatedArrivalTime ?? input.departureTime + Math.max(estimatedDurationMin ?? 60, 60) * 60 * 1000;
  const overlapping = existingDriverRides.find((r) => {
    if (r.status !== 'active' && r.status !== 'full' && r.status !== 'in_progress') return false;
    const otherStart = r.departureTime;
    const otherEnd =
      r.estimatedArrivalTime ?? r.departureTime + Math.max(r.estimatedDurationMin ?? 60, 60) * 60 * 1000;
    return newStart < otherEnd + OVERLAP_WINDOW_MS && newEnd > otherStart - OVERLAP_WINDOW_MS;
  });
  if (overlapping) {
    throw new Error(
      `You already have an active ride (${overlapping.origin.city} → ${overlapping.destination.city}) around this time. Complete or cancel it first.`
    );
  }

  // Atomically publish ride and lock vehicle.activeRideId (blocks double-publishing & deletion)
  await runTransaction(firestore, async (tx) => {
    const vehicleSnap = await tx.get(vehicleRef);
    if (!vehicleSnap.exists()) {
      throw new Error('Selected vehicle was not found. Please add or re-select a vehicle.');
    }
    const vehicleData = vehicleSnap.data() as { ownerId?: string; activeRideId?: string | null };
    if (vehicleData.ownerId && vehicleData.ownerId !== input.driverId) {
      throw new Error('You can only publish rides with your own registered vehicle.');
    }
    if (vehicleData.activeRideId) {
      throw new Error(
        'This vehicle is already assigned to an active ride. Complete or cancel it before publishing another.'
      );
    }

    tx.set(rideRef, stripUndefined(ride));
    tx.update(vehicleRef, { activeRideId: rideRef.id });
  });

  // Best-effort counter update on host profile
  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, input.driverId), {
      totalRidesPublished: increment(1),
      updatedAt: now,
    });
  } catch {
    // Non-fatal
  }

  return ride;
}

/**
 * Allows the ride host to pause or resume incoming bookings without cancelling the ride.
 */
export async function setRideAcceptingBookings(
  rideId: string,
  acceptingBookings: boolean
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, RIDES_COLLECTION, rideId), {
    acceptingBookings,
    updatedAt: Date.now(),
  });
}

export async function createBooking(
  input: Omit<Booking, 'id' | 'createdAt' | 'updatedAt' | 'status'>,
  instantBooking: boolean
) {
  const firestore = requireDb();
  const ref = doc(collection(firestore, BOOKINGS_COLLECTION));
  const now = Date.now();

  const booking: Booking = {
    ...input,
    id: ref.id,
    status: instantBooking ? 'confirmed' : 'pending',
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(ref, stripUndefined(booking));
  return booking;
}

export async function getBookingById(bookingId: string): Promise<Booking | null> {
  if (!db) return null;
  const snapshot = await getDoc(doc(db, BOOKINGS_COLLECTION, bookingId));
  return snapshot.exists() ? (snapshot.data() as Booking) : null;
}

export async function getRideBookings(
  rideId: string,
  driverId?: string,
  options?: { includeClosed?: boolean }
): Promise<Booking[]> {
  if (!db) return [];
  const constraints: QueryConstraint[] = [where('rideId', '==', rideId)];
  if (driverId) {
    constraints.push(where('driverId', '==', driverId));
  }
  try {
    const snapshot = await getDocs(query(collection(db, BOOKINGS_COLLECTION), ...constraints));
    const all = snapshot.docs.map((item) => item.data() as Booking);
    if (options?.includeClosed) {
      return all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    return all.filter((b) => b.status === 'confirmed' || b.status === 'pending');
  } catch (error) {
    // Non-drivers cannot read private bookings (OTP privacy); Phase 4 switches roster reads to coTravellers
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') return [];
    throw error;
  }
}

function generateBoardingOtp(): string {
  return String(secureRandomInt(1000, 10000));
}

/**
 * Atomically reserves seats on a ride inside a Firestore transaction to prevent double-booking.
 */
export async function reserveRideSeats(params: {
  rideId: string;
  passengerId: string;
  passengerPhone?: string;
  passengerSnapshot: Booking['passengerSnapshot'];
  seatsBooked: number;
  seatLabels?: string[];
  pickupNote?: string;
  pickupPos?: number;
  dropPos?: number;
  pickupPoint?: Booking['pickupPoint'];
  dropPoint?: Booking['dropPoint'];
}): Promise<Booking> {
  if (
    !Number.isInteger(params.seatsBooked) ||
    params.seatsBooked < 1 ||
    params.seatsBooked > 7
  ) {
    throw new Error('Please select between 1 and 7 seats.');
  }
  const firestore = requireDb();
  const rideRef = doc(firestore, RIDES_COLLECTION, params.rideId);
  const bookingRef = doc(collection(firestore, BOOKINGS_COLLECTION));
  const now = Date.now();
  const seatLabels = params.seatLabels ?? [];

  const booking = await runTransaction(firestore, async (tx) => {
    const rideSnap = await tx.get(rideRef);
    if (!rideSnap.exists()) {
      throw new Error('This ride is no longer available.');
    }

    const ride = rideSnap.data() as Ride;
    if (ride.driverId === params.passengerId) {
      throw new Error('You cannot book seats on your own published ride.');
    }
    if (ride.status !== 'active') {
      throw new Error('This ride is no longer accepting bookings.');
    }
    if (ride.acceptingBookings === false) {
      throw new Error('The host has temporarily paused bookings for this ride.');
    }
    if (ride.availableSeats < params.seatsBooked) {
      throw new Error(
        `Only ${ride.availableSeats} ${ride.availableSeats === 1 ? 'seat is' : 'seats are'} left.`
      );
    }

    const existingBooked = new Set(ride.bookedSeatIds ?? []);
    const conflict = seatLabels.find((label) => existingBooked.has(label));
    if (conflict) {
      throw new Error(`Seat "${conflict}" was just booked. Please pick another seat.`);
    }

    const nextAvailable = ride.availableSeats - params.seatsBooked;
    const nextBookedSeats = Array.from(new Set([...existingBooked, ...seatLabels]));

    const bookingStatus: 'confirmed' | 'pending' = ride.instantBooking ? 'confirmed' : 'pending';
    let pickupPos = params.pickupPos ?? 0;
    let dropPos = params.dropPos ?? 1;
    let unitFare = ride.pricePerSeat;

    // Authoritatively recompute segment fare inside transaction from driver's route polyline
    if (params.pickupPoint || params.dropPoint) {
      const segMatch = matchRideToSearch(
        ride,
        params.pickupPoint ?? undefined,
        params.dropPoint ?? undefined
      );
      if (segMatch.matched && segMatch.matchType !== 'exact') {
        pickupPos = segMatch.pickupPos;
        dropPos = segMatch.dropPos;
        unitFare = segMatch.suggestedFare;
      }
    }

    const booking: Booking = {
      id: bookingRef.id,
      rideId: ride.id,
      driverId: ride.driverId,
      passengerId: params.passengerId,
      passengerPhone: params.passengerPhone?.trim() || undefined,
      passengerSnapshot: params.passengerSnapshot,
      rideSnapshot: {
        originCity: ride.origin.city,
        destinationCity: ride.destination.city,
        originName: ride.origin.name,
        vehicleType: ride.vehicleType,
        departureTime: ride.departureTime,
        estimatedDistanceKm: ride.estimatedDistanceKm,
        driverName: ride.driverSnapshot.fullName,
        driverPhotoURL: ride.driverSnapshot.photoURL,
        driverVerified: ride.driverSnapshot.isVerified,
        vehicleModel: `${ride.vehicleSnapshot.make} ${ride.vehicleSnapshot.model}`.trim(),
        plateNumber: ride.vehicleSnapshot.plateNumber,
      },
      seatsBooked: params.seatsBooked,
      seatLabels: seatLabels.length > 0 ? seatLabels : undefined,
      pickupPos,
      dropPos,
      pickupPoint: params.pickupPoint,
      dropPoint: params.dropPoint,
      boardingOtp: generateBoardingOtp(),
      boardingStatus: 'waiting',
      cashCollected: false,
      totalPrice: unitFare * params.seatsBooked,
      currency: ride.currency,
      pickupNote: params.pickupNote?.trim() || undefined,
      status: bookingStatus,
      createdAt: now,
      updatedAt: now,
    };

    const coTravellerRef = doc(
      firestore,
      RIDES_COLLECTION,
      ride.id,
      CO_TRAVELLERS_SUBCOLLECTION,
      bookingRef.id
    );
    const coTraveller: CoTraveller = {
      bookingId: bookingRef.id,
      passengerId: params.passengerId,
      fullName: params.passengerSnapshot.fullName,
      photoURL: params.passengerSnapshot.photoURL,
      isVerified: params.passengerSnapshot.isVerified,
      rating: params.passengerSnapshot.rating,
      seatsBooked: params.seatsBooked,
      seatLabels: seatLabels.length > 0 ? seatLabels : undefined,
      pickupPos,
      dropPos,
      boardingStatus: 'waiting',
      status: bookingStatus,
    };

    tx.set(bookingRef, stripUndefined(booking));
    tx.set(coTravellerRef, stripUndefined(coTraveller));
    tx.update(rideRef, {
      availableSeats: nextAvailable,
      bookedSeatIds: nextBookedSeats,
      status: nextAvailable <= 0 ? 'full' : 'active',
      updatedAt: now,
    });

    return booking;
  });

  // Notify host (best-effort, never blocks booking success)
  createNotification({
    userId: booking.driverId,
    category: 'trips',
    type: booking.status === 'confirmed' ? 'booking_confirmed' : 'booking_requested',
    title: booking.status === 'confirmed' ? 'New Confirmed Passenger' : 'New Seat Request',
    body: `${booking.passengerSnapshot.fullName} booked ${booking.seatsBooked} ${booking.seatsBooked === 1 ? 'seat' : 'seats'
      } (₹${booking.totalPrice.toLocaleString('en-IN')} cash).`,
    targetRoute: '/manage-published-ride',
    targetParams: { rideId: booking.rideId },
  }).catch(() => { });

  return booking;
}

/**
 * Backfills the host's mobile number onto a matched booking so the passenger
 * can call the host via their phone dialer even on instant bookings.
 */
export async function syncBookingDriverPhone(
  bookingId: string,
  driverPhone?: string | null
): Promise<void> {
  const clean = driverPhone?.trim();
  if (!db || !bookingId || !clean) return;
  try {
    await updateDoc(doc(db, BOOKINGS_COLLECTION, bookingId), {
      driverPhone: clean,
      updatedAt: Date.now(),
    });
  } catch {
    // Non-fatal
  }
}

export async function updateBookingStatus(
  bookingId: string,
  status: Booking['status'],
  driverPhone?: string
) {
  const firestore = requireDb();
  const bookingRef = doc(firestore, BOOKINGS_COLLECTION, bookingId);
  const now = Date.now();
  const cleanDriverPhone = driverPhone?.trim();
  await updateDoc(
    bookingRef,
    stripUndefined({
      status,
      ...(status === 'confirmed' && cleanDriverPhone ? { driverPhone: cleanDriverPhone } : {}),
      updatedAt: now,
    })
  );

  if (status === 'confirmed') {
    const snap = await getDoc(bookingRef);
    if (snap.exists()) {
      const b = snap.data() as Booking;
      try {
        await updateDoc(
          doc(firestore, RIDES_COLLECTION, b.rideId, CO_TRAVELLERS_SUBCOLLECTION, b.id),
          { status: 'confirmed' }
        );
      } catch {
        // Non-fatal
      }
      createNotification({
        userId: b.passengerId,
        category: 'trips',
        type: 'booking_confirmed',
        title: 'Seat Request Approved!',
        body: `Your seat on ${b.rideSnapshot?.originCity ?? 'your ride'} → ${b.rideSnapshot?.destinationCity ?? ''
          } is confirmed${b.boardingOtp ? `. Boarding OTP: ${b.boardingOtp}` : '.'}`,
        targetRoute: '/booked-ride-details',
        targetParams: { bookingId: b.id },
      }).catch(() => { });
    }
  }
}

/**
 * Atomically rejects a pending booking request and restores seats & seatLabels back to the ride.
 * Also removes the public-safe coTraveller entry.
 */
export async function rejectBooking(bookingId: string, reason?: string): Promise<void> {
  const firestore = requireDb();
  const bookingRef = doc(firestore, BOOKINGS_COLLECTION, bookingId);
  const now = Date.now();

  const rejected = await runTransaction(firestore, async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists()) {
      throw new Error('Booking not found.');
    }
    const booking = bookingSnap.data() as Booking;
    if (booking.status === 'rejected' || booking.status === 'cancelled' || booking.status === 'completed') {
      throw new Error('This booking can no longer be rejected.');
    }

    const rideRef = doc(firestore, RIDES_COLLECTION, booking.rideId);
    const rideSnap = await tx.get(rideRef);

    tx.update(
      bookingRef,
      stripUndefined({
        status: 'rejected',
        cancelledBy: 'driver',
        cancellationReason: reason?.trim() || 'Declined by host',
        cancelledAt: now,
        updatedAt: now,
      })
    );

    const coTravellerRef = doc(
      firestore,
      RIDES_COLLECTION,
      booking.rideId,
      CO_TRAVELLERS_SUBCOLLECTION,
      bookingId
    );
    tx.delete(coTravellerRef);

    if (rideSnap.exists()) {
      const ride = rideSnap.data() as Ride;
      const releasedLabels = new Set(booking.seatLabels ?? []);
      const nextBookedSeats = (ride.bookedSeatIds ?? []).filter(
        (label) => !releasedLabels.has(label)
      );
      const nextAvailable = Math.min(ride.totalSeats, ride.availableSeats + booking.seatsBooked);
      tx.update(rideRef, {
        availableSeats: nextAvailable,
        bookedSeatIds: nextBookedSeats,
        status: ride.status === 'full' && nextAvailable > 0 ? 'active' : ride.status,
        updatedAt: now,
      });
    }
    return booking;
  });

  createNotification({
    userId: rejected.passengerId,
    category: 'alerts',
    type: 'booking_rejected',
    title: 'Seat Request Declined',
    body: `${reason?.trim() || 'The host declined your request'}. Zero financial loss (₹0.00 charged).`,
    targetRoute: '/booked-ride-details',
    targetParams: { bookingId },
  }).catch(() => { });
}

/**
 * Toggles cash settlement status for a booking (used by the ride host).
 */
export async function markBookingCashCollected(
  bookingId: string,
  collected: boolean
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(
    doc(firestore, BOOKINGS_COLLECTION, bookingId),
    stripUndefined({
      cashCollected: collected,
      cashCollectedAt: collected ? now : null,
      updatedAt: now,
    })
  );
}

/**
 * Atomically cancels a passenger booking, records cancellation reason/actor,
 * removes public coTraveller entry, and restores seats back to the ride.
 */
export async function cancelBooking(
  bookingId: string,
  reason?: string,
  cancelledBy: 'passenger' | 'driver' = 'passenger'
): Promise<void> {
  const firestore = requireDb();
  const bookingRef = doc(firestore, BOOKINGS_COLLECTION, bookingId);
  const now = Date.now();
  let passengerId: string | undefined;
  let driverId: string | undefined;
  let passengerName = 'A passenger';
  let rideIdForNotice: string | undefined;

  await runTransaction(firestore, async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists()) {
      throw new Error('Booking not found.');
    }
    const booking = bookingSnap.data() as Booking;
    passengerId = booking.passengerId;
    driverId = booking.driverId;
    passengerName = booking.passengerSnapshot.fullName;
    rideIdForNotice = booking.rideId;
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new Error('This booking can no longer be cancelled.');
    }

    const rideRef = doc(firestore, RIDES_COLLECTION, booking.rideId);
    const rideSnap = await tx.get(rideRef);

    tx.update(
      bookingRef,
      stripUndefined({
        status: 'cancelled',
        cancelledBy,
        cancellationReason: reason?.trim() || undefined,
        cancelledAt: now,
        updatedAt: now,
      })
    );

    tx.delete(
      doc(firestore, RIDES_COLLECTION, booking.rideId, CO_TRAVELLERS_SUBCOLLECTION, bookingId)
    );

    if (rideSnap.exists()) {
      const ride = rideSnap.data() as Ride;
      const releasedLabels = new Set(booking.seatLabels ?? []);
      const nextBookedSeats = (ride.bookedSeatIds ?? []).filter(
        (label) => !releasedLabels.has(label)
      );
      const nextAvailable = Math.min(ride.totalSeats, ride.availableSeats + booking.seatsBooked);
      tx.update(rideRef, {
        availableSeats: nextAvailable,
        bookedSeatIds: nextBookedSeats,
        status: ride.status === 'full' && nextAvailable > 0 ? 'active' : ride.status,
        updatedAt: now,
      });
    }
  });

  if (passengerId && cancelledBy === 'passenger') {
    try {
      await updateDoc(doc(firestore, USERS_COLLECTION, passengerId), {
        totalBookingsCancelled: increment(1),
        updatedAt: now,
      });
    } catch {
      // Non-fatal
    }
    if (driverId && rideIdForNotice) {
      createNotification({
        userId: driverId,
        category: 'alerts',
        type: 'booking_cancelled',
        title: 'Passenger Cancelled Seat',
        body: `${passengerName} cancelled their booking${reason ? ` (${reason.trim()})` : ''}. Seats have been restored.`,
        targetRoute: '/manage-published-ride',
        targetParams: { rideId: rideIdForNotice },
      }).catch(() => { });
    }
  }
}

/**
 * Verifies a passenger's 4-digit boarding OTP against Firestore and starts the ride if active.
 */
export async function verifyBoardingOtp(bookingId: string, enteredOtp: string): Promise<Booking> {
  const firestore = requireDb();
  const bookingRef = doc(firestore, BOOKINGS_COLLECTION, bookingId);
  const now = Date.now();

  const updated = await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists()) {
      throw new Error('Booking not found.');
    }
    const booking = snap.data() as Booking;
    if (!booking.boardingOtp || booking.boardingOtp !== enteredOtp.trim()) {
      throw new Error('Incorrect boarding OTP. Ask the passenger to check their booking screen.');
    }

    // Firestore requires ALL reads before ANY writes inside a transaction
    const rideRef = doc(firestore, RIDES_COLLECTION, booking.rideId);
    const coTravellerRef = doc(
      firestore,
      RIDES_COLLECTION,
      booking.rideId,
      CO_TRAVELLERS_SUBCOLLECTION,
      bookingId
    );
    const [rideSnap, ctSnap] = await Promise.all([tx.get(rideRef), tx.get(coTravellerRef)]);

    const updated: Booking = {
      ...booking,
      status: 'confirmed',
      boardingStatus: 'boarded',
      boardingVerifiedAt: now,
      updatedAt: now,
    };

    tx.update(bookingRef, {
      status: 'confirmed',
      boardingStatus: 'boarded',
      boardingVerifiedAt: now,
      updatedAt: now,
    });

    if (rideSnap.exists()) {
      const ride = rideSnap.data() as Ride;
      if (ride.status === 'active' || ride.status === 'full') {
        tx.update(rideRef, { status: 'in_progress', updatedAt: now });
      }
    }

    if (ctSnap.exists()) {
      tx.update(coTravellerRef, { boardingStatus: 'boarded', status: 'confirmed' });
    }

    return updated;
  });

  createNotification({
    userId: updated.passengerId,
    category: 'trips',
    type: 'otp_verified',
    title: 'Boarding OTP Verified',
    body: 'Have a safe trip! Remember to pay cash directly upon completion.',
    targetRoute: '/booked-ride-details',
    targetParams: { bookingId: updated.id },
  }).catch(() => { });

  return updated;
}

export async function cancelPublishedRide(rideId: string, reason?: string): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  const rideRef = doc(firestore, RIDES_COLLECTION, rideId);
  const rideSnap = await getDoc(rideRef);
  const vehicleId = rideSnap.exists() ? (rideSnap.data() as Ride).vehicleId : undefined;

  await updateDoc(
    rideRef,
    stripUndefined({
      status: 'cancelled',
      acceptingBookings: false,
      cancellationReason: reason?.trim() || 'Cancelled by host',
      cancelledAt: now,
      updatedAt: now,
    })
  );

  if (vehicleId) {
    try {
      await updateDoc(doc(firestore, VEHICLES_COLLECTION, vehicleId), {
        activeRideId: null,
      });
    } catch {
      // Non-fatal if vehicle was removed externally
    }
  }

  const bookings = await getRideBookings(rideId, auth?.currentUser?.uid);
  await Promise.all(
    bookings.map(async (b) => {
      await updateDoc(
        doc(firestore, BOOKINGS_COLLECTION, b.id),
        stripUndefined({
          status: 'cancelled',
          cancelledBy: 'driver',
          cancellationReason: reason?.trim() || 'Ride cancelled by host',
          cancelledAt: now,
          updatedAt: now,
        })
      );
      try {
        await deleteDoc(
          doc(firestore, RIDES_COLLECTION, rideId, CO_TRAVELLERS_SUBCOLLECTION, b.id)
        );
      } catch {
        // Non-fatal
      }
      createNotification({
        userId: b.passengerId,
        category: 'alerts',
        type: 'ride_cancelled',
        title: 'Ride Cancelled by Host',
        body: `${reason?.trim() || 'Your host cancelled this trip'}. Zero financial loss (₹0.00 charged).`,
        targetRoute: '/booked-ride-details',
        targetParams: { bookingId: b.id },
      }).catch(() => { });
    })
  );

  // Auto-close linked ride chats & live trip tracking links
  closeRideConversations(rideId, auth?.currentUser?.uid).catch(() => { });
  if (auth?.currentUser?.uid) {
    stopRideLiveShares(rideId, auth.currentUser.uid, 'cancelled').catch(() => { });
  }
}

export async function completePublishedRide(rideId: string): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  const rideRef = doc(firestore, RIDES_COLLECTION, rideId);
  const rideSnap = await getDoc(rideRef);
  const rideData = rideSnap.exists() ? (rideSnap.data() as Ride) : undefined;
  const vehicleId = rideData?.vehicleId;

  await updateDoc(rideRef, {
    status: 'completed',
    acceptingBookings: false,
    updatedAt: now,
  });

  if (vehicleId) {
    try {
      await updateDoc(doc(firestore, VEHICLES_COLLECTION, vehicleId), {
        activeRideId: null,
      });
    } catch {
      // Non-fatal if vehicle was removed externally
    }
  }

  if (rideData?.driverId) {
    stopRideLiveShares(rideId, rideData.driverId, 'ended').catch(() => { });
    try {
      await updateDoc(doc(firestore, USERS_COLLECTION, rideData.driverId), {
        totalRidesCompleted: increment(1),
        updatedAt: now,
      });
    } catch {
      // Non-fatal
    }
  }

  const bookings = await getRideBookings(rideId, auth?.currentUser?.uid);
  await Promise.all(
    bookings
      .filter((b) => b.status === 'confirmed')
      .map(async (b) => {
        await updateDoc(doc(firestore, BOOKINGS_COLLECTION, b.id), {
          status: 'completed',
          updatedAt: now,
        });
        createNotification({
          userId: b.passengerId,
          category: 'trips',
          type: 'ride_completed',
          title: 'Trip Completed',
          body: 'Thanks for riding with GoTogether! Rate your co-traveller in Past Trips.',
          targetRoute: '/(tabs)/trips',
        }).catch(() => { });
      })
  );

  // Auto-close linked ride chats (rule-safe participantId query)
  closeRideConversations(rideId, rideData?.driverId ?? auth?.currentUser?.uid).catch(() => { });
}

export async function getUserBookings(passengerId: string): Promise<Booking[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(
      collection(db, BOOKINGS_COLLECTION),
      where('passengerId', '==', passengerId),
      orderBy('createdAt', 'desc')
    )
  );
  return snapshot.docs.map((item) => item.data() as Booking);
}

export async function getDriverRides(driverId: string): Promise<Ride[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(
      collection(db, RIDES_COLLECTION),
      where('driverId', '==', driverId),
      orderBy('departureTime', 'desc')
    )
  );
  return snapshot.docs.map((item) => item.data() as Ride);
}
