import { distanceBetween, geohashForLocation } from 'geofire-common';

import type { LocationPoint, Ride, RideSearchFilters, RideSortOption } from '@/types/models';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface RouteBoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export type RideMatchType = 'exact' | 'en_route_pickup' | 'en_route_drop' | 'corridor';

export interface BookingInterval {
  pickupPos?: number;
  dropPos?: number;
  seatsBooked: number;
  status: string;
}

export interface IntervalAvailabilityResult {
  available: boolean;
  /** Maximum seats already occupied anywhere inside [newPickupPos, newDropPos) */
  maxOverlappingSeats: number;
  /** Remaining seats safely bookable for the entire requested segment */
  availableSeatsForSegment: number;
}

export interface InsertionDetourInput {
  ride: Ride;
  origin: LatLng;
  pickup: LatLng;
  drop: LatLng;
  destination: LatLng;
  originalDurationSec: number;
}

export interface InsertionDetourMetrics {
  detourSec: number;
  detourMinutes: number;
  newDurationSec?: number;
  newDistanceKm?: number;
  provider?: 'osrm' | 'estimate';
}

export interface ThreeStageMatchOptions {
  /** Maximum corridor radius in meters for Stage 1 (default 5000m when specified; else adaptive) */
  maxCorridorMeters?: number;
  /** Max candidates passed from Stage 1 into Stage 2/3 (default 25) */
  maxCandidates?: number;
  /** Stage 2 fetcher for confirmed/pending bookings of a candidate ride */
  getBookingsForRide?: (rideId: string) => Promise<BookingInterval[]>;
  /** Stage 3 road-network insertion detour calculator (OSRM / Valhalla / Mapbox) */
  calculateInsertionDetour?: (input: InsertionDetourInput) => Promise<InsertionDetourMetrics>;
  /** Current timestamp override for deterministic tests */
  nowMs?: number;
}

export interface ThreeStageScoreBreakdown {
  /** 0–100 raw component scores before applying spec weights */
  detourScore: number;
  pickupProximityScore: number;
  timeMatchScore: number;
  driverTrustScore: number;
  priceScore: number;
  /** Weighted contribution sums (total 0–100) */
  route: number;
  time: number;
  trust: number;
  convenience: number;
  price: number;
}

export type RideRejectReason =
  | 'inactive'
  | 'bookings_paused'
  | 'own_ride'
  | 'past_departure'
  | 'wrong_vehicle_type'
  | 'insufficient_seats'
  | 'bike_seat_limit'
  | 'above_max_price'
  | 'outside_date_window'
  | 'not_instant_booking'
  | 'driver_not_verified'
  | 'no_helmet'
  | 'not_women_only'
  | 'no_luggage'
  | 'out_of_bounds'
  | 'pickup_too_far'
  | 'drop_too_far'
  | 'wrong_direction'
  | 'below_min_distance'
  | 'detour_too_high';

export interface RouteProjection {
  /** Closest segment index (0 .. points.length - 2) */
  segmentIndex: number;
  /** Interpolation fraction [0, 1] along the closest segment */
  t: number;
  /** Exact projected point on the route polyline */
  point: LatLng;
  /** Exact Haversine distance from target to projected point (km) */
  distanceKm: number;
  /** Cumulative distance along the route from origin to projected point (km) */
  progressKm: number;
}

export interface RideMatchResult {
  matched: boolean;
  rejectReason?: RideRejectReason;
  matchType: RideMatchType;
  matchLabel: string;
  /** Straight-line distance from route to passenger pickup (km) */
  pickupDetourKm: number;
  /** Straight-line distance from route to passenger drop-off (km) */
  dropDetourKm: number;
  /** Estimated extra driving distance for driver to pick up & drop off (km) */
  estimatedDriverDetourKm: number;
  /** Estimated extra detour time for driver (minutes) */
  estimatedDetourMin: number;
  /** Verified road-network insertion detour in seconds (populated in Stage 3) */
  detourSec?: number;
  /** Verified road-network insertion detour in minutes (populated in Stage 3) */
  detourMinutes?: number;
  /** Normalized route position of passenger pickup (0.0–1.0, like ST_LineLocatePoint) */
  pickupPos: number;
  /** Normalized route position of passenger drop-off (0.0–1.0, like ST_LineLocatePoint) */
  dropPos: number;
  /** Seats available specifically across [pickupPos, dropPos) (interval reuse!) */
  availableSeatsForSegment?: number;
  /** Projected pickup point on the driver's route */
  pickupProjection?: LatLng;
  /** Projected drop-off point on the driver's route */
  dropProjection?: LatLng;
  /** Distance the passenger travels along the driver's route (km) */
  matchedSegmentKm: number;
  /** Total distance of the driver's route (km) */
  totalRouteKm: number;
  /** Percentage of the driver's route covered by this passenger (0–100) */
  routeCoveragePct: number;
  /** Estimated pickup timestamp along the route (epoch ms) */
  estimatedPickupTime?: number;
  /** Estimated drop-off timestamp along the route (epoch ms) */
  estimatedDropTime?: number;
  /** Suggested cash fare for this segment (equals pricePerSeat for full routes) */
  suggestedFare: number;
  /** Lower is better (total pickup + drop distance off route in km) */
  score: number;
}

export interface RideScoreBreakdown {
  /** 0–40: How tightly passenger pickup/drop hugs the driver's route */
  route: number;
  /** 0–25: Closeness to passenger's preferred departure time */
  time: number;
  /** 0–15: Verified identity + driver rating */
  trust: number;
  /** 0–10: Instant booking + bike helmet safety fit */
  convenience: number;
  /** 0–10: Fare-per-km value relative to matching rides */
  price: number;
}

export interface RankedRide {
  ride: Ride;
  match: RideMatchResult;
  /** Overall ranking score 0–100 (higher is better) */
  matchScore: number;
  scoreBreakdown: RideScoreBreakdown;
}

/** Minimum intercity/commute ride distance allowed in GoTogether (2 km rule) */
export const MIN_RIDE_DISTANCE_KM = 2;
/** Default max road detour allowed by a driver for en-route pickups (15 mins) */
export const DEFAULT_MAX_DETOUR_SEC = 900;
/** Default Stage 1 corridor width (5,000 meters = 5 km) */
export const DEFAULT_MAX_CORRIDOR_METERS = 5000;
/** Max candidates promoted from Stage 1 into Stage 2/3 */
export const DEFAULT_MAX_STAGE1_CANDIDATES = 25;
/** Max passenger seats allowed for car pool (up to 8-seater SUV = 1 driver + 7 passengers) */
export const MAX_CAR_SEATS = 7;
/** Strictly enforced max pillion seat for bike pool */
export const MAX_BIKE_SEATS = 1;

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQUATOR = 111.32;
const AVG_DETOUR_SPEED_KMH = 28;
const DEFAULT_CITY_SPEED_KMH = 45;
const MIN_SUGGESTED_FARE_INR = 10;

