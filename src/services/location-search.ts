import { LocationPoint } from '@/types/models';
import {
  computeGeohash,
  distanceBetweenKm,
  encodePolyline,
  type LatLng,
} from '@/utils/ride-matching';

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || '';
/** Easily swappable routing server URL (public OSRM, self-hosted OSRM, or proxy). */
const ROUTING_API_URL = (
  process.env.EXPO_PUBLIC_ROUTING_API_URL?.trim() || 'https://router.project-osrm.org'
).replace(/\/+$/, '');

export const isGoogleMapsConfigured = Boolean(GOOGLE_MAPS_API_KEY);
export const activeLocationProvider = isGoogleMapsConfigured ? 'google' : 'photon_osrm';
export const activeRoutingApiUrl = ROUTING_API_URL;

export interface RouteResult {
  distanceKm: number;
  durationMin: number;
  polyline: string;
  provider: 'google' | 'osrm' | 'estimate';
}

export interface RouteMetrics {
  distanceKm: number;
  durationSec: number;
  durationMin: number;
  polyline: string;
  /** GeoJSON LineString coordinates: `[longitude, latitude][]` */
  coordinates: [number, number][];
  provider: 'google' | 'osrm' | 'estimate';
}

export interface InsertionDetourResult {
  detourSec: number;
  detourMinutes: number;
  newDurationSec: number;
  newDistanceKm: number;
  provider: 'osrm' | 'estimate';
}

const placeCache = new Map<string, LocationPoint[]>();
const routeCache = new Map<string, RouteResult>();
const metricsCache = new Map<string, RouteMetrics>();
const detourCache = new Map<string, InsertionDetourResult>();

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state?: string;
    country?: string;
    street?: string;
    district?: string;
  };
}

interface GooglePlacePrediction {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: {
      mainText?: { text?: string };
      secondaryText?: { text?: string };
    };
  };
}

function buildLocationPoint(input: {
  name: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  placeId?: string;
}): LocationPoint {
  return {
    ...input,
    geohash: computeGeohash(input.latitude, input.longitude),
  };
}

async function searchPlacesWithPhoton(
  query: string,
  signal?: AbortSignal
): Promise<LocationPoint[]> {
  // India center bias for fast, accurate Indian intercity & local search
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    query
  )}&lat=20.5937&lon=78.9629&limit=6&lang=en`;

  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'GoTogetherApp/1.0 (mobile)',
    },
  });

  if (!response.ok) {
    throw new Error('Unable to search places right now. Please try again.');
  }

  const data = (await response.json()) as { features?: PhotonFeature[] };
  const features = data.features ?? [];

  return features
    .map((feature): LocationPoint | null => {
      const coords = feature.geometry?.coordinates;
      const props = feature.properties;
      if (!coords || coords.length < 2 || !props) return null;

      const [longitude, latitude] = coords;
      const city = props.city || props.town || props.village || props.county || props.name || '';
      const name = props.name || city;
      const addressParts = [props.district, props.street, city, props.state, props.country]
        .filter((part): part is string => Boolean(part))
        .filter((part, index, arr) => arr.indexOf(part) === index);

      return buildLocationPoint({
        name,
        city,
        address: addressParts.join(', ') || name,
        latitude,
        longitude,
        placeId: props.osm_id ? `osm:${props.osm_type ?? 'N'}${props.osm_id}` : undefined,
      });
    })
    .filter((item): item is LocationPoint => item !== null);
}

async function searchPlacesWithGoogle(
  query: string,
  signal?: AbortSignal
): Promise<LocationPoint[]> {
  const autoRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
    },
    body: JSON.stringify({
      input: query,
      includedRegionCodes: ['in'],
    }),
  });

  if (!autoRes.ok) {
    throw new Error('Unable to search places right now. Please try again.');
  }

  const autoData = (await autoRes.json()) as { suggestions?: GooglePlacePrediction[] };
  const predictions = (autoData.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<GooglePlacePrediction['placePrediction']> => Boolean(p?.placeId))
    .slice(0, 5);

  const detailed = await Promise.all(
    predictions.map(async (pred): Promise<LocationPoint | null> => {
      const detailRes = await fetch(
        `https://places.googleapis.com/v1/places/${pred.placeId}`,
        {
          signal,
          headers: {
            'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
            'X-Goog-FieldMask': 'id,displayName,formattedAddress,location,addressComponents',
          },
        }
      );
      if (!detailRes.ok) return null;
      const details = (await detailRes.json()) as {
        id?: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        addressComponents?: { longText?: string; types?: string[] }[];
      };

      const lat = details.location?.latitude;
      const lng = details.location?.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') return null;

      const locality = details.addressComponents?.find(
        (c) => c.types?.includes('locality') || c.types?.includes('administrative_area_level_2')
      )?.longText;

      const name =
        details.displayName?.text ||
        pred.structuredFormat?.mainText?.text ||
        pred.text?.text ||
        'Selected Place';

      return buildLocationPoint({
        name,
        city: locality || name,
        address: details.formattedAddress || pred.text?.text || name,
        latitude: lat,
        longitude: lng,
        placeId: details.id || pred.placeId,
      });
    })
  );

  return detailed.filter((item): item is LocationPoint => item !== null);
}

