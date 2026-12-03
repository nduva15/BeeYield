/**
 * Branded Google OAuth (OIDC id_token -> Supabase signInWithIdToken)
 *
 * Uses `https://www.beeyield.com/auth/callback` as the Google OAuth `redirect_uri`
 * instead of `https://<project-ref>.supabase.co/auth/v1/callback`, so Google's
 * account chooser displays "Choose an account to continue to beeyield.com" / "BeeYield"
 * instead of the raw Supabase project domain.
 *
 * Activated automatically whenever `VITE_GOOGLE_CLIENT_ID` is configured.
 */

const OIDC_STORAGE_KEY = 'beeyield_google_oidc_state';

export interface GoogleOidcState {
  nonce: string;
  state: string;
  backend?: 'shop' | 'beeyield' | 'ceba';
  returnTo?: string;
  intent?: 'login' | 'signup';
  createdAt: number;
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isBrandedGoogleOAuthConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

function randomHex(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeBrandedReturnTo(
  value: string | undefined,
  backend: 'shop' | 'beeyield' | 'ceba'
): string {
  const defaults: Record<'shop' | 'beeyield' | 'ceba', string> = {
    shop: '/shop-dashboard',
    beeyield: '/beeyield-dashboard',
    ceba: '/ceba',
  };
  if (!value) return defaults[backend];
  try {
    if (value.startsWith('http://') || value.startsWith('https://')) {
      const parsed = new URL(value);
      const inner = parsed.searchParams.get('returnTo');
      if (inner && inner.startsWith('/') && !inner.startsWith('//')) return inner;
      if (parsed.pathname && parsed.pathname !== '/auth/callback') return parsed.pathname;
      return defaults[backend];
    }
  } catch {
    return defaults[backend];
  }
  return value.startsWith('/') && !value.startsWith('//') ? value : defaults[backend];
}

export async function startBrandedGoogleOAuth(options: {
  backend?: 'shop' | 'beeyield' | 'ceba';
  returnTo?: string;
  intent?: 'login' | 'signup';
} = {}): Promise<void> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('VITE_GOOGLE_CLIENT_ID is not configured.');
  }

  const targetBackend = options.backend || 'beeyield';
  const rawNonce = randomHex(24);
  const hashedNonce = await sha256Hex(rawNonce);
  const csrfState = randomHex(16);

  const stored: GoogleOidcState = {
    nonce: rawNonce,
    state: csrfState,
    backend: targetBackend,
    returnTo: normalizeBrandedReturnTo(options.returnTo, targetBackend),
    intent: options.intent || 'login',
    createdAt: Date.now(),
  };

  sessionStorage.setItem(OIDC_STORAGE_KEY, JSON.stringify(stored));

  const redirectUri = `${window.location.origin}/auth/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce: hashedNonce,
    state: csrfState,
    prompt: 'select_account',
  });

  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export interface ConsumedGoogleIdToken {
  idToken: string;
  nonce: string;
  backend: 'shop' | 'beeyield' | 'ceba';
  returnTo: string;
  intent: 'login' | 'signup';
}

export function consumeGoogleIdTokenFromHash(): ConsumedGoogleIdToken | null {
  if (typeof window === 'undefined' || !window.location.hash) return null;

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const idToken = hashParams.get('id_token');
  if (!idToken) return null;

  const returnedState = hashParams.get('state');
  let stored: GoogleOidcState | null = null;
  try {
    const raw = sessionStorage.getItem(OIDC_STORAGE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as GoogleOidcState;
    }
  } catch {
    stored = null;
  } finally {
    sessionStorage.removeItem(OIDC_STORAGE_KEY);
  }

  if (!stored || !stored.nonce) {
    throw new Error('Google sign-in session expired. Please try signing in again.');
  }

  if (stored.state && returnedState && stored.state !== returnedState) {
    throw new Error('Google sign-in state mismatch. Please try again.');
  }

  return {
    idToken,
    nonce: stored.nonce,
    backend: stored.backend || 'beeyield',
    returnTo: stored.returnTo || '/',
    intent: stored.intent || 'login',
  };
}