const GEOHASH_CELL_WIDTH_KM: Record<number, number> = {
  3: 156,
  4: 39,
  5: 4.9,
  6: 1.2,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeGeohash(latitude: number, longitude: number): string {
  return geohashForLocation([latitude, longitude]);
}

export function distanceBetweenKm(a: LatLng, b: LatLng): number {
  return distanceBetween([a.latitude, a.longitude], [b.latitude, b.longitude]);
}

export function meetsMinRideDistance(distanceKm: number): boolean {
  return distanceKm >= MIN_RIDE_DISTANCE_KM;
}

/**
 * Validates GoTogether core publishing rules:
 * - Strict 2 km minimum real road distance
 * - Bike pool strictly `totalSeats === 1`
 * - Car pool `1 <= totalSeats <= 6`
 */
export function validatePublishRideRules(input: {
  vehicleType: 'car' | 'bike';
  totalSeats: number;
  distanceKm: number;
}): { valid: boolean; error?: string } {
  if (!Number.isFinite(input.distanceKm) || input.distanceKm < MIN_RIDE_DISTANCE_KM) {
    return {
      valid: false,
      error: 'GoTogether requires rides to be at least 2 km.',
    };
  }

  if (!Number.isInteger(input.totalSeats) || input.totalSeats < 1) {
    return {
      valid: false,
      error: 'Total seats must be a positive whole number.',
    };
  }

  if (input.vehicleType === 'bike' && input.totalSeats !== MAX_BIKE_SEATS) {
    return {
      valid: false,
      error: 'Bike Pool rides strictly allow at most 1 pillion seat.',
    };
  }

  if (input.vehicleType === 'car' && input.totalSeats > MAX_CAR_SEATS) {
    return {
      valid: false,
      error: `Car Pool rides support between 1 and ${MAX_CAR_SEATS} seats.`,
    };
  }

  return { valid: true };
}

/**
 * Stage 2: Exact sweep-line Interval Seat Availability Check.
 *
 * Uses half-open intervals `[pickupPos, dropPos)` so a passenger dropping off at
 * Kurnool (`0.35`) and a new passenger boarding at Kurnool (`0.35`) share the exact
 * same seat with zero collision.
 *
 * Legacy bookings missing `pickupPos` / `dropPos` conservatively occupy `[0.0, 1.0]`.
 */
export function checkIntervalSeatAvailability(
  totalSeats: number,
  existingBookings: BookingInterval[],
  newPickupPos: number,
  newDropPos: number,
  requestedSeats: number
): IntervalAvailabilityResult {
  const start = clamp(newPickupPos, 0, 1);
  const end = clamp(newDropPos, 0, 1);

  if (totalSeats <= 0 || requestedSeats <= 0 || start >= end) {
    return {
      available: false,
      maxOverlappingSeats: totalSeats,
      availableSeatsForSegment: 0,
    };
  }

  // Sweep-line delta events clipped to [start, end)
  const events: { pos: number; delta: number }[] = [];

  for (const booking of existingBookings) {
    if (booking.status !== 'confirmed' && booking.status !== 'pending') continue;
    const bStart = clamp(booking.pickupPos ?? 0, 0, 1);
    const bEnd = clamp(booking.dropPos ?? 1, 0, 1);
    if (bStart >= bEnd || booking.seatsBooked <= 0) continue;

    // Overlap with half-open [start, end) exists iff bStart < end && bEnd > start
    const overlapStart = Math.max(bStart, start);
    const overlapEnd = Math.min(bEnd, end);
    if (overlapStart < overlapEnd) {
      events.push({ pos: overlapStart, delta: booking.seatsBooked });
      events.push({ pos: overlapEnd, delta: -booking.seatsBooked });
    }
  }

  // Sort by position; process departures (-delta) BEFORE arrivals (+delta) at exact same point
  events.sort((a, b) => a.pos - b.pos || a.delta - b.delta);

  let currentOccupied = 0;
  let maxOverlappingSeats = 0;

  for (const event of events) {
    currentOccupied += event.delta;
    if (currentOccupied > maxOverlappingSeats) {
      maxOverlappingSeats = currentOccupied;
    }
  }

  const availableSeatsForSegment = Math.max(0, totalSeats - maxOverlappingSeats);
  return {
    available: maxOverlappingSeats + requestedSeats <= totalSeats,
    maxOverlappingSeats,
    availableSeatsForSegment,
  };
}

/**
 * Recommends a sensible max corridor/pickup detour radius scaled to the trip length.
 * Tighter for short city/bike commutes; wider for long intercity highway runs.
 */
export function getRecommendedMaxDetourKm(tripDistanceKm: number): number {
  if (tripDistanceKm < 10) return 2.5;
  if (tripDistanceKm < 30) return 4;
  if (tripDistanceKm < 100) return 8;
  if (tripDistanceKm < 300) return 12;
  return 15;
}

/**
 * Decodes an encoded precision-5 polyline (used by both OSRM and Google Routes API).
 */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  if (!encoded) return points;

  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    if (index >= encoded.length) break;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }

  return points;
}

/**
 * Encodes coordinates into a precision-5 polyline string (OSRM / Google compatible).
 */
