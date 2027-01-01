import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import type Database from 'better-sqlite3';
import type { JWTVerifyGetKey } from 'jose';
import type { AuthConfigResponse } from '@sg-grocer/shared';
import { loadConfig, type AppConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createOllamaClient, type OllamaClient } from './services/ollama.js';
import { OneMapService } from './services/onemap.js';
import { createMealsRouter } from './routes/meals.js';
import { createIngredientsRouter } from './routes/ingredients.js';
import { createRunPlanRouter } from './routes/runPlan.js';
import { createMeRouter } from './routes/me.js';

export interface AppContext {
  app: Express;
  db: Database.Database;
  config: AppConfig;
  close: () => void;
}

export interface CreateAppOptions {
  dbPath?: string;
  config?: Partial<AppConfig>;
  ollamaClient?: OllamaClient;
  onemapService?: OneMapService;
  jwksResolver?: JWTVerifyGetKey;
  autoSeed?: boolean;
}

export function createApp(options: CreateAppOptions = {}): AppContext {
  const baseConfig = loadConfig();
  const config: AppConfig = {
    ...baseConfig,
    ...options.config,
    sqliteDbPath: options.dbPath ?? options.config?.sqliteDbPath ?? baseConfig.sqliteDbPath,
  };

  const db = openDatabase(config.sqliteDbPath);

  if (options.autoSeed !== false) {
    seedDatabase(db);
  }

  const ollama = options.ollamaClient ?? createOllamaClient(config);
  const onemap = options.onemapService ?? new OneMapService(db, config);
  const auth = createAuthMiddleware(config, {
    jwksResolver: options.jwksResolver,
  });

  const app = express();
  // Support Cloudflare Tunnel / reverse proxy HTTPS forwarding headers
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const authConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);

  app.get('/api/health', (_req, res) => {
    const counts = {
      ingredients:
        db.prepare<[], { cnt: number }>(`SELECT COUNT(*) as cnt FROM ingredients`).get()?.cnt ?? 0,
      products:
        db.prepare<[], { cnt: number }>(`SELECT COUNT(*) as cnt FROM products`).get()?.cnt ?? 0,
      meals:
        db.prepare<[], { cnt: number }>(`SELECT COUNT(*) as cnt FROM menus`).get()?.cnt ?? 0,
      stores:
        db.prepare<[], { cnt: number }>(`SELECT COUNT(*) as cnt FROM store_branches`).get()?.cnt ?? 0,
    };
    res.json({
      status: 'ok',
      ollama_model: config.ollamaModel,
      onemap_configured: Boolean(config.onemapEmail && config.onemapPassword),
      auth_configured: authConfigured,
      counts,
    });
  });

  // Public runtime Supabase Auth config for prebuilt Docker/GHCR images (never exposes JWT secret)
  app.get('/api/auth/config', (_req, res) => {
    const payload: AuthConfigResponse = {
      enabled: authConfigured,
      provider: 'google',
      supabase_url: authConfigured ? config.supabaseUrl : null,
      supabase_anon_key: authConfigured ? config.supabaseAnonKey : null,
    };
    res.json(payload);
  });

  app.use('/api/me', createMeRouter(db, auth));
  app.use('/api/meals', createMealsRouter(db, auth));
  app.use('/api/ingredients', createIngredientsRouter(db, ollama, config, auth));
  app.use('/api', createRunPlanRouter(db, onemap, config, auth));

  // Serve built Vite SPA in production when client/dist exists
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidateClientDists = [
    path.resolve(currentDir, '../../client/dist'),
    path.resolve(currentDir, '../../../client/dist'),
    path.resolve(process.cwd(), 'client/dist'),
  ];
  const clientDist = candidateClientDists.find((dir) =>
    fs.existsSync(path.join(dir, 'index.html'))
  );

  if (clientDist) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const message = err instanceof Error ? err.message : 'Internal server error';
      res.status(500).json({ error: message });
    }
  );

  return {
    app,
    db,
    config,
    close: () => db.close(),
  };
}
