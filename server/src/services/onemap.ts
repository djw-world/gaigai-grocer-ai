import type Database from 'better-sqlite3';
import { isValidSgPostalCode, type RouteLeg, type TransportMode } from '@sg-grocer/shared';
import type { AppConfig } from '../config.js';

export interface GeocodeResult {
  postal_code: string;
  lat: number;
  lng: number;
  address: string;
  geocode_source: 'onemap' | 'nominatim' | 'cache' | 'postal_sector_fallback';
}

interface GeocodeCacheRow {
  postal_code: string;
  lat: number;
  lng: number;
  address: string;
  source: string;
  updated_at: string;
}

interface RouteCacheRow {
  cache_key: string;
  mode: TransportMode;
  distance_m: number;
  duration_s: number;
  geometry_json: string;
  source: 'onemap' | 'estimated';
  updated_at: string;
}

/**
 * Representative Singapore postal sector (first 2 digits, 01–83) centroids for offline/fallback geocoding.
 * Ensures every valid 6-digit SG postal code resolves deterministically if online geocoders are unreachable.
 */
export const SG_POSTAL_SECTOR_CENTROIDS: Record<string, { lat: number; lng: number; area: string }> = {
  '01': { lat: 1.2815, lng: 103.8515, area: 'Raffles Place / Marina' },
  '02': { lat: 1.2764, lng: 103.8455, area: 'Tanjong Pagar / Anson' },
  '03': { lat: 1.2935, lng: 103.8572, area: 'Marina Centre / Suntec' },
  '04': { lat: 1.2844, lng: 103.8513, area: 'Raffles Place / Boat Quay' },
  '05': { lat: 1.2840, lng: 103.8442, area: 'Chinatown / Clarke Quay' },
  '06': { lat: 1.2789, lng: 103.8475, area: 'Tanjong Pagar / Shenton Way' },
  '07': { lat: 1.2752, lng: 103.8448, area: 'Tanjong Pagar' },
  '08': { lat: 1.2768, lng: 103.8398, area: 'Outram / Cantonment' },
  '09': { lat: 1.2654, lng: 103.8215, area: 'HarbourFront / Telok Blangah' },
  '10': { lat: 1.2741, lng: 103.8096, area: 'Telok Blangah / Bukit Merah' },
  '11': { lat: 1.2923, lng: 103.7815, area: 'Pasir Panjang / Kent Ridge' },
  '12': { lat: 1.3145, lng: 103.7652, area: 'Clementi' },
  '13': { lat: 1.3055, lng: 103.7892, area: 'Buona Vista / One-North' },
  '14': { lat: 1.2966, lng: 103.8055, area: 'Queenstown / Redhill' },
  '15': { lat: 1.2892, lng: 103.8165, area: 'Redhill / Tiong Bahru' },
  '16': { lat: 1.2862, lng: 103.8285, area: 'Tiong Bahru / Bukit Merah' },
  '17': { lat: 1.2928, lng: 103.8520, area: 'City Hall / High Street' },
  '18': { lat: 1.2995, lng: 103.8555, area: 'Bugis / Bras Basah' },
  '19': { lat: 1.3032, lng: 103.8615, area: 'Beach Road / Kampong Glam' },
  '20': { lat: 1.3112, lng: 103.8568, area: 'Little India / Farrer Park' },
  '21': { lat: 1.3125, lng: 103.8510, area: 'Little India / Pek Kio' },
  '22': { lat: 1.3092, lng: 103.8388, area: 'Newton / Cairnhill' },
  '23': { lat: 1.3018, lng: 103.8375, area: 'Orchard / Somerset / River Valley' },
  '24': { lat: 1.3038, lng: 103.8245, area: 'Tanglin / Orchard Boulevard' },
  '25': { lat: 1.3195, lng: 103.8185, area: 'Bukit Timah / Stevens' },
  '26': { lat: 1.3208, lng: 103.8045, area: 'Farrer Road / Bukit Timah' },
  '27': { lat: 1.3118, lng: 103.7955, area: 'Holland Village / Ghim Moh' },
  '28': { lat: 1.3315, lng: 103.8125, area: 'Bukit Timah / Adam Road' },
  '29': { lat: 1.3268, lng: 103.8398, area: 'Novena / Thomson' },
  '30': { lat: 1.3205, lng: 103.8442, area: 'Novena' },
  '31': { lat: 1.3342, lng: 103.8495, area: 'Toa Payoh' },
  '32': { lat: 1.3248, lng: 103.8548, area: 'Balestier / Whampoa' },
  '33': { lat: 1.3168, lng: 103.8648, area: 'Boon Keng / Kallang' },
  '34': { lat: 1.3292, lng: 103.8732, area: 'Potong Pasir / MacPherson' },
  '35': { lat: 1.3325, lng: 103.8685, area: 'Potong Pasir' },
  '36': { lat: 1.3338, lng: 103.8842, area: 'MacPherson / Tai Seng' },
  '37': { lat: 1.3265, lng: 103.8855, area: 'Aljunied / MacPherson' },
  '38': { lat: 1.3155, lng: 103.8825, area: 'Geylang / Aljunied' },
  '39': { lat: 1.3092, lng: 103.8855, area: 'Mountbatten / Dakota' },
  '40': { lat: 1.3182, lng: 103.8935, area: 'Paya Lebar / Eunos' },
  '41': { lat: 1.3228, lng: 103.9082, area: 'Kembangan / Eunos' },
  '42': { lat: 1.3065, lng: 103.9025, area: 'Katong / Joo Chiat' },
  '43': { lat: 1.3025, lng: 103.8925, area: 'Tanjong Rhu / Katong' },
  '44': { lat: 1.3038, lng: 103.9085, area: 'Marine Parade' },
  '45': { lat: 1.3125, lng: 103.9225, area: 'Siglap / Frankel' },
  '46': { lat: 1.3252, lng: 103.9308, area: 'Bedok' },
  '47': { lat: 1.3345, lng: 103.9325, area: 'Bedok Reservoir' },
  '48': { lat: 1.3385, lng: 103.9565, area: 'Tanah Merah / Expo' },
  '49': { lat: 1.3672, lng: 103.9722, area: 'Loyang / Changi' },
  '50': { lat: 1.3728, lng: 103.9825, area: 'Changi Village / Loyang' },
  '51': { lat: 1.3728, lng: 103.9495, area: 'Pasir Ris' },
  '52': { lat: 1.3532, lng: 103.9445, area: 'Tampines' },
  '53': { lat: 1.3612, lng: 103.8895, area: 'Hougang / Kovan' },
  '54': { lat: 1.3885, lng: 103.8955, area: 'Sengkang' },
  '55': { lat: 1.3522, lng: 103.8725, area: 'Serangoon' },
  '56': { lat: 1.3695, lng: 103.8488, area: 'Ang Mo Kio' },
  '57': { lat: 1.3515, lng: 103.8485, area: 'Bishan' },
  '58': { lat: 1.3395, lng: 103.7782, area: 'Upper Bukit Timah' },
  '59': { lat: 1.3388, lng: 103.7735, area: 'Beauty World / Clementi Park' },
  '60': { lat: 1.3332, lng: 103.7428, area: 'Jurong East' },
  '61': { lat: 1.3395, lng: 103.7225, area: 'Taman Jurong / Boon Lay' },
  '62': { lat: 1.3210, lng: 103.6945, area: 'Jurong Industrial / Gul' },
  '63': { lat: 1.3380, lng: 103.6550, area: 'Tuas / Nanyang' },
  '64': { lat: 1.3455, lng: 103.7085, area: 'Jurong West / Boon Lay' },
  '65': { lat: 1.3502, lng: 103.7495, area: 'Bukit Batok' },
  '66': { lat: 1.3625, lng: 103.7645, area: 'Hillview / Dairy Farm' },
  '67': { lat: 1.3792, lng: 103.7645, area: 'Bukit Panjang' },
  '68': { lat: 1.3855, lng: 103.7445, area: 'Choa Chu Kang' },
  '69': { lat: 1.3680, lng: 103.7320, area: 'Tengah / Lim Chu Kang' },
  '70': { lat: 1.4040, lng: 103.7190, area: 'Lim Chu Kang / Sungei Gedong' },
  '71': { lat: 1.4250, lng: 103.7340, area: 'Kranji / Neo Tiew' },
  '72': { lat: 1.4220, lng: 103.7580, area: 'Kranji / Sungei Kadut' },
  '73': { lat: 1.4362, lng: 103.7865, area: 'Woodlands' },
  '75': { lat: 1.4488, lng: 103.8195, area: 'Sembawang' },
  '76': { lat: 1.4295, lng: 103.8355, area: 'Yishun' },
  '77': { lat: 1.3855, lng: 103.8290, area: 'Upper Thomson / Lentor' },
  '78': { lat: 1.3915, lng: 103.8235, area: 'Springleaf / Upper Thomson' },
  '79': { lat: 1.3925, lng: 103.8765, area: 'Sengkang West / Fernvale' },
  '80': { lat: 1.3885, lng: 103.8715, area: 'Seletar / Yio Chu Kang' },
  '81': { lat: 1.3592, lng: 103.9894, area: 'Changi Airport / Jewel' },
  '82': { lat: 1.4065, lng: 103.9022, area: 'Punggol' },
  '83': { lat: 1.4105, lng: 103.9125, area: 'Punggol North / Coney Island' },
};