export function encodePolyline(points: LatLng[]): string {
  let output = '';
  let prevLat = 0;
  let prevLng = 0;

  const encodeValue = (value: number) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    while (v >= 0x20) {
      output += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    output += String.fromCharCode(v + 63);
  };

  for (const point of points) {
    const lat = Math.round(point.latitude * 1e5);
    const lng = Math.round(point.longitude * 1e5);
    encodeValue(lat - prevLat);
    encodeValue(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }

  return output;
}

/**
 * Computes the axis-aligned bounding box of a route polyline for O(1) pre-filtering.
 */
export function computeRouteBoundingBox(points: LatLng[]): RouteBoundingBox | null {
  if (points.length === 0) return null;
  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLng = points[0].longitude;
  let maxLng = points[0].longitude;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  return { minLat, maxLat, minLng, maxLng };
}

/**
 * Fast O(1) check whether a coordinate lies within `radiusKm` of a route bounding box.
 */
export function isPointInExpandedBounds(
  point: LatLng,
  bbox: RouteBoundingBox,
  radiusKm: number
): boolean {
  const midLatRad = (((bbox.minLat + bbox.maxLat) / 2) * Math.PI) / 180;
  const latPad = radiusKm / KM_PER_DEG_LAT;
  const cosLat = Math.max(0.01, Math.abs(Math.cos(midLatRad)));
  const lngPad = radiusKm / (KM_PER_DEG_LNG_EQUATOR * cosLat);

  return (
    point.latitude >= bbox.minLat - latPad &&
    point.latitude <= bbox.maxLat + latPad &&
    point.longitude >= bbox.minLng - lngPad &&
    point.longitude <= bbox.maxLng + lngPad
  );
}

/**
 * Builds cumulative distance array along a polyline (in km).
 */
export function computeCumulativeDistances(points: LatLng[]): number[] {
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + distanceBetweenKm(points[i - 1], points[i]));
  }
  return cumulative;
}

/**
 * Computes deduplicated geohash prefixes covering a driver's full route corridor.
 * Storing these on `rides/{id}.routeCorridorGeohashes` enables O(1) Firestore
 * `array-contains-any` lookups even for intermediate towns along a highway.
 */
export function computeRouteCorridorGeohashes(
  points: LatLng[],
  precision = 4,
  maxCells = 60
): string[] {
  if (points.length === 0) return [];
  const p = clamp(Math.floor(precision), 3, 6);
  const cellKm = GEOHASH_CELL_WIDTH_KM[p] ?? 39;
  const sampleStepKm = cellKm * 0.45;
  const hashes = new Set<string>();

  const addHash = (pt: LatLng) => {
    hashes.add(geohashForLocation([pt.latitude, pt.longitude], p));
  };

  addHash(points[0]);
  let traveledSinceLastSample = 0;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segKm = distanceBetweenKm(prev, curr);
    traveledSinceLastSample += segKm;

    if (traveledSinceLastSample >= sampleStepKm) {
      // Sub-sample very long straight segments so no intermediate cell is skipped
      const steps = Math.max(1, Math.floor(segKm / sampleStepKm));
      for (let s = 1; s <= steps; s++) {
        const frac = s / steps;
        addHash({
          latitude: prev.latitude + (curr.latitude - prev.latitude) * frac,
          longitude: prev.longitude + (curr.longitude - prev.longitude) * frac,
        });
      }
      traveledSinceLastSample = 0;
    }
  }

  addHash(points[points.length - 1]);

  const list = Array.from(hashes);
  if (list.length <= maxCells) return list;

  // Downsample evenly while preserving origin & destination cells
  const stride = (list.length - 1) / (maxCells - 1);
  const reduced: string[] = [];
  for (let i = 0; i < maxCells; i++) {
    reduced.push(list[Math.round(i * stride)]);
  }
  return Array.from(new Set(reduced));
}

/**
 * Returns the 3×3 neighborhood geohash prefixes around a search point (up to 9 unique cells),
 * safe for Firestore `array-contains-any` (limit 30).
 */
export function computeSearchGeohashes(point: LatLng, precision = 4): string[] {
  const p = clamp(Math.floor(precision), 3, 6);
  const cellKm = GEOHASH_CELL_WIDTH_KM[p] ?? 39;
  const dLat = (cellKm * 0.6) / KM_PER_DEG_LAT;
  const cosLat = Math.max(0.01, Math.abs(Math.cos((point.latitude * Math.PI) / 180)));
  const dLng = (cellKm * 0.6) / (KM_PER_DEG_LNG_EQUATOR * cosLat);

  const hashes = new Set<string>();
  for (let latStep = -1; latStep <= 1; latStep++) {
    for (let lngStep = -1; lngStep <= 1; lngStep++) {
      hashes.add(
        geohashForLocation([point.latitude + latStep * dLat, point.longitude + lngStep * dLng], p)
      );
    }
  }
  return Array.from(hashes);
}

/**
 * Projects a target point onto the nearest point along ANY segment of the route polyline.
 * Uses fast local equirectangular math for every segment, then verifies the winning projection
 * with exact Haversine distance.
 */
export function projectPointOntoRoute(
  target: LatLng,
  routePoints: LatLng[],
  cumulativeDistances?: number[]
): RouteProjection {
  if (routePoints.length === 0) {
    return {
      segmentIndex: 0,
      t: 0,
      point: target,
      distanceKm: Infinity,
      progressKm: 0,
    };
  }

  if (routePoints.length === 1) {
    const pt = routePoints[0];
    return {
      segmentIndex: 0,
      t: 0,
      point: pt,
      distanceKm: distanceBetweenKm(target, pt),
      progressKm: 0,
    };
  }

  const cumDist = cumulativeDistances ?? computeCumulativeDistances(routePoints);

  let bestSegIndex = 0;
  let bestT = 0;
  let bestApproxDistSq = Infinity;
  let bestProjLat = routePoints[0].latitude;
  let bestProjLng = routePoints[0].longitude;

  const targetLatRad = (target.latitude * Math.PI) / 180;
  const kx = KM_PER_DEG_LNG_EQUATOR * Math.max(0.01, Math.cos(targetLatRad));
  const ky = KM_PER_DEG_LAT;

  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];

    const bx = (b.longitude - a.longitude) * kx;
    const by = (b.latitude - a.latitude) * ky;
    const px = (target.longitude - a.longitude) * kx;
    const py = (target.latitude - a.latitude) * ky;

    const segLenSq = bx * bx + by * by;
    const t = segLenSq > 0 ? clamp((px * bx + py * by) / segLenSq, 0, 1) : 0;

    const dx = px - t * bx;
    const dy = py - t * by;
    const distSq = dx * dx + dy * dy;

    if (distSq < bestApproxDistSq) {
      bestApproxDistSq = distSq;
      bestSegIndex = i;
      bestT = t;
      bestProjLat = a.latitude + t * (b.latitude - a.latitude);
      bestProjLng = a.longitude + t * (b.longitude - a.longitude);
    }
  }

  const projectedPoint: LatLng = { latitude: bestProjLat, longitude: bestProjLng };
  const segStartKm = cumDist[bestSegIndex];
  const segEndKm = cumDist[bestSegIndex + 1];
  const progressKm = segStartKm + bestT * (segEndKm - segStartKm);

  return {
    segmentIndex: bestSegIndex,
    t: bestT,
    point: projectedPoint,
    distanceKm: distanceBetweenKm(target, projectedPoint),
    progressKm,
  };
}

