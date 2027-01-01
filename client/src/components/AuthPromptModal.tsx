import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Cloud, LogOut, ShieldCheck, X } from 'lucide-react';
import type { AuthUser } from '@sg-grocer/shared';

export type AuthPromptReason =
  | 'header'
  | 'create_menu'
  | 'edit_menu'
  | 'private_menu'
  | 'preference';

export type AuthModalMode = 'sign_in' | 'confirm_cart_reset' | 'account';

interface AuthPromptModalProps {
  mode: AuthModalMode;
  reason?: AuthPromptReason;
  user: AuthUser | null;
  authEnabled: boolean;
  guestCartCount: number;
  savedPostalCode: string | null;
  onClose: () => void;
  onSignInWithGoogle: () => Promise<{ error?: string }>;
  onConfirmCartReset?: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const REASON_COPY: Record<AuthPromptReason, { title: string; subtitle: string }> = {
  header: {
    title: 'Sign in with Google',
    subtitle:
      'Sync custom menus, brand preferences, active cart, and your Singapore postal code across devices.',
  },
  create_menu: {
    title: 'Sign in to save custom menus',
    subtitle:
      'Create and keep your own recipes synced to your account while browsing stays guest-first.',
  },
  edit_menu: {
    title: 'Sign in to edit custom menus',
    subtitle:
      'Sign in with Google to modify ingredients, serving grams, or visibility on your custom menus.',
  },
  private_menu: {
    title: 'Sign in for private menus',
    subtitle:
      'Private (Only Me) menus are tied to your Google account so only you can view and edit them.',
  },
  preference: {
    title: 'Sign in to save preferences',
    subtitle:
      'Save your preferred Singapore brands, SKUs, and custom pack prices across every device.',
  },
};

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5Z"
      />
      <path
        fill="currentColor"
        d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.73-4.22H2.86v2.64A10.2 10.2 0 0 0 12 22Z"
      />
      <path
        fill="currentColor"
        d="M6.27 13.73A6.13 6.13 0 0 1 5.95 12c0-.6.11-1.18.32-1.73V7.63H2.86A10.2 10.2 0 0 0 1.8 12c0 1.64.39 3.2 1.06 4.37l3.41-2.64Z"
      />
      <path
        fill="currentColor"
        d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.98 14.75 2 12 2a10.2 10.2 0 0 0-9.14 5.63l3.41 2.64C7.08 7.85 9.34 6.05 12 6.05Z"
      />
    </svg>
  );
}

