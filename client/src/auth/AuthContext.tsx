import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '@sg-grocer/shared';
import { fetchAuthConfig, IS_STATIC_PREVIEW, setAuthTokenProvider } from '../api/client';

const LOGIN_CONFIRMED_KEY = 'sg_grocer_login_cart_confirmed_v1';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authEnabled: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: (opts?: { confirmCartReset?: boolean }) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  consumePreLoginConfirmation: () => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSessionToUser(session: Session | null): AuthUser | null {
  const u = session?.user;
  if (!u?.id) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof meta.full_name === 'string'
      ? meta.full_name
      : typeof meta.name === 'string'
        ? meta.name
        : null;
  const avatarUrl =
    typeof meta.avatar_url === 'string'
      ? meta.avatar_url
      : typeof meta.picture === 'string'
        ? meta.picture
        : null;

  return {
    id: u.id,
    email: u.email ?? null,
    name,
    avatar_url: avatarUrl,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(!IS_STATIC_PREVIEW);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clientRef = useRef<SupabaseClient | null>(null);
  const accessTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (IS_STATIC_PREVIEW) {
      setLoading(false);
      setAuthEnabled(false);
      setAuthTokenProvider(null);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    // Surface OAuth callback error query parameters cleanly if Google/Supabase returned one
    try {
      const url = new URL(window.location.href);
      const errDesc =
        url.searchParams.get('error_description') ?? url.searchParams.get('error');
      if (errDesc) {
        setAuthError(errDesc);
        url.searchParams.delete('error');
        url.searchParams.delete('error_code');
        url.searchParams.delete('error_description');
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore URL parsing errors
    }

    const initAuth = async () => {
      try {
        const cfg = await fetchAuthConfig();
        if (cancelled) return;

        if (!cfg.enabled || !cfg.supabase_url || !cfg.supabase_anon_key) {
          setAuthEnabled(false);
          setAuthTokenProvider(null);
          setLoading(false);
          return;
        }

        const supabase = createClient(cfg.supabase_url, cfg.supabase_anon_key, {
          auth: {
            flowType: 'pkce',
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
          },
        });

        clientRef.current = supabase;
        setAuthEnabled(true);

        setAuthTokenProvider(async () => {
          if (accessTokenRef.current) {
            return accessTokenRef.current;
          }
          const { data } = await supabase.auth.getSession();
          accessTokenRef.current = data.session?.access_token ?? null;
          return accessTokenRef.current;
        });

        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (cancelled) return;

        if (sessionErr) {
          setAuthError(sessionErr.message);
        }

        accessTokenRef.current = sessionData.session?.access_token ?? null;
        setUser(mapSessionToUser(sessionData.session));

        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          accessTokenRef.current = nextSession?.access_token ?? null;
          setUser(mapSessionToUser(nextSession));
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'Unable to initialize authentication.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void initAuth();

    return () => {
      cancelled = true;
      unsubscribe?.();
      setAuthTokenProvider(null);
    };
  }, []);

  const signInWithGoogle = useCallback(
    async (opts?: { confirmCartReset?: boolean }): Promise<{ error?: string }> => {
      const supabase = clientRef.current;
      if (!supabase) {
        return {
          error:
            'Google Sign-In is not configured on this server yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_JWT_SECRET in .env.',
        };
      }

      setAuthError(null);
      if (opts?.confirmCartReset) {
        try {
          sessionStorage.setItem(LOGIN_CONFIRMED_KEY, '1');
        } catch {
          // ignore storage errors
        }
      }

      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        setAuthError(error.message);
        return { error: error.message };
      }

      return {};
    },
    []
  );

  const signOut = useCallback(async () => {
    const supabase = clientRef.current;
    accessTokenRef.current = null;
    try {
      sessionStorage.removeItem(LOGIN_CONFIRMED_KEY);
    } catch {
      // ignore storage errors
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
  }, []);

  const consumePreLoginConfirmation = useCallback((): boolean => {
    try {
      const confirmed = sessionStorage.getItem(LOGIN_CONFIRMED_KEY) === '1';
      sessionStorage.removeItem(LOGIN_CONFIRMED_KEY);
      return confirmed;
    } catch {
      return false;
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      authEnabled,
      authError,
      clearAuthError,
      signInWithGoogle,
      signOut,
      consumePreLoginConfirmation,
    }),
    [
      user,
      loading,
      authEnabled,
      authError,
      clearAuthError,
      signInWithGoogle,
      signOut,
      consumePreLoginConfirmation,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