/**
 * Extracts decoded route polyline points for a ride, falling back to [origin, destination].
 */
export function getRideRoutePoints(ride: Ride): LatLng[] {
  if (ride.routePolyline) {
    const decoded = decodePolyline(ride.routePolyline);
    if (decoded.length >= 2) return decoded;
  }
  return [
    { latitude: ride.origin.latitude, longitude: ride.origin.longitude },
    { latitude: ride.destination.latitude, longitude: ride.destination.longitude },
  ];
}

/**
 * Computes a fair suggested cash fare for a partial corridor ride, rounded to ₹5.
 * Full-route matches (coverage >= 90%) always return the driver's exact `pricePerSeat`.
 */
export function computeSuggestedCorridorFare(
  fullPrice: number,
  coverageRatio: number,
  minFare = MIN_SUGGESTED_FARE_INR
): number {
  if (coverageRatio >= 0.9) return fullPrice;
  const raw = fullPrice * clamp(coverageRatio, 0, 1);
  const rounded = Math.round(raw / 5) * 5;
  return clamp(rounded, Math.min(minFare, fullPrice), fullPrice);
}

function classifyMatch(
  pickupNearOrigin: boolean,
  dropNearDest: boolean
): { matchType: RideMatchType; matchLabel: string } {
  if (pickupNearOrigin && dropNearDest) {
    return { matchType: 'exact', matchLabel: 'Exact route' };
  }
  if (!pickupNearOrigin && dropNearDest) {
    return { matchType: 'en_route_pickup', matchLabel: 'Pickup on route' };
  }
  if (pickupNearOrigin && !dropNearDest) {
    return { matchType: 'en_route_drop', matchLabel: 'Drop on route' };
  }
  return { matchType: 'corridor', matchLabel: 'Along highway' };
}

function makeRejectedMatch(
  reason: RideRejectReason,
  ride: Ride,
  pickupDetourKm = 0,
  dropDetourKm = 0,
  totalRouteKm = ride.estimatedDistanceKm ?? 0
): RideMatchResult {
  return {
    matched: false,
    rejectReason: reason,
    matchType: 'exact',
    matchLabel: 'No match',
    pickupDetourKm: roundTo(pickupDetourKm, 1),
    dropDetourKm: roundTo(dropDetourKm, 1),
    estimatedDriverDetourKm: roundTo(pickupDetourKm + dropDetourKm, 1),
    estimatedDetourMin: 0,
    pickupPos: 0,
    dropPos: 1,
    matchedSegmentKm: 0,
    totalRouteKm: roundTo(totalRouteKm, 1),
    routeCoveragePct: 0,
    suggestedFare: ride.pricePerSeat,
    score: Number.POSITIVE_INFINITY,
  };
}

/**
 * Matches a passenger's pickup/drop coordinates against a driver's full road route polyline
 * (or origin/destination endpoints when no polyline is stored yet).
 *
 * Guarantees:
 * - True point-to-segment projection (never misses passengers between highway vertices)
 * - Strict direction order (`pickupProgressKm < dropProgressKm`)
 * - 2 km minimum matched trip rule when both pickup and drop are specified
 * - Driver detour distance/time estimate + partial-corridor fare & ETA calculation
 */