/**
 * Accurate place autocomplete with exact coordinates.
 * Uses Google Places API (New) if EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is configured,
 * otherwise uses 100% free Photon (OpenStreetMap) with India bias.
 */
export async function searchPlaces(
  rawQuery: string,
  signal?: AbortSignal
): Promise<LocationPoint[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const cacheKey = `${activeLocationProvider}:${query.toLowerCase()}`;
  const cached = placeCache.get(cacheKey);
  if (cached) return cached;

  let results: LocationPoint[];
  if (isGoogleMapsConfigured) {
    try {
      results = await searchPlacesWithGoogle(query, signal);
    } catch {
      results = await searchPlacesWithPhoton(query, signal);
    }
  } else {
    results = await searchPlacesWithPhoton(query, signal);
  }

  placeCache.set(cacheKey, results);
  return results;
}

async function computeRouteWithOSRM(
  origin: LocationPoint,
  destination: LocationPoint
): Promise<RouteResult> {
  const url = `${ROUTING_API_URL}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=polyline`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'GoTogetherApp/1.0 (mobile)',
    },
  });

  if (!response.ok) {
    throw new Error('Unable to calculate driving route right now. Please try again.');
  }

  const data = (await response.json()) as {
    routes?: { distance?: number; duration?: number; geometry?: string }[];
  };
  const route = data.routes?.[0];
  if (!route || typeof route.distance !== 'number' || typeof route.duration !== 'number') {
    throw new Error('No driving route found');
  }

  return {
    distanceKm: Number((route.distance / 1000).toFixed(1)),
    durationMin: Math.max(1, Math.round(route.duration / 60)),
    polyline: route.geometry || '',
    provider: 'osrm',
  };
}

async function computeRouteWithGoogle(
  origin: LocationPoint,
  destination: LocationPoint
): Promise<RouteResult> {
  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
    },
    body: JSON.stringify({
      origin: {
        location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } },
      },
      destination: {
        location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } },
      },
      travelMode: 'DRIVE',
    }),
  });

  if (!response.ok) {
    throw new Error('Unable to calculate driving route right now. Please try again.');
  }

  const data = (await response.json()) as {
    routes?: { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }[];
  };
  const route = data.routes?.[0];
  if (!route || typeof route.distanceMeters !== 'number') {
    throw new Error('No driving route found');
  }

  const durationSeconds = Number((route.duration || '0s').replace('s', '')) || 0;
  return {
    distanceKm: Number((route.distanceMeters / 1000).toFixed(1)),
    durationMin: Math.max(1, Math.round(durationSeconds / 60)),
    polyline: route.polyline?.encodedPolyline || '',
    provider: 'google',
  };
}

/**
 * Computes real road distance, ETA, and encoded polyline between two coordinates.
 * Uses Google Routes API when key is configured, otherwise free OSRM (no key needed).
 */