/**
 * Formats a JS Date into OneMap Public Transport Routing API's required
 * Singapore Time (UTC+8) MM-DD-YYYY date and HH:MM:SS 24-hour clock strings.
 */
export function formatSingaporeOneMapDateTime(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Singapore',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes, fallback: string) =>
    parts.find((p) => p.type === type)?.value ?? fallback;

  return {
    dateStr: `${get('month', '01')}-${get('day', '01')}-${get('year', '2026')}`,
    timeStr: `${get('hour', '09')}:${get('minute', '00')}:${get('second', '00')}`,
  };
}

export function haversineDistanceM(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Decodes Google/OneMap encoded polyline strings into [lat, lng] coordinate pairs.
 */
export function decodePolyline(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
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
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/**
 * Generates a realistic curved road-like polyline & travel time estimate
 * when OneMap routing token is not configured or API is unavailable.
 */
function buildEstimatedRouteLeg(
  from: { lat: number; lng: number; label: string },
  to: { lat: number; lng: number; label: string },
  mode: TransportMode
): RouteLeg {
  const straightM = haversineDistanceM(from.lat, from.lng, to.lat, to.lng);
  const roadMultiplier: Record<TransportMode, number> = {
    walk: 1.25,
    cycle: 1.22,
    drive: 1.32,
    pt: 1.35,
  };
  const speedMps: Record<TransportMode, number> = {
    walk: 1.35, // ~4.8 km/h
    cycle: 4.1, // ~14.8 km/h
    drive: 9.2, // ~33 km/h urban SG
    pt: 5.5, // ~20 km/h including wait/walk
  };

  const distanceM = Math.max(50, Math.round(straightM * roadMultiplier[mode]));
  const baseWaitS = mode === 'pt' ? 300 : mode === 'drive' ? 90 : 0;
  const durationS = Math.max(60, Math.round(distanceM / speedMps[mode] + baseWaitS));

  // Subtle midpoint bend so overlapping legs remain readable on map
  const midLat = (from.lat + to.lat) / 2 + (to.lng - from.lng) * 0.06;
  const midLng = (from.lng + to.lng) / 2 - (to.lat - from.lat) * 0.06;

  return {
    from_label: from.label,
    to_label: to.label,
    mode,
    distance_m: distanceM,
    duration_s: durationS,
    coordinates: [
      [from.lat, from.lng],
      [midLat, midLng],
      [to.lat, to.lng],
    ],
    route_source: 'estimated',
  };
}

export class OneMapService {
  private token: string | null = null;
  private tokenExpiresAtMs = 0;
  private lastAuthError: string | null = null;

  constructor(
    private readonly db: Database.Database,
    private readonly config: AppConfig
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.onemapEmail && this.config.onemapPassword);
  }

  getLastAuthError(): string | null {
    return this.lastAuthError;
  }

  private clearToken(): void {
    this.token = null;
    this.tokenExpiresAtMs = 0;
  }

  private async getValidToken(): Promise<string | null> {
    if (!this.isConfigured()) {
      return null;
    }

    // Refresh token if missing or expiring within 1 hour (OneMap tokens last 3 days)
    if (this.token && Date.now() < this.tokenExpiresAtMs - 60 * 60 * 1000) {
      return this.token;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('https://www.onemap.gov.sg/api/auth/post/getToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          email: this.config.onemapEmail,
          password: this.config.onemapPassword,
        }),
      });

      if (!res.ok) {
        this.lastAuthError = `HTTP ${res.status} from OneMap auth — check ONEMAP_EMAIL/ONEMAP_PASSWORD and account email confirmation`;
        console.warn(`OneMap authentication failed: ${this.lastAuthError}`);
        return null;
      }
      const data = (await res.json()) as {
        access_token?: string;
        expiry_timestamp?: string | number;
      };
      if (!data.access_token) {
        this.lastAuthError = 'OneMap auth response did not include an access_token';
        console.warn(`OneMap authentication failed: ${this.lastAuthError}`);
        return null;
      }

      this.token = data.access_token;
      this.lastAuthError = null;
      const parsedExpiry = Number(data.expiry_timestamp);
      // OneMap expiry_timestamp is Unix seconds (~3 days)
      this.tokenExpiresAtMs =
        Number.isFinite(parsedExpiry) && parsedExpiry > 1_000_000_000
          ? parsedExpiry * 1000
          : Date.now() + 3 * 24 * 60 * 60 * 1000;
      return this.token;
    } catch (err) {
      this.lastAuthError = err instanceof Error ? err.message : 'network error';
      console.warn(`OneMap authentication error: ${this.lastAuthError}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async geocodePostalCode(rawPostal: string): Promise<GeocodeResult> {
    const postal = rawPostal.trim();
    if (!isValidSgPostalCode(postal)) {
      throw new Error('Please enter a valid 6-digit Singapore postal code (e.g. 238839 or 529510).');
    }

    // 1. Check local SQLite geocode cache
    const cached = this.db
      .prepare<string, GeocodeCacheRow>(`SELECT * FROM geocode_cache WHERE postal_code = ?`)
      .get(postal);
    if (cached) {
      return {
        postal_code: cached.postal_code,
        lat: cached.lat,
        lng: cached.lng,
        address: cached.address,
        geocode_source: 'cache',
      };
    }

    // 2. Try OneMap Singapore Elastic Search API (uses token when configured)
    {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const headers: Record<string, string> = {};
        const token = await this.getValidToken();
        if (token) headers.Authorization = token;

        const url = `https://www.onemap.gov.sg/api/common/elastic/search?searchVal=${encodeURIComponent(
          postal
        )}&returnGeom=Y&getAddrDetails=Y&pageNum=1`;

        const res = await fetch(url, { headers, signal: controller.signal });
        if (res.status === 401 || res.status === 403) {
          this.clearToken();
        } else if (res.ok) {
          const data = (await res.json()) as {
            found?: number;
            results?: Array<{
              LATITUDE?: string;
              LONGITUDE?: string;
              ADDRESS?: string;
              BUILDING?: string;
            }>;
          };

          const first = data.results?.[0];
          if (first?.LATITUDE && first?.LONGITUDE) {
            const lat = Number.parseFloat(first.LATITUDE);
            const lng = Number.parseFloat(first.LONGITUDE);
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
              const address = first.ADDRESS ?? `Singapore ${postal}`;
              this.db
                .prepare(
                  `INSERT OR REPLACE INTO geocode_cache (postal_code, lat, lng, address, building, source, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'onemap', ?)`
                )
                .run(postal, lat, lng, address, first.BUILDING ?? '', new Date().toISOString());

              return {
                postal_code: postal,
                lat,
                lng,
                address,
                geocode_source: 'onemap',
              };
            }
          }
        }
      } catch {
        // Fall through to Nominatim / sector fallback
      } finally {
        clearTimeout(timer);
      }
    }

    // 3. Try OpenStreetMap Nominatim for exact 6-digit Singapore postal code lookup
    // (critical when OneMap credentials aren't configured yet, since OneMap Search enforces auth)
    {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const nomUrl = `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(
          postal
        )}&countrycodes=sg&format=json&limit=1`;
        const res = await fetch(nomUrl, {
          headers: { 'User-Agent': 'GaiGaiGrocer/1.0 (self-hosted SG grocery planner)' },
          signal: controller.signal,
        });
        if (res.ok) {
          const list = (await res.json()) as Array<{
            lat?: string;
            lon?: string;
            display_name?: string;
          }>;
          const first = list[0];
          if (first?.lat && first?.lon) {
            const lat = Number.parseFloat(first.lat);
            const lng = Number.parseFloat(first.lon);
            // Sanity check within Singapore bounding box
            if (
              Number.isFinite(lat) &&
              Number.isFinite(lng) &&
              lat >= 1.15 &&
              lat <= 1.50 &&
              lng >= 103.55 &&
              lng <= 104.10
            ) {
              const address = first.display_name ?? `Singapore ${postal}`;
              this.db
                .prepare(
                  `INSERT OR REPLACE INTO geocode_cache (postal_code, lat, lng, address, building, source, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'nominatim', ?)`
                )
                .run(postal, lat, lng, address, '', new Date().toISOString());

              return {
                postal_code: postal,
                lat,
                lng,
                address,
                geocode_source: 'nominatim',
              };
            }
          }
        }
      } catch {
        // Fall through to SG postal-sector fallback
      } finally {
        clearTimeout(timer);
      }
    }

    // 4. Singapore postal-sector centroid fallback (deterministic, covers all valid sectors 01–83)
    const sector = postal.slice(0, 2);
    const centroid = SG_POSTAL_SECTOR_CENTROIDS[sector] ?? {
      lat: 1.3521,
      lng: 103.8198,
      area: 'Singapore',
    };

    return {
      postal_code: postal,
      lat: centroid.lat,
      lng: centroid.lng,
      address: `${centroid.area}, Singapore ${postal}`,
      geocode_source: 'postal_sector_fallback',
    };
  }

  async getRouteLeg(
    from: { lat: number; lng: number; label: string },
    to: { lat: number; lng: number; label: string },
    mode: TransportMode
  ): Promise<RouteLeg> {
    const cacheKey = `${mode}:${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;

    const cached = this.db
      .prepare<string, RouteCacheRow>(`SELECT * FROM route_cache WHERE cache_key = ?`)
      .get(cacheKey);
    if (cached && cached.source === 'onemap') {
      return {
        from_label: from.label,
        to_label: to.label,
        mode,
        distance_m: cached.distance_m,
        duration_s: cached.duration_s,
        coordinates: JSON.parse(cached.geometry_json) as Array<[number, number]>,
        route_source: 'onemap',
      };
    }

    const token = await this.getValidToken();
    if (token) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const start = `${from.lat},${from.lng}`;
        const end = `${to.lat},${to.lng}`;
        const { dateStr, timeStr } = formatSingaporeOneMapDateTime();

        const params = new URLSearchParams({
          start,
          end,
          routeType: mode,
        });
        if (mode === 'pt') {
          params.set('date', dateStr);
          params.set('time', timeStr);
          params.set('mode', 'TRANSIT');
          params.set('maxWalkDistance', '1000');
          params.set('numItineraries', '1');
        }

        const res = await fetch(
          `https://www.onemap.gov.sg/api/public/routingsvc/route?${params.toString()}`,
          {
            headers: { Authorization: token },
            signal: controller.signal,
          }
        );

        if (res.status === 401 || res.status === 403) {
          this.clearToken();
        } else if (res.ok) {
          const data = (await res.json()) as {
            route_geometry?: string;
            route_summary?: { total_distance?: number; total_time?: number };
            plan?: {
              itineraries?: Array<{
                duration?: number;
                walkDistance?: number;
                legs?: Array<{ distance?: number; legGeometry?: { points?: string } }>;
              }>;
            };
          };

          if (mode !== 'pt' && data.route_geometry && data.route_summary) {
            const coords = decodePolyline(data.route_geometry);
            const distM = Math.round(data.route_summary.total_distance ?? 0);
            const durS = Math.round(data.route_summary.total_time ?? 0);
            if (coords.length >= 2) {
              this.db
                .prepare(
                  `INSERT OR REPLACE INTO route_cache (cache_key, mode, distance_m, duration_s, geometry_json, source, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'onemap', ?)`
                )
                .run(cacheKey, mode, distM, durS, JSON.stringify(coords), new Date().toISOString());

              return {
                from_label: from.label,
                to_label: to.label,
                mode,
                distance_m: distM,
                duration_s: durS,
                coordinates: coords,
                route_source: 'onemap',
              };
            }
          }

          if (mode === 'pt' && data.plan?.itineraries?.[0]) {
            const itin = data.plan.itineraries[0];
            const coords: Array<[number, number]> = [];
            let totalDist = 0;
            for (const leg of itin.legs ?? []) {
              totalDist += leg.distance ?? 0;
              if (leg.legGeometry?.points) {
                coords.push(...decodePolyline(leg.legGeometry.points));
              }
            }
            if (coords.length >= 2) {
              const distM = Math.round(totalDist);
              const durS = Math.round(itin.duration ?? 0);
              this.db
                .prepare(
                  `INSERT OR REPLACE INTO route_cache (cache_key, mode, distance_m, duration_s, geometry_json, source, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'onemap', ?)`
                )
                .run(cacheKey, mode, distM, durS, JSON.stringify(coords), new Date().toISOString());

              return {
                from_label: from.label,
                to_label: to.label,
                mode,
                distance_m: distM,
                duration_s: durS,
                coordinates: coords,
                route_source: 'onemap',
              };
            }
          }
        }
      } catch {
        // Fall through to estimated routing
      } finally {
        clearTimeout(timer);
      }
    }

    return buildEstimatedRouteLeg(from, to, mode);
  }
}