export function matchRideToSearch(
  ride: Ride,
  pickupPoint?: LocationPoint,
  dropPoint?: LocationPoint,
  maxDetourKm?: number
): RideMatchResult {
  const baseTotalKm = ride.estimatedDistanceKm ?? 0;

  if (!pickupPoint && !dropPoint) {
    return {
      matched: true,
      matchType: 'exact',
      matchLabel: 'Exact route',
      pickupDetourKm: 0,
      dropDetourKm: 0,
      estimatedDriverDetourKm: 0,
      estimatedDetourMin: 0,
      pickupPos: 0,
      dropPos: 1,
      availableSeatsForSegment: ride.availableSeats,
      matchedSegmentKm: roundTo(baseTotalKm, 1),
      totalRouteKm: roundTo(baseTotalKm, 1),
      routeCoveragePct: 100,
      estimatedPickupTime: ride.departureTime,
      estimatedDropTime: ride.estimatedArrivalTime,
      suggestedFare: ride.pricePerSeat,
      score: 0,
    };
  }

  const routePoints = getRideRoutePoints(ride);
  const cumDist = computeCumulativeDistances(routePoints);
  const polylineTotalKm = cumDist[cumDist.length - 1] ?? 0;
  const totalRouteKm = Math.max(polylineTotalKm, baseTotalKm);

  const passengerTripKm =
    pickupPoint && dropPoint ? distanceBetweenKm(pickupPoint, dropPoint) : totalRouteKm;

  // GoTogether 2 km minimum rule applies when passenger specifies both pickup & drop
  if (pickupPoint && dropPoint && !meetsMinRideDistance(passengerTripKm)) {
    return makeRejectedMatch('below_min_distance', ride, 0, 0, totalRouteKm);
  }

  const corridorRefKm = Math.max(passengerTripKm, totalRouteKm * 0.5);
  const effectiveMaxDetourKm =
    maxDetourKm !== undefined ? maxDetourKm : getRecommendedMaxDetourKm(corridorRefKm);

  // Fast O(1) bounding-box pre-filter before projecting across all polyline segments
  const bbox = computeRouteBoundingBox(routePoints);
  if (bbox) {
    if (pickupPoint && !isPointInExpandedBounds(pickupPoint, bbox, effectiveMaxDetourKm)) {
      return makeRejectedMatch('out_of_bounds', ride, effectiveMaxDetourKm + 1, 0, totalRouteKm);
    }
    if (dropPoint && !isPointInExpandedBounds(dropPoint, bbox, effectiveMaxDetourKm)) {
      return makeRejectedMatch('out_of_bounds', ride, 0, effectiveMaxDetourKm + 1, totalRouteKm);
    }
  }

  const pickupProj = pickupPoint
    ? projectPointOntoRoute(pickupPoint, routePoints, cumDist)
    : {
        segmentIndex: 0,
        t: 0,
        point: routePoints[0],
        distanceKm: 0,
        progressKm: 0,
      };

  const dropProj = dropPoint
    ? projectPointOntoRoute(dropPoint, routePoints, cumDist)
    : {
        segmentIndex: Math.max(0, routePoints.length - 2),
        t: 1,
        point: routePoints[routePoints.length - 1],
        distanceKm: 0,
        progressKm: polylineTotalKm,
      };

  if (pickupProj.distanceKm > effectiveMaxDetourKm) {
    return makeRejectedMatch(
      'pickup_too_far',
      ride,
      pickupProj.distanceKm,
      dropProj.distanceKm,
      totalRouteKm
    );
  }

  if (dropProj.distanceKm > effectiveMaxDetourKm) {
    return makeRejectedMatch(
      'drop_too_far',
      ride,
      pickupProj.distanceKm,
      dropProj.distanceKm,
      totalRouteKm
    );
  }

  // Strict forward direction along the driver's route
  if (pickupPoint && dropPoint && pickupProj.progressKm >= dropProj.progressKm) {
    return makeRejectedMatch(
      'wrong_direction',
      ride,
      pickupProj.distanceKm,
      dropProj.distanceKm,
      totalRouteKm
    );
  }

  const matchedPolylineKm = Math.max(0, dropProj.progressKm - pickupProj.progressKm);
  // Scale matched segment by real road distance if ride.estimatedDistanceKm differs slightly
  const scaleFactor =
    polylineTotalKm > 0 && baseTotalKm > 0 ? baseTotalKm / polylineTotalKm : 1;
  const matchedSegmentKm = matchedPolylineKm * scaleFactor;

  if (pickupPoint && dropPoint && !meetsMinRideDistance(matchedSegmentKm)) {
    return makeRejectedMatch(
      'below_min_distance',
      ride,
      pickupProj.distanceKm,
      dropProj.distanceKm,
      totalRouteKm
    );
  }

  const endpointThresholdKm = Math.max(3, polylineTotalKm * 0.08);
  const pickupNearOrigin = !pickupPoint || pickupProj.progressKm <= endpointThresholdKm;
  const dropNearDest =
    !dropPoint || polylineTotalKm - dropProj.progressKm <= endpointThresholdKm;

  const { matchType, matchLabel } = classifyMatch(pickupNearOrigin, dropNearDest);

  // Driver detour estimate: near start/end is ~1×; mid-route requires leaving & returning (~1.8×)
  const pickupDriverDetour = pickupNearOrigin
    ? pickupProj.distanceKm
    : pickupProj.distanceKm * 1.8;
  const dropDriverDetour = dropNearDest ? dropProj.distanceKm : dropProj.distanceKm * 1.8;
  const estimatedDriverDetourKm = pickupDriverDetour + dropDriverDetour;
  const estimatedDetourMin = Math.round((estimatedDriverDetourKm / AVG_DETOUR_SPEED_KMH) * 60);

  const coverageRatio =
    polylineTotalKm > 0 ? clamp(matchedPolylineKm / polylineTotalKm, 0, 1) : 1;
  const routeCoveragePct = Math.round(coverageRatio * 100);

  // Estimate pickup & drop timestamps along driver's trip duration
  const totalDurationMin =
    ride.estimatedDurationMin ??
    Math.max(5, Math.round((totalRouteKm / DEFAULT_CITY_SPEED_KMH) * 60));
  const pickupFraction =
    polylineTotalKm > 0 ? clamp(pickupProj.progressKm / polylineTotalKm, 0, 1) : 0;
  const dropFraction =
    polylineTotalKm > 0 ? clamp(dropProj.progressKm / polylineTotalKm, 0, 1) : 1;
  const estimatedPickupTime = Math.round(
    ride.departureTime + pickupFraction * totalDurationMin * 60_000
  );
  const estimatedDropTime = Math.round(
    ride.departureTime + dropFraction * totalDurationMin * 60_000
  );

  const suggestedFare = computeSuggestedCorridorFare(ride.pricePerSeat, coverageRatio);

  return {
    matched: true,
    matchType,
    matchLabel,
    pickupDetourKm: roundTo(pickupProj.distanceKm, 1),
    dropDetourKm: roundTo(dropProj.distanceKm, 1),
    estimatedDriverDetourKm: roundTo(estimatedDriverDetourKm, 1),
    estimatedDetourMin,
    pickupPos: roundTo(pickupFraction, 4),
    dropPos: roundTo(dropFraction, 4),
    pickupProjection: pickupPoint ? pickupProj.point : undefined,
    dropProjection: dropPoint ? dropProj.point : undefined,
    matchedSegmentKm: roundTo(matchedSegmentKm, 1),
    totalRouteKm: roundTo(totalRouteKm, 1),
    routeCoveragePct,
    estimatedPickupTime,
    estimatedDropTime,
    suggestedFare,
    score: roundTo(pickupProj.distanceKm + dropProj.distanceKm, 2),
  };
}

/**
 * Evaluates hard eligibility constraints (non-spatial filters) for a candidate ride.
 */
export function evaluateRideEligibility(
  ride: Ride,
  filters: RideSearchFilters = {},
  nowMs = Date.now(),
  skipAvailableSeatsCheck = false
): RideRejectReason | null {
  if (ride.status !== 'active') return 'inactive';
  if (ride.acceptingBookings === false) return 'bookings_paused';
  if (filters.excludeDriverId && ride.driverId === filters.excludeDriverId) return 'own_ride';
  if (filters.excludePastRides && ride.departureTime < nowMs) return 'past_departure';

  if (
    filters.vehicleType &&
    filters.vehicleType !== 'all' &&
    ride.vehicleType !== filters.vehicleType
  ) {
    return 'wrong_vehicle_type';
  }

  const requiredSeats = filters.minSeats ?? 1;
  if (!skipAvailableSeatsCheck && ride.availableSeats < requiredSeats) return 'insufficient_seats';
  if (ride.vehicleType === 'bike' && requiredSeats > 1) return 'bike_seat_limit';

  if (filters.maxPrice !== undefined && ride.pricePerSeat > filters.maxPrice) {
    return 'above_max_price';
  }

  if (
    filters.departureDateStart !== undefined &&
    ride.departureTime < filters.departureDateStart
  ) {
    return 'outside_date_window';
  }
  if (filters.departureDateEnd !== undefined && ride.departureTime > filters.departureDateEnd) {
    return 'outside_date_window';
  }

  if (filters.instantBookingOnly && !ride.instantBooking) return 'not_instant_booking';
  if (filters.verifiedOnly && !ride.driverSnapshot.isVerified) return 'driver_not_verified';

  if (filters.helmetProvidedOnly) {
    const hasHelmet = Boolean(
      ride.preferences?.helmetProvided || ride.vehicleSnapshot.extraHelmetProvided
    );
    if (!hasHelmet) return 'no_helmet';
  }

  if (filters.womenOnly && !ride.preferences?.womenOnly) return 'not_women_only';
  if (filters.luggageAllowedOnly && ride.preferences?.luggageAllowed === false) {
    return 'no_luggage';
  }

  return null;
}