export function AuthPromptModal({
  mode,
  reason = 'header',
  user,
  authEnabled,
  guestCartCount,
  savedPostalCode,
  onClose,
  onSignInWithGoogle,
  onConfirmCartReset,
  onSignOut,
}: AuthPromptModalProps) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const copy = REASON_COPY[reason];
  const hasGuestCart = guestCartCount > 0;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setLocalError(null);
    const res = await onSignInWithGoogle();
    if (res.error) {
      setLocalError(res.error);
      setBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!onConfirmCartReset) return;
    setBusy(true);
    setLocalError(null);
    try {
      await onConfirmCartReset();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to load account cart.');
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await onSignOut();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      id="auth-prompt-modal"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={mode === 'confirm_cart_reset' ? undefined : onClose}
    >
      <div
        className="modal-sheet auth-modal-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <div className="overlay-header">
          <div>
            <h2 id="auth-modal-title" className="overlay-title">
              {mode === 'account'
                ? 'Your Account'
                : mode === 'confirm_cart_reset'
                  ? 'Replace guest cart?'
                  : copy.title}
            </h2>
            <p className="overlay-subtitle">
              {mode === 'account'
                ? 'Signed in with Google via Supabase Auth'
                : mode === 'confirm_cart_reset'
                  ? 'Your local guest cart will be replaced by your saved account cart'
                  : copy.subtitle}
            </p>
          </div>
          {mode !== 'confirm_cart_reset' && (
            <button
              id="close-auth-modal-btn"
              type="button"
              className="btn btn-ghost btn-icon-lg"
              aria-label="Close account modal"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          )}
        </div>

        <div className="overlay-body stack">
          {localError && <div className="alert alert-error">{localError}</div>}

          {mode === 'sign_in' && (
            <>
              <div className="card stack-sm">
                <div className="auth-benefit-row">
                  <Cloud size={18} color="var(--md-sys-color-primary)" />
                  <span>Custom &amp; edited menus (private or public)</span>
                </div>
                <div className="auth-benefit-row">
                  <CheckCircle2 size={18} color="var(--md-sys-color-primary)" />
                  <span>Preferred Singapore brands &amp; custom pack prices</span>
                </div>
                <div className="auth-benefit-row">
                  <ShieldCheck size={18} color="var(--md-sys-color-primary)" />
                  <span>Active cart &amp; last-used 6-digit SG postal code saved locally in SQLite</span>
                </div>
              </div>

              {hasGuestCart && (
                <div id="guest-cart-reset-warning" className="alert alert-warn auth-warn-box">
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Guest cart will be replaced:</strong> You currently have{' '}
                    {guestCartCount} {guestCartCount === 1 ? 'item' : 'items'} in your local
                    guest cart. Signing in discards your guest cart and loads your account&apos;s
                    last saved cart and postal code.
                  </div>
                </div>
              )}

              {!authEnabled && (
                <div className="alert alert-info">
                  Google Sign-In is currently disabled on this instance. Add{' '}
                  <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and{' '}
                  <code>SUPABASE_JWT_SECRET</code> to your <code>.env</code> to enable account
                  sync. Guest browsing, Cart, and Run Plan work without signing in.
                </div>
              )}

              <div className="auth-modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  disabled={busy}
                >
                  Continue as Guest
                </button>
                <button
                  id="google-signin-submit-btn"
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !authEnabled}
                  onClick={handleGoogleSignIn}
                >
                  <GoogleMark />
                  {busy
                    ? 'Redirecting...'
                    : hasGuestCart
                      ? 'Discard Guest Cart & Sign in'
                      : 'Sign in with Google'}
                </button>
              </div>
            </>
          )}

          {mode === 'confirm_cart_reset' && (
            <>
              <div className="alert alert-warn auth-warn-box">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  You signed in as <strong>{user?.email ?? 'your Google account'}</strong> while
                  holding {guestCartCount} {guestCartCount === 1 ? 'item' : 'items'} in a local
                  guest cart. Proceeding will discard the local guest cart and load your last
                  saved account cart from SQLite.
                </div>
              </div>

              <div className="auth-modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={handleSignOut}
                >
                  Sign out (Keep Guest Cart)
                </button>
                <button
                  id="confirm-cart-reset-btn"
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={handleConfirmReset}
                >
                  {busy ? 'Loading account...' : 'Discard Guest Cart & Load Account'}
                </button>
              </div>
            </>
          )}

          {mode === 'account' && user && (
            <>
              <div className="card auth-account-card">
                <div className="auth-avatar auth-avatar-lg" aria-hidden="true">
                  {user.avatar_url ? (
                    <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    (user.name?.[0] ?? user.email?.[0] ?? 'G').toUpperCase()
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="meal-card-title">{user.name ?? 'Google Account'}</div>
                  {user.email && <div className="meta-text auth-email">{user.email}</div>}
                  <div className="meta-text" style={{ marginTop: 6 }}>
                    {savedPostalCode
                      ? `Saved SG postal code: ${savedPostalCode}`
                      : 'No saved SG postal code yet'}
                  </div>
                </div>
              </div>

              <div className="alert alert-info">
                Your custom menus, brand preferences, cart items, and last-used Singapore postal
                code are synced automatically to SQLite.
              </div>

              <div className="auth-modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  disabled={busy}
                >
                  Done
                </button>
                <button
                  id="sign-out-btn"
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={handleSignOut}
                >
                  <LogOut size={16} />
                  {busy ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
