import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export const DEFAULT_OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
export const DEFAULT_OVERPASS_FALLBACK_URLS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const;

// Official NEA "Hawker Centres (GEOJSON)" dataset on data.gov.sg
export const DEFAULT_NEA_MARKETS_DATASET_ID = 'd_4a086da0a5553be1d89383cd90d07ecd';
// Legacy CSV dataset ("List of Government Markets Hawker Centres") previously shipped in .env.example
export const LEGACY_NEA_CSV_DATASET_ID = 'd_68a42f09f350881996d83f9cd73ab02f';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  sqliteDbPath: string;
  onemapEmail: string;
  onemapPassword: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaTimeoutMs: number;
  overpassApiUrl: string;
  overpassFallbackUrls: string[];
  neaMarketsDatasetId: string;
  autoSyncStores: boolean;
  priceCacheTtlDays: number;
  macroCacheTtlDays: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseJwtSecret: string;
  supabaseJwksUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number.parseInt(env.PORT ?? '3000', 10);
  const timeout = Number.parseInt(env.OLLAMA_TIMEOUT_MS ?? '15000', 10);
  const nodeEnv = env.NODE_ENV ?? 'development';
  const rawAutoSync = (env.AUTO_SYNC_STORES ?? '').trim().toLowerCase();
  const autoSyncStores =
    rawAutoSync === 'false' || rawAutoSync === '0'
      ? false
      : rawAutoSync === 'true' || rawAutoSync === '1'
        ? true
        : nodeEnv !== 'test';

  const rawNeaDatasetId = (env.NEA_MARKETS_DATASET_ID ?? '').trim();
  const neaMarketsDatasetId =
    !rawNeaDatasetId || rawNeaDatasetId === LEGACY_NEA_CSV_DATASET_ID
      ? DEFAULT_NEA_MARKETS_DATASET_ID
      : rawNeaDatasetId;

  const rawFallbacks = env.OVERPASS_FALLBACK_URLS;
  const overpassFallbackUrls =
    rawFallbacks !== undefined
      ? rawFallbacks
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [...DEFAULT_OVERPASS_FALLBACK_URLS];

  const supabaseUrl = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (env.SUPABASE_ANON_KEY ?? '').trim();
  const supabaseJwtSecret = (env.SUPABASE_JWT_SECRET ?? '').trim();
  const explicitJwksUrl = (env.SUPABASE_JWKS_URL ?? '').trim();
  const supabaseJwksUrl =
    explicitJwksUrl || (supabaseUrl ? `${supabaseUrl}/auth/v1/.well-known/jwks.json` : '');

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv,
    sqliteDbPath: env.SQLITE_DB_PATH ?? path.resolve(process.cwd(), 'data/grocery.db'),
    onemapEmail: (env.ONEMAP_EMAIL ?? '').trim(),
    onemapPassword: (env.ONEMAP_PASSWORD ?? '').trim(),
    ollamaBaseUrl: (env.OLLAMA_BASE_URL ?? 'http://localhost:11434').replace(/\/+$/, ''),
    ollamaModel: (env.OLLAMA_MODEL ?? 'ornith:9b').trim(),
    ollamaTimeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 15000,
    overpassApiUrl: (env.OVERPASS_API_URL ?? DEFAULT_OVERPASS_API_URL).trim() || DEFAULT_OVERPASS_API_URL,
    overpassFallbackUrls,
    neaMarketsDatasetId,
    autoSyncStores,
    priceCacheTtlDays: 30,
    macroCacheTtlDays: 180,
    supabaseUrl,
    supabaseAnonKey,
    supabaseJwtSecret,
    supabaseJwksUrl,
  };
}