function computeScoreBreakdown(
  ride: Ride,
  match: RideMatchResult,
  filters: RideSearchFilters,
  minPricePerKm: number,
  maxPricePerKm: number
): RideScoreBreakdown {
  // 1. Route Accuracy (0–40 pts)
  const effectiveMaxDetour = filters.maxDetourKm ?? getRecommendedMaxDetourKm(match.totalRouteKm || 50);
  const maxCombinedDetour = Math.max(2, effectiveMaxDetour * 2);
  const detourRatio = clamp(match.score / maxCombinedDetour, 0, 1);
  const exactBonus = match.matchType === 'exact' ? 4 : 0;
  const route = roundTo(clamp(36 * (1 - detourRatio) + exactBonus, 0, 40), 1);

  // 2. Time Proximity (0–25 pts)
  let time = 18; // Neutral score when user didn't pick an exact departure hour
  const referenceTime = filters.preferredDepartureTime;
  if (referenceTime !== undefined) {
    const diffHours = Math.abs((match.estimatedPickupTime ?? ride.departureTime) - referenceTime) / 3_600_000;
    time = roundTo(clamp(25 * Math.exp(-diffHours / 3), 0, 25), 1);
  }

  // 3. Trust & Verification (0–15 pts)
  const verifiedPts = ride.driverSnapshot.isVerified ? 9 : 0;
  const ratingPts =
    ride.driverSnapshot.rating !== null
      ? clamp((ride.driverSnapshot.rating / 5) * 6, 0, 6)
      : 3; // Fair neutral rating score for new poolers
  const trust = roundTo(verifiedPts + ratingPts, 1);

  // 4. Booking Convenience & Mode Fit (0–10 pts)
  let convenience = 0;
  if (ride.instantBooking) convenience += 6;
  const helmetProvided = Boolean(
    ride.preferences?.helmetProvided || ride.vehicleSnapshot.extraHelmetProvided
  );
  if (ride.vehicleType === 'bike') {
    convenience += helmetProvided ? 4 : 1;
  } else {
    convenience += ride.preferences?.luggageAllowed !== false ? 4 : 2;
  }
  convenience = roundTo(clamp(convenience, 0, 10), 1);

  // 5. Price Value (0–10 pts), normalized across matched candidates by fare/km
  const kmForPrice = Math.max(MIN_RIDE_DISTANCE_KM, match.matchedSegmentKm || match.totalRouteKm || 1);
  const pricePerKm = match.suggestedFare / kmForPrice;
  let price = 7;
  if (maxPricePerKm > minPricePerKm) {
    const ratio = clamp((pricePerKm - minPricePerKm) / (maxPricePerKm - minPricePerKm), 0, 1);
    price = roundTo(10 * (1 - ratio), 1);
  }

  return { route, time, trust, convenience, price };
}

function sortRankedRides(list: RankedRide[], sortBy: RideSortOption): RankedRide[] {
  return [...list].sort((a, b) => {
    switch (sortBy) {
      case 'lowest_price':
        return (
          a.match.suggestedFare - b.match.suggestedFare ||
          a.ride.departureTime - b.ride.departureTime
        );
      case 'earliest':
        return (
          (a.match.estimatedPickupTime ?? a.ride.departureTime) -
            (b.match.estimatedPickupTime ?? b.ride.departureTime) ||
          b.matchScore - a.matchScore
        );
      case 'closest_pickup':
        return (
          a.match.pickupDetourKm - b.match.pickupDetourKm ||
          a.match.score - b.match.score
        );
      case 'best_match':
      default:
        return (
          b.matchScore - a.matchScore ||
          a.match.score - b.match.score ||
          a.ride.departureTime - b.ride.departureTime
        );
    }
  });
}

/**
 * Full GoTogether Ride Matching & Ranking Engine.
 *
 * Stage 1: Hard eligibility filters (status, seats, bike 1-pillion cap, date window, preferences)
 * Stage 2: Spatial corridor matching (bounding box + segment projection + direction + 2 km rule)
 * Stage 3: Multi-factor scoring (0–100) across route, time, trust, convenience, and price value
 * Stage 4: Deterministic sorting (`best_match`, `earliest`, `lowest_price`, `closest_pickup`)
 */
export function matchAndRankRides(
  rides: Ride[],
  filters: RideSearchFilters = {},
  nowMs = Date.now()
): RankedRide[] {
  const candidates: { ride: Ride; match: RideMatchResult; pricePerKm: number }[] = [];

  for (const ride of rides) {
    if (evaluateRideEligibility(ride, filters, nowMs) !== null) continue;

    const match = matchRideToSearch(
      ride,
      filters.originPoint,
      filters.destinationPoint,
      filters.maxDetourKm
    );
    if (!match.matched) continue;

    const kmForPrice = Math.max(
      MIN_RIDE_DISTANCE_KM,
      match.matchedSegmentKm || match.totalRouteKm || 1
    );
    candidates.push({
      ride,
      match,
      pricePerKm: match.suggestedFare / kmForPrice,
    });
  }

  if (candidates.length === 0) return [];

  let minPricePerKm = candidates[0].pricePerKm;
  let maxPricePerKm = candidates[0].pricePerKm;
  for (let i = 1; i < candidates.length; i++) {
    const p = candidates[i].pricePerKm;
    if (p < minPricePerKm) minPricePerKm = p;
    if (p > maxPricePerKm) maxPricePerKm = p;
  }

  const ranked: RankedRide[] = candidates.map(({ ride, match }) => {
    const scoreBreakdown = computeScoreBreakdown(
      ride,
      match,
      filters,
      minPricePerKm,
      maxPricePerKm
    );
    const total =
      scoreBreakdown.route +
      scoreBreakdown.time +
      scoreBreakdown.trust +
      scoreBreakdown.convenience +
      scoreBreakdown.price;

    return {
      ride,
      match,
      matchScore: Math.round(clamp(total, 0, 100)),
      scoreBreakdown,
    };
  });

  const defaultSort: RideSortOption =
    filters.originPoint || filters.destinationPoint ? 'best_match' : 'earliest';

  return sortRankedRides(ranked, filters.sortBy ?? defaultSort);
}

