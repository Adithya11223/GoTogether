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
  signal?: AbortSignal,
  bias?: { latitude: number; longitude: number }
): Promise<LocationPoint[]> {
  // Restrict to India bounding box and bias around user's real GPS position when available
  const lat = bias ? bias.latitude : 20.5937;
  const lon = bias ? bias.longitude : 78.9629;
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    query
  )}&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&bbox=68.1,6.5,97.4,35.7&limit=10&lang=en`;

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
      const propsExt = props as PhotonFeature['properties'] & {
        locality?: string;
        postcode?: string;
        county?: string;
      };
      const villageOrTown =
        props.city || props.town || props.village || propsExt.locality || propsExt.county || props.name || '';
      const name = props.name || props.street || props.village || villageOrTown;
      const addressParts = [
        props.street,
        props.district,
        props.village && props.village !== name ? props.village : undefined,
        villageOrTown && villageOrTown !== name ? villageOrTown : undefined,
        props.state,
        propsExt.postcode,
      ]
        .filter((part): part is string => Boolean(part))
        .filter((part, index, arr) => arr.indexOf(part) === index);

      return buildLocationPoint({
        name,
        city: villageOrTown || name,
        address: addressParts.join(', ') || name,
        latitude,
        longitude,
        placeId: props.osm_id ? `osm:${props.osm_type ?? 'N'}${props.osm_id}` : undefined,
      });
    })
    .filter((item): item is LocationPoint => item !== null);
}

async function searchPlacesWithNominatim(
  query: string,
  signal?: AbortSignal
): Promise<LocationPoint[]> {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    query
  )}&format=json&addressdetails=1&countrycodes=in&limit=8&accept-language=en`;
  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'GoTogetherApp/1.0 (mobile)',
    },
  });
  if (!response.ok) return [];
  const rows = (await response.json()) as {
    place_id?: number;
    lat?: string;
    lon?: string;
    name?: string;
    display_name?: string;
    address?: {
      city?: string;
      town?: string;
      village?: string;
      hamlet?: string;
      isolated_dwelling?: string;
      locality?: string;
      neighbourhood?: string;
      suburb?: string;
      municipality?: string;
      county?: string;
      state_district?: string;
      state?: string;
      postcode?: string;
      road?: string;
    };
  }[];

  return rows
    .map((r): LocationPoint | null => {
      const latitude = Number(r.lat);
      const longitude = Number(r.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      const addr = r.address ?? {};
      const village =
        addr.hamlet ||
        addr.village ||
        addr.isolated_dwelling ||
        addr.locality ||
        addr.neighbourhood ||
        addr.suburb;
      const city =
        addr.city ||
        addr.town ||
        village ||
        addr.municipality ||
        addr.county ||
        addr.state_district ||
        '';
      const name = r.name || village || addr.road || city || 'Selected Place';
      const addressParts = [
        addr.road && addr.road !== name ? addr.road : undefined,
        village && village !== name ? village : undefined,
        addr.county && addr.county !== name ? addr.county : undefined,
        addr.state_district && addr.state_district !== addr.county ? addr.state_district : undefined,
        addr.state,
        addr.postcode,
      ]
        .filter((part): part is string => Boolean(part))
        .filter((part, index, arr) => arr.indexOf(part) === index);

      return buildLocationPoint({
        name,
        city: city || name,
        address: addressParts.join(', ') || r.display_name || name,
        latitude,
        longitude,
        placeId: r.place_id ? `nom:${r.place_id}` : undefined,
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
 * Accurate place autocomplete covering cities, towns, villages, hamlets, mandals,
 * PIN codes, and landmarks across India.
 * Merges Photon (India bbox + GPS bias) and Nominatim (`countrycodes=in`) in parallel
 * so small Indian villages never get buried behind unrelated results.
 */
export async function searchPlaces(
  rawQuery: string,
  signal?: AbortSignal,
  bias?: { latitude: number; longitude: number }
): Promise<LocationPoint[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const biasKey = bias ? `${bias.latitude.toFixed(1)},${bias.longitude.toFixed(1)}` : 'in';
  const cacheKey = `${activeLocationProvider}:${biasKey}:${query.toLowerCase()}`;
  const cached = placeCache.get(cacheKey);
  if (cached) return cached;

  let results: LocationPoint[] = [];
  if (isGoogleMapsConfigured) {
    try {
      results = await searchPlacesWithGoogle(query, signal);
    } catch {
      results = await searchPlacesWithPhoton(query, signal, bias);
    }
  } else {
    const [photonSettled, nomSettled] = await Promise.allSettled([
      searchPlacesWithPhoton(query, signal, bias),
      searchPlacesWithNominatim(query, signal),
    ]);

    const merged: LocationPoint[] = [];
    const seen = new Set<string>();
    const addUnique = (items: LocationPoint[]) => {
      for (const item of items) {
        // Dedupe places within ~110 m of each other
        const key = `${item.latitude.toFixed(3)},${item.longitude.toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
    };

    if (photonSettled.status === 'fulfilled') addUnique(photonSettled.value);
    if (nomSettled.status === 'fulfilled') addUnique(nomSettled.value);

    const lowerQ = query.toLowerCase();
    const isInIndia = (pt: LocationPoint) =>
      pt.latitude >= 6.4 && pt.latitude <= 37.2 && pt.longitude >= 68.0 && pt.longitude <= 97.6;
    const indiaOnly = merged.filter(isInIndia);
    const pool = indiaOnly.length > 0 ? indiaOnly : merged;

    // Prioritize exact/prefix village name matches, then proximity to user's GPS
    pool.sort((a, b) => {
      const aExact = a.name.toLowerCase() === lowerQ ? 0 : a.name.toLowerCase().startsWith(lowerQ) ? 1 : 2;
      const bExact = b.name.toLowerCase() === lowerQ ? 0 : b.name.toLowerCase().startsWith(lowerQ) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      if (bias) {
        return distanceBetweenKm(bias, a) - distanceBetweenKm(bias, b);
      }
      return 0;
    });

    results = pool.slice(0, 10);
  }

  if (results.length > 0) {
    placeCache.set(cacheKey, results);
  }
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

interface OsrmRouteRow {
  distance?: number;
  duration?: number;
  geometry?: string;
  legs?: {
    summary?: string;
    steps?: { name?: string; ref?: string; distance?: number }[];
  }[];
}

function extractViaSummary(route: OsrmRouteRow, fallback: string): string {
  const roadTotals = new Map<string, number>();
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      const ref = (step.ref || '').split(';')[0].trim();
      const name = (step.name || '').trim();
      const label = ref && name && !name.includes(ref) ? `${ref} (${name})` : ref || name;
      if (!label || label.length < 2) continue;
      roadTotals.set(label, (roadTotals.get(label) ?? 0) + (step.distance ?? 0));
    }
  }
  const topRoads = Array.from(roadTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 2);
  if (topRoads.length > 0) {
    return topRoads.join(' · ');
  }
  const legSummary = route.legs?.map((l) => l.summary?.trim()).filter(Boolean).join(' · ');
  return legSummary || fallback;
}

/**
 * Fetches up to 4 real distinct driving route alternatives between origin & destination,
 * enriched with real highway/road `via` names extracted from turn steps.
 * If the router only returns 1 path on a longer trip (>12 km), also probes left/right
 * road corridors so drivers can compare all practical routes.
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
    const baseUrl = `${ROUTING_API_URL}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=polyline&alternatives=3&steps=true`;
    const response = await fetch(baseUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GoTogetherApp/1.0 (mobile)',
      },
    });
    if (!response.ok) throw new Error('Unable to load route options right now.');
    const data = (await response.json()) as { routes?: OsrmRouteRow[] };
    const collected: OsrmRouteRow[] = [...(data.routes ?? [])];

    const crowKm = distanceBetweenKm(origin, destination);
    if (collected.length < 2 && crowKm >= 12) {
      const dLat = destination.latitude - origin.latitude;
      const dLng = destination.longitude - origin.longitude;
      const len = Math.hypot(dLat, dLng) || 1;
      const offsetDeg = Math.min(0.28, Math.max(0.06, len * 0.22));
      const perpLat = (-dLng / len) * offsetDeg;
      const perpLng = (dLat / len) * offsetDeg;
      const midLat = (origin.latitude + destination.latitude) / 2;
      const midLng = (origin.longitude + destination.longitude) / 2;

      const probes = [
        { lat: midLat + perpLat, lng: midLng + perpLng },
        { lat: midLat - perpLat, lng: midLng - perpLng },
      ];
      const probeResults = await Promise.all(
        probes.map(async (wp) => {
          try {
            const pUrl = `${ROUTING_API_URL}/route/v1/driving/${origin.longitude},${origin.latitude};${wp.lng.toFixed(5)},${wp.lat.toFixed(5)};${destination.longitude},${destination.latitude}?overview=full&geometries=polyline&steps=true`;
            const pRes = await fetch(pUrl, {
              headers: { Accept: 'application/json', 'User-Agent': 'GoTogetherApp/1.0 (mobile)' },
            });
            if (!pRes.ok) return null;
            const pData = (await pRes.json()) as { routes?: OsrmRouteRow[] };
            return pData.routes?.[0] ?? null;
          } catch {
            return null;
          }
        })
      );
      const primaryDist = collected[0]?.distance ?? crowKm * 1000;
      for (const candidate of probeResults) {
        if (!candidate?.distance || !candidate.geometry) continue;
        if (candidate.distance > primaryDist * 1.45) continue;
        collected.push(candidate);
      }
    }

    if (collected.length === 0) throw new Error('No routes');

    const seen = new Set<string>();
    const unique: {
      distanceKm: number;
      durationMin: number;
      polyline: string;
      label: string;
    }[] = [];

    for (let i = 0; i < collected.length; i++) {
      const r = collected[i];
      const distanceKm = Number(((r.distance ?? 0) / 1000).toFixed(1));
      const durationMin = Math.max(1, Math.round((r.duration ?? 0) / 60));
      const label = extractViaSummary(
        r,
        i === 0 ? 'Primary Highway' : `Route Option ${i + 1}`
      );
      const sig = `${Math.round(distanceKm)}:${label.toLowerCase()}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      unique.push({
        distanceKm,
        durationMin,
        polyline: r.geometry || '',
        label,
      });
    }

    unique.sort((a, b) => a.durationMin - b.durationMin || a.distanceKm - b.distanceKm);
    const top = unique.slice(0, 4);
    const minDist = Math.min(...top.map((r) => r.distanceKm));

    return top.map((route, idx) => {
      let tag = idx === 0 ? 'Fastest' : `Via Alt ${idx}`;
      if (idx > 0 && route.distanceKm === minDist && route.distanceKm < top[0].distanceKm) {
        tag = 'Shortest';
      }
      return {
        id: `route-${idx}`,
        label: route.label,
        tag,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        polyline: route.polyline,
        provider: 'osrm' as const,
      };
    });
  } catch {
    const fallback = await computeDrivingRoute(origin, destination);
    return [{ ...fallback, id: 'route-0', label: 'Direct Route', tag: 'Fastest' }];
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
