import { PSU_CAMPUSES } from '../db/seed.js';
import { AppError } from '../utils/errors.js';

const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes cache
const geocodeCache = new Map();
const routeCache = new Map();
let lastNominatimRequestAt = 0;

function getUserAgent() {
  return (
    process.env.NOMINATIM_USER_AGENT ||
    'BoardTrackPSU/1.0 (elec3-student-project@psu.edu.ph)'
  );
}

function getOsrmBaseUrl() {
  return (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
}

/**
 * Computes fallback straight-line distance in km when OSRM is unreachable.
 */
export function computeHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

/**
 * Geocodes a Pangasinan address using OpenStreetMap Nominatim.
 * Enforces 1 request/sec rate limit, 5-second timeout, and caching.
 *
 * @param {string} query
 * @returns {Promise<Array<{ displayName: string, lat: number, lng: number }>>}
 */
export async function geocodeAddress(query) {
  if (!query || typeof query !== 'string' || query.trim().length < 3) {
    throw new AppError('Search query must be at least 3 characters.', 400);
  }

  const normalized = query.trim().toLowerCase();
  const cached = geocodeCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Respect Nominatim 1 req/sec usage policy
  const elapsed = Date.now() - lastNominatimRequestAt;
  if (elapsed < 1050 && process.env.NODE_ENV !== 'test') {
    await new Promise((resolve) => setTimeout(resolve, 1050 - elapsed));
  }
  lastNominatimRequestAt = Date.now();

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', `${query.trim()}, Pangasinan, Philippines`);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '5');

  try {
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': getUserAgent(),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new AppError(`Location search service returned status ${res.status}.`, 502);
    }

    const raw = await res.json();
    const mapped = raw.map((item) => ({
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    }));

    geocodeCache.set(normalized, { data: mapped, expiresAt: Date.now() + CACHE_TTL_MS });
    return mapped;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'Unable to reach OpenStreetMap Nominatim right now. Please enter coordinates manually or try again shortly.',
      502
    );
  }
}

/**
 * Fetches walking/commute route distance & duration from OSRM to a PSU Campus.
 * Intentionally demonstrates a Promise .then().catch().finally() chain.
 *
 * @param {{ lat: number, lng: number, campus: string }} params
 * @returns {Promise<{ distanceKm: number, walkMinutes: number, tricycleMinutes: number, source: string, campus: string }>}
 */
export function getRouteToCampus({ lat, lng, campus }) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (Number.isNaN(numLat) || Number.isNaN(numLng) || numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) {
    return Promise.reject(new AppError('Valid latitude and longitude are required.', 400));
  }

  const campusCoord = PSU_CAMPUSES[campus];
  if (!campusCoord) {
    return Promise.reject(new AppError(`Unknown PSU campus: ${campus}`, 400));
  }

  const cacheKey = `${numLat.toFixed(4)},${numLng.toFixed(4)}->${campus}`;
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve({ ...cached.data, cached: true });
  }

  const osrmUrl = `${getOsrmBaseUrl()}/route/v1/foot/${numLng},${numLat};${campusCoord.lng},${campusCoord.lat}?overview=false`;

  let fetchedStatus = 'pending';

  return fetch(osrmUrl, {
    headers: { 'User-Agent': getUserAgent() },
    signal: AbortSignal.timeout(5000),
  })
    .then((res) => {
      if (!res.ok) {
        throw new AppError(`OSRM routing API returned ${res.status}`, 502);
      }
      return res.json();
    })
    .then((json) => {
      if (!json.routes || json.routes.length === 0) {
        throw new AppError('No route found between boarding house and campus.', 404);
      }
      const route = json.routes[0];
      const distanceKm = Number((route.distance / 1000).toFixed(2));
      const walkMinutes = Math.max(1, Math.round(route.duration / 60));
      const tricycleMinutes = Math.max(1, Math.round((distanceKm / 18) * 60));
      fetchedStatus = 'osrm';

      const payload = {
        campus,
        distanceKm,
        walkMinutes,
        tricycleMinutes,
        source: 'osrm-live',
      };
      routeCache.set(cacheKey, { data: payload, expiresAt: Date.now() + CACHE_TTL_MS });
      return payload;
    })
    .catch((err) => {
      if (err instanceof AppError && err.statusCode === 400) {
        throw err;
      }
      // Graceful fallback using Haversine formula if OSRM is temporarily unavailable
      fetchedStatus = 'fallback';
      const distanceKm = computeHaversineKm(numLat, numLng, campusCoord.lat, campusCoord.lng);
      const walkMinutes = Math.max(2, Math.round((distanceKm / 4.5) * 60));
      const tricycleMinutes = Math.max(1, Math.round((distanceKm / 18) * 60));
      return {
        campus,
        distanceKm,
        walkMinutes,
        tricycleMinutes,
        source: 'haversine-fallback',
        warning: 'OSRM routing server was unreachable; showing straight-line estimate.',
      };
    })
    .finally(() => {
      if (process.env.NODE_ENV === 'development') {
        console.debug(`[geoService] Route lookup finished (${fetchedStatus}) for ${campus}`);
      }
    });
}

export function clearGeoCache() {
  geocodeCache.clear();
  routeCache.clear();
}