/**
 * Exact spec weighted 0–100 score formula:
 *   score =
 *     0.35 * detourScore +
 *     0.25 * pickupProximityScore +
 *     0.15 * timeMatchScore +
 *     0.15 * driverTrustScore +
 *     0.10 * priceScore
 */
export function computeWeightedMatchScore(params: {
  detourSec: number;
  maxDetourSec: number;
  pickupDetourKm: number;
  maxCorridorKm: number;
  estimatedPickupTime: number;
  preferredDepartureTime?: number;
  isVerified: boolean;
  rating: number | null;
  pricePerKm: number;
  minPricePerKm: number;
  maxPricePerKm: number;
}): { matchScore: number; breakdown: ThreeStageScoreBreakdown } {
  const maxDet = Math.max(60, params.maxDetourSec);
  const detourScore = clamp(100 * (1 - params.detourSec / maxDet), 0, 100);

  const maxCorr = Math.max(0.5, params.maxCorridorKm);
  const pickupProximityScore = clamp(100 * (1 - params.pickupDetourKm / maxCorr), 0, 100);

  let timeMatchScore = 75; // Neutral score when no specific preferred hour is requested
  if (params.preferredDepartureTime !== undefined) {
    const diffHours = Math.abs(params.estimatedPickupTime - params.preferredDepartureTime) / 3_600_000;
    timeMatchScore = clamp(100 * Math.exp(-diffHours / 3), 0, 100);
  }

  const verifiedComponent = params.isVerified ? 55 : 10;
  const ratingComponent = params.rating !== null ? clamp((params.rating / 5) * 45, 0, 45) : 25;
  const driverTrustScore = clamp(verifiedComponent + ratingComponent, 0, 100);

  let priceScore = 75;
  if (params.maxPricePerKm > params.minPricePerKm) {
    const ratio = clamp(
      (params.pricePerKm - params.minPricePerKm) / (params.maxPricePerKm - params.minPricePerKm),
      0,
      1
    );
    priceScore = clamp(100 * (1 - ratio), 0, 100);
  }

  const weighted =
    0.35 * detourScore +
    0.25 * pickupProximityScore +
    0.15 * timeMatchScore +
    0.15 * driverTrustScore +
    0.1 * priceScore;

  return {
    matchScore: Math.round(clamp(weighted, 0, 100)),
    breakdown: {
      detourScore: roundTo(detourScore, 1),
      pickupProximityScore: roundTo(pickupProximityScore, 1),
      timeMatchScore: roundTo(timeMatchScore, 1),
      driverTrustScore: roundTo(driverTrustScore, 1),
      priceScore: roundTo(priceScore, 1),
      route: roundTo(0.35 * detourScore + 0.25 * pickupProximityScore, 1),
      time: roundTo(0.15 * timeMatchScore, 1),
      trust: roundTo(0.15 * driverTrustScore, 1),
      convenience: 0,
      price: roundTo(0.1 * priceScore, 1),
    },
  };
}

/**
 * Full 3-Stage GoTogether Ride Matching Pipeline (Firestore-friendly + Pure/Testable):
 *
 * - Stage 1: Corridor Pre-Filter & Direction Check (`pickupPos < dropPos`), top `25` by distance
 * - Stage 2: Exact Sweep-Line Interval Seat Availability (`[pickupPos, dropPos)`)
 * - Stage 3: Parallel Road-Network Insertion Detour (`Promise.allSettled`), max-detour cutoff,
 *            and exact weighted 0–100 ranking score
 */
