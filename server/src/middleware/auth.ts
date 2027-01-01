import type { NextFunction, Request, Response } from 'express';
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTVerifyGetKey,
  type JWTPayload,
} from 'jose';
import type { AppConfig } from '../config.js';

/**
 * Identity claims extracted from a verified Supabase Auth JWT.
 * Strictly limited to identity (`sub` + `email`); mutable user state
 * (menus, preferences, cart, postal code) is NEVER read from or stored in JWTs.
 */
export interface AuthenticatedIdentity {
  userId: string;
  email: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedIdentity;
    }
  }
}

export interface AuthVerifierOptions {
  jwksResolver?: JWTVerifyGetKey;
}

export interface AuthMiddlewareSet {
  verifyToken: (token: string) => Promise<AuthenticatedIdentity>;
  optionalAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
}

const ASYMMETRIC_ALGS = new Set(['ES256', 'ES384', 'ES512', 'RS256', 'RS384', 'RS512', 'EdDSA']);

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function extractIdentityClaims(payload: JWTPayload): AuthenticatedIdentity {
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub) {
    throw new Error('JWT missing required subject (sub) claim');
  }

  const rawEmail = payload.email;
  const email = typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim() : null;

  return {
    userId: sub,
    email,
  };
}

export function createAuthMiddleware(
  config: AppConfig,
  options: AuthVerifierOptions = {}
): AuthMiddlewareSet {
  let cachedJwks: JWTVerifyGetKey | null = options.jwksResolver ?? null;
  const expectedIssuer = config.supabaseUrl ? `${config.supabaseUrl}/auth/v1` : undefined;

  const getJwks = (): JWTVerifyGetKey | null => {
    if (cachedJwks) return cachedJwks;
    if (!config.supabaseJwksUrl) return null;
    try {
      cachedJwks = createRemoteJWKSet(new URL(config.supabaseJwksUrl));
      return cachedJwks;
    } catch {
      return null;
    }
  };

  const verifyToken = async (token: string): Promise<AuthenticatedIdentity> => {
    let alg: string | undefined;
    try {
      const header = decodeProtectedHeader(token);
      alg = header.alg;
    } catch {
      throw new Error('Malformed JWT header');
    }

    const baseVerifyOpts = {
      audience: 'authenticated',
      ...(expectedIssuer ? { issuer: expectedIssuer } : {}),
    };

    if (alg === 'HS256') {
      if (!config.supabaseJwtSecret) {
        throw new Error('Server is not configured with SUPABASE_JWT_SECRET for HS256 verification');
      }
      const secretKey = new TextEncoder().encode(config.supabaseJwtSecret);
      const { payload } = await jwtVerify(token, secretKey, {
        ...baseVerifyOpts,
        algorithms: ['HS256'],
      });
      return extractIdentityClaims(payload);
    }

    if (alg && ASYMMETRIC_ALGS.has(alg)) {
      const jwks = getJwks();
      if (!jwks) {
        throw new Error('Server is not configured with a Supabase JWKS endpoint');
      }
      const { payload } = await jwtVerify(token, jwks, {
        ...baseVerifyOpts,
        algorithms: [alg],
      });
      return extractIdentityClaims(payload);
    }

    throw new Error(`Unsupported JWT algorithm: ${alg ?? 'unknown'}`);
  };

  const optionalAuth = (req: Request, _res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      next();
      return;
    }

    verifyToken(token)
      .then((identity) => {
        req.auth = identity;
        next();
      })
      .catch(() => {
        // Guest-first routes continue cleanly as guest when a stale/invalid token is sent
        req.auth = undefined;
        next();
      });
  };

  const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        error: 'Sign in with Google to save and sync your account data.',
      });
      return;
    }

    verifyToken(token)
      .then((identity) => {
        req.auth = identity;
        next();
      })
      .catch(() => {
        res.status(401).json({
          error: 'Your session is invalid or expired. Please sign in with Google again.',
        });
      });
  };

  return {
    verifyToken,
    optionalAuth,
    requireAuth,
  };
}