export async function computeDrivingRoute(
  origin: LocationPoint,
  destination: LocationPoint
): Promise<RouteResult> {
  const cacheKey = `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}->${destination.latitude.toFixed(4)},${destination.longitude.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  let result: RouteResult;
  try {
    result = isGoogleMapsConfigured
      ? await computeRouteWithGoogle(origin, destination)
      : await computeRouteWithOSRM(origin, destination);
  } catch {
    const fallbackKm = Number(distanceBetweenKm(origin, destination).toFixed(1));
    result = {
      distanceKm: fallbackKm,
      durationMin: Math.max(5, Math.round((fallbackKm / 45) * 60)),
      polyline: '',
      provider: 'estimate',
    };
  }

  routeCache.set(cacheKey, result);
  return result;
}

export interface RouteAlternative extends RouteResult {
  id: string;
  label: string;
  tag: string;
}

/**
 * Fetches up to 3 real driving route alternatives via free OSRM (or single route from Google).
 */
export async function computeAlternativeRoutes(
  origin: LocationPoint,
  destination: LocationPoint
): Promise<RouteAlternative[]> {
  if (isGoogleMapsConfigured) {
    const single = await computeDrivingRoute(origin, destination);
    return [{ ...single, id: 'route-0', label: 'Primary Route', tag: 'Fastest' }];
  }

  try {
    const url = `${ROUTING_API_URL}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=polyline&alternatives=true`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GoTogetherApp/1.0 (mobile)',
      },
    });
    if (!response.ok) throw new Error('Unable to load route options right now.');
    const data = (await response.json()) as {
      routes?: { distance?: number; duration?: number; geometry?: string; legs?: { summary?: string }[] }[];
    };
    const list = (data.routes ?? []).slice(0, 3);
    if (list.length === 0) throw new Error('No routes');

    const tags = ['Fastest', 'Alternative', 'Option 3'];
    return list.map((route, idx) => ({
      id: `route-${idx}`,
      label: route.legs?.[0]?.summary?.trim() || (idx === 0 ? 'Primary Highway' : `Route Option ${idx + 1}`),
      tag: tags[idx] || `Option ${idx + 1}`,
      distanceKm: Number(((route.distance ?? 0) / 1000).toFixed(1)),
      durationMin: Math.max(1, Math.round((route.duration ?? 0) / 60)),
      polyline: route.geometry || '',
      provider: 'osrm' as const,
    }));
  } catch {
    const fallback = await computeDrivingRoute(origin, destination);
    return [{ ...fallback, id: 'route-0', label: 'Estimated Route', tag: 'Direct' }];
  }
}

/**
 * Simplifies dense polylines with a fast radial-distance filter while preserving start/end.
 * Keeps Firestore ride documents compact (< ~5 KB) while retaining highway curve fidelity.
 */
function simplifyCoordinates(points: LatLng[], minSpacingKm = 0.25, maxPoints = 350): LatLng[] {
  if (points.length <= 2) return points;
  const kept: LatLng[] = [points[0]];
  let lastKept = points[0];

  for (let i = 1; i < points.length - 1; i++) {
    if (distanceBetweenKm(lastKept, points[i]) >= minSpacingKm) {
      kept.push(points[i]);
      lastKept = points[i];
    }
  }
  kept.push(points[points.length - 1]);

  if (kept.length <= maxPoints) return kept;

  const stride = (kept.length - 1) / (maxPoints - 1);
  const reduced: LatLng[] = [];
  for (let i = 0; i < maxPoints; i++) {
    reduced.push(kept[Math.round(i * stride)]);
  }
  return reduced;
}

async function fetchWithTimeout(url: string, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GoTogetherApp/1.0 (mobile)',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Computes road distance (km), exact duration (seconds), simplified polyline,
 * and GeoJSON LineString coordinates (`[lng, lat][]`) for any ordered waypoint sequence.
 * Uses `EXPO_PUBLIC_ROUTING_API_URL` (defaults to public OSRM).
 */
export async function getRouteMetrics(waypoints: LatLng[]): Promise<RouteMetrics> {
  if (waypoints.length < 2) {
    throw new Error('At least two waypoints are required to calculate route metrics.');
  }

  const cacheKey = waypoints
    .map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`)
    .join('->');
  const cached = metricsCache.get(cacheKey);
  if (cached) return cached;

  try {
    const coordStr = waypoints.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const url = `${ROUTING_API_URL}/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;
    const response = await fetchWithTimeout(url, 5000);
    if (!response.ok) {
      throw new Error(`Routing API failed (${response.status})`);
    }
    const data = (await response.json()) as {
      routes?: {
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }[];
    };
    const route = data.routes?.[0];
    if (!route || typeof route.distance !== 'number' || typeof route.duration !== 'number') {
      throw new Error('No road route found between waypoints.');
    }

    const rawCoords = route.geometry?.coordinates ?? [];
    const latLngPoints: LatLng[] =
      rawCoords.length >= 2
        ? rawCoords.map(([lng, lat]) => ({ latitude: lat, longitude: lng }))
        : waypoints;
    const simplified = simplifyCoordinates(latLngPoints);

    const metrics: RouteMetrics = {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationSec: Math.max(0, Math.round(route.duration)),
      durationMin: Math.max(1, Math.round(route.duration / 60)),
      polyline: encodePolyline(simplified),
      coordinates: simplified.map((p) => [p.longitude, p.latitude]),
      provider: 'osrm',
    };
    metricsCache.set(cacheKey, metrics);
    return metrics;
  } catch {
    // Graceful Haversine estimate when routing server is unreachable or rate-limited
    let totalKm = 0;
    for (let i = 1; i < waypoints.length; i++) {
      totalKm += distanceBetweenKm(waypoints[i - 1], waypoints[i]);
    }
    const roadEstKm = Number((totalKm * 1.22).toFixed(2));
    const estDurationSec = Math.max(60, Math.round((roadEstKm / 45) * 3600));
    const fallback: RouteMetrics = {
      distanceKm: roadEstKm,
      durationSec: estDurationSec,
      durationMin: Math.max(1, Math.round(estDurationSec / 60)),
      polyline: encodePolyline(waypoints),
      coordinates: waypoints.map((p) => [p.longitude, p.latitude]),
      provider: 'estimate',
    };
    return fallback;
  }
}

/**
 * Calculates the real road-network insertion detour for adding a passenger's
 * pickup and drop-off into an existing driver trip:
 *   `origin -> pickup -> drop -> destination`
 * Omits duplicate adjacent waypoints when pickup ≈ origin or drop ≈ destination (< 0.15 km).
 */
export async function calculateInsertionDetour(
  origin: LatLng,
  pickup: LatLng,
  drop: LatLng,
  destination: LatLng,
  originalDurationSec: number
): Promise<InsertionDetourResult> {
  const key = [origin, pickup, drop, destination]
    .map((p) => `${p.latitude.toFixed(3)},${p.longitude.toFixed(3)}`)
    .join('|');
  const cached = detourCache.get(key);
  if (cached) return cached;

  // Deduplicate waypoints that are essentially identical (< 150 m)
  const waypoints: LatLng[] = [origin];
  if (distanceBetweenKm(origin, pickup) > 0.15) waypoints.push(pickup);
  if (distanceBetweenKm(waypoints[waypoints.length - 1], drop) > 0.15) waypoints.push(drop);
  if (distanceBetweenKm(waypoints[waypoints.length - 1], destination) > 0.15) {
    waypoints.push(destination);
  }

  // Exact same origin & destination with no intermediate detour
  if (waypoints.length <= 2) {
    const zero: InsertionDetourResult = {
      detourSec: 0,
      detourMinutes: 0,
      newDurationSec: Math.max(0, Math.round(originalDurationSec)),
      newDistanceKm: Number(distanceBetweenKm(origin, destination).toFixed(2)),
      provider: 'osrm',
    };
    detourCache.set(key, zero);
    return zero;
  }

  const metrics = await getRouteMetrics(waypoints);
  const detourSec = Math.max(0, metrics.durationSec - Math.max(0, Math.round(originalDurationSec)));

  const result: InsertionDetourResult = {
    detourSec,
    detourMinutes: Math.round(detourSec / 60),
    newDurationSec: metrics.durationSec,
    newDistanceKm: metrics.distanceKm,
    provider: metrics.provider === 'estimate' ? 'estimate' : 'osrm',
  };

  if (metrics.provider === 'osrm') {
    detourCache.set(key, result);
  }
  return result;
}