export async function runThreeStageRideMatching(
  rides: Ride[],
  filters: RideSearchFilters = {},
  options: ThreeStageMatchOptions = {}
): Promise<RankedRide[]> {
  const nowMs = options.nowMs ?? Date.now();
  const requestedSeats = filters.minSeats ?? 1;
  const maxCandidates = options.maxCandidates ?? DEFAULT_MAX_STAGE1_CANDIDATES;
  const maxCorridorKm =
    options.maxCorridorMeters !== undefined
      ? options.maxCorridorMeters / 1000
      : filters.maxCorridorMeters !== undefined
        ? filters.maxCorridorMeters / 1000
        : filters.maxDetourKm;

  const hasBothPoints = Boolean(filters.originPoint && filters.destinationPoint);

  // ---------------- STAGE 1: Corridor Pre-Filter & Direction Check ----------------
  const stage1: { ride: Ride; match: RideMatchResult }[] = [];

  for (const ride of rides) {
    // Hard non-spatial eligibility (allow interval seat check in Stage 2 when fetcher is provided)
    const deferSeatCheck = Boolean(options.getBookingsForRide && hasBothPoints);
    const reject = evaluateRideEligibility(ride, filters, nowMs, deferSeatCheck);
    if (reject !== null) continue;

    // Enforce 2 km rule on published rides themselves
    if (
      ride.estimatedDistanceKm !== undefined &&
      !meetsMinRideDistance(ride.estimatedDistanceKm)
    ) {
      continue;
    }

    // Enforce bike max 1 pillion seat even when Stage 2 fetcher is enabled
    if (ride.vehicleType === 'bike' && requestedSeats > MAX_BIKE_SEATS) continue;

    const match = matchRideToSearch(
      ride,
      filters.originPoint,
      filters.destinationPoint,
      maxCorridorKm
    );
    if (!match.matched) continue;

    stage1.push({ ride, match });
  }

  // Sort by (pickupDist + dropDist) ASC and keep top 25 candidates
  stage1.sort((a, b) => a.match.score - b.match.score);
  const topCandidates = stage1.slice(0, maxCandidates);

  if (topCandidates.length === 0) return [];

  // ---------------- STAGE 2: Interval Seat Availability Check ----------------
  const stage2: { ride: Ride; match: RideMatchResult; availableSeatsForSegment: number }[] = [];

  if (options.getBookingsForRide && hasBothPoints) {
    const bookingResults = await Promise.allSettled(
      topCandidates.map((entry) => options.getBookingsForRide!(entry.ride.id))
    );

    for (let i = 0; i < topCandidates.length; i++) {
      const candidate = topCandidates[i];
      const settled = bookingResults[i];
      if (settled.status !== 'fulfilled') {
        // Fallback safely to ride.availableSeats if booking lookup fails
        if (candidate.ride.availableSeats >= requestedSeats) {
          stage2.push({
            ...candidate,
            availableSeatsForSegment: candidate.ride.availableSeats,
          });
        }
        continue;
      }

      const availability = checkIntervalSeatAvailability(
        candidate.ride.totalSeats,
        settled.value,
        candidate.match.pickupPos,
        candidate.match.dropPos,
        requestedSeats
      );
      if (availability.available) {
        stage2.push({
          ...candidate,
          availableSeatsForSegment: availability.availableSeatsForSegment,
        });
      }
    }
  } else {
    for (const candidate of topCandidates) {
      if (candidate.ride.availableSeats >= requestedSeats) {
        stage2.push({
          ...candidate,
          availableSeatsForSegment: candidate.ride.availableSeats,
        });
      }
    }
  }

  if (stage2.length === 0) return [];

  // ---------------- STAGE 3: Parallel Best-Insertion Detour & Weighted Ranking ----------------
  const surviving: {
    ride: Ride;
    match: RideMatchResult;
    detourSec: number;
    maxDetourSec: number;
    pricePerKm: number;
  }[] = [];

  if (options.calculateInsertionDetour && filters.originPoint && filters.destinationPoint) {
    const detourResults = await Promise.allSettled(
      stage2.map((entry) => {
        const estimatedSec = entry.ride.estimatedDurationMin
          ? entry.ride.estimatedDurationMin * 60
          : 0;
        const originalDurationSec = Math.max(entry.ride.totalDurationSec ?? 0, estimatedSec);
        return options.calculateInsertionDetour!({
          ride: entry.ride,
          origin: entry.ride.origin,
          pickup: filters.originPoint!,
          drop: filters.destinationPoint!,
          destination: entry.ride.destination,
          originalDurationSec,
        });
      })
    );

    for (let i = 0; i < stage2.length; i++) {
      const entry = stage2[i];
      const maxDetourSec = entry.ride.maxDetourSec ?? DEFAULT_MAX_DETOUR_SEC;
      const settled = detourResults[i];
      const closelyOnRoute =
        entry.match.pickupDetourKm <= 2.5 && entry.match.dropDetourKm <= 2.5;
      const extremeDetourCapSec = Math.max(maxDetourSec * 2, 2400);

      let detourSec: number;
      let detourMinutes: number;
      if (closelyOnRoute) {
        // Points directly along the driver's saved route polyline need almost zero detour;
        // avoid letting OSRM's alternate-road timing baseline distort or drop corridor matches.
        detourSec = Math.max(0, entry.match.estimatedDetourMin * 60);
        detourMinutes = entry.match.estimatedDetourMin;
      } else if (settled.status === 'fulfilled' && settled.value.provider !== 'estimate') {
        detourSec = Math.max(0, Math.round(settled.value.detourSec));
        detourMinutes = Math.round(detourSec / 60);
      } else {
        // Fallback to geometric polyline detour when routing API is unreachable or returns estimate
        detourSec = Math.max(0, entry.match.estimatedDetourMin * 60);
        detourMinutes = entry.match.estimatedDetourMin;
      }

      // Stage 1 already confirmed both pickup & drop sit inside the route corridor in forward
      // order (A -> F -> H -> Z). Keep detour as a ranking signal instead of silently hiding
      // valid intermediate-town matches due to minor town-center entry time.
      if (detourSec > extremeDetourCapSec) continue;

      const kmForPrice = Math.max(
        MIN_RIDE_DISTANCE_KM,
        entry.match.matchedSegmentKm || entry.match.totalRouteKm || 1
      );

      surviving.push({
        ride: entry.ride,
        match: {
          ...entry.match,
          detourSec,
          detourMinutes,
          estimatedDetourMin: detourMinutes,
          availableSeatsForSegment: entry.availableSeatsForSegment,
        },
        detourSec,
        maxDetourSec,
        pricePerKm: entry.match.suggestedFare / kmForPrice,
      });
    }
  } else {
    for (const entry of stage2) {
      const maxDetourSec = entry.ride.maxDetourSec ?? DEFAULT_MAX_DETOUR_SEC;
      const detourSec = Math.max(0, entry.match.estimatedDetourMin * 60);
      if (detourSec > Math.max(maxDetourSec * 2, 2400)) continue;

      const kmForPrice = Math.max(
        MIN_RIDE_DISTANCE_KM,
        entry.match.matchedSegmentKm || entry.match.totalRouteKm || 1
      );

      surviving.push({
        ride: entry.ride,
        match: {
          ...entry.match,
          detourSec,
          detourMinutes: entry.match.estimatedDetourMin,
          availableSeatsForSegment: entry.availableSeatsForSegment,
        },
        detourSec,
        maxDetourSec,
        pricePerKm: entry.match.suggestedFare / kmForPrice,
      });
    }
  }

  if (surviving.length === 0) return [];

  let minPricePerKm = surviving[0].pricePerKm;
  let maxPricePerKm = surviving[0].pricePerKm;
  for (let i = 1; i < surviving.length; i++) {
    const p = surviving[i].pricePerKm;
    if (p < minPricePerKm) minPricePerKm = p;
    if (p > maxPricePerKm) maxPricePerKm = p;
  }

  const effectiveMaxCorridorKm =
    maxCorridorKm ?? getRecommendedMaxDetourKm(surviving[0].match.totalRouteKm || 50);

  const ranked: RankedRide[] = surviving.map((entry) => {
    const { matchScore, breakdown } = computeWeightedMatchScore({
      detourSec: entry.detourSec,
      maxDetourSec: entry.maxDetourSec,
      pickupDetourKm: entry.match.pickupDetourKm,
      maxCorridorKm: effectiveMaxCorridorKm,
      estimatedPickupTime: entry.match.estimatedPickupTime ?? entry.ride.departureTime,
      preferredDepartureTime: filters.preferredDepartureTime,
      isVerified: entry.ride.driverSnapshot.isVerified,
      rating: entry.ride.driverSnapshot.rating,
      pricePerKm: entry.pricePerKm,
      minPricePerKm,
      maxPricePerKm,
    });

    return {
      ride: entry.ride,
      match: entry.match,
      matchScore,
      scoreBreakdown: {
        route: breakdown.route,
        time: breakdown.time,
        trust: breakdown.trust,
        convenience: breakdown.convenience,
        price: breakdown.price,
      },
    };
  });

  const defaultSort: RideSortOption =
    filters.originPoint || filters.destinationPoint ? 'best_match' : 'earliest';

  return sortRankedRides(ranked, filters.sortBy ?? defaultSort);
}
