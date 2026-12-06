import type { User } from '@supabase/supabase-js';
import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';
import {
  buildAuthCallbackUrl,
  getDefaultReturnTo,
  type AuthBackend,
} from '@/lib/authRedirect';

const TRUSTED_OAUTH_PROVIDERS = new Set(['google', 'github', 'apple', 'azure', 'facebook']);

/**
 * Returns true if the Supabase user's email address is verified and allowed to sign in.
 *
 * Enforces BOTH:
 *  1. Supabase native email confirmation (`email_confirmed_at` / `confirmed_at`), AND
 *  2. App-enforced verification (`user_metadata.email_verification_pending === true`),
 *     used when a Supabase project has auto-confirm toggled on and our backend sends
 *     a signed verification email.
 *
 * Trusted OAuth providers (e.g. Google) verify the email upstream and are treated as verified.
 */
export function isEmailVerifiedUser(user: User | null | undefined): boolean {
  if (!user) return false;

  const meta = (user.user_metadata || {}) as Record<string, any>;
  if (meta.email_verification_pending === true) {
    return false;
  }

  const appMeta = (user.app_metadata || {}) as Record<string, any>;
  const provider = String(appMeta.provider || '').toLowerCase();
  if (TRUSTED_OAUTH_PROVIDERS.has(provider)) {
    return true;
  }

  if (Array.isArray(user.identities)) {
    const hasOAuthIdentity = user.identities.some((ident) =>
      TRUSTED_OAUTH_PROVIDERS.has(String(ident?.provider || '').toLowerCase()),
    );
    if (hasOAuthIdentity && !meta.email_verification_pending) {
      return true;
    }
  }

  const confirmedAt = user.email_confirmed_at || (user as any).confirmed_at;
  return Boolean(confirmedAt);
}

/**
 * Returns true if an auth error indicates the user's email has not been verified yet.
 */
export function isEmailNotConfirmedError(error: any): boolean {
  if (!error) return false;
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || error || '').toLowerCase();
  return (
    code === 'email_not_confirmed' ||
    message.includes('email not confirmed') ||
    message.includes('verify your email') ||
    message.includes('confirm your email')
  );
}

export const UNVERIFIED_SIGNIN_MESSAGE =
  'Please verify your email address before signing in. Check your inbox (and spam folder) for the verification link.';

/**
 * Builds the redirect URL embedded in Supabase's native email verification link.
 */
export function getEmailVerificationRedirectUrl(backend: AuthBackend, returnTo?: string): string {
  const base = buildAuthCallbackUrl({
    backend,
    returnTo: returnTo || getDefaultReturnTo(backend),
    intent: 'signup',
  });
  const url = new URL(base);
  url.searchParams.set('verify', '1');
  return url.toString();
}

export function getSupabaseClientForBackend(backend: AuthBackend) {
  if (backend === 'shop') return supabaseShop;
  if (backend === 'beeyield') return supabaseBeeYield;
  return supabaseCEBA;
}

/**
 * Requests our Vercel backend to dispatch a branded HMAC-signed verification email
 * and mark `user_metadata.email_verification_pending = true` when Supabase auto-confirmed
 * a brand-new signup.
 */
export async function requestBackendVerificationEmail(params: {
  accessToken: string;
  email: string;
  fullName?: string;
  backend: AuthBackend;
  returnTo?: string;
}): Promise<{ ok: boolean; emailSent: boolean; verificationRequired: boolean; provider?: string }> {
  try {
    const res = await fetch('/api/auth/send-verification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        full_name: params.fullName?.trim() || '',
        backend: params.backend,
        return_to: params.returnTo || getDefaultReturnTo(params.backend),
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      }),
    });
    if (!res.ok) {
      return { ok: false, emailSent: false, verificationRequired: false };
    }
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      emailSent: Boolean(data?.email_sent),
      verificationRequired: Boolean(data?.verification_required),
      provider: data?.provider,
    };
  } catch (err) {
    console.warn('[EmailVerification] Backend send-verification call failed:', err);
    return { ok: false, emailSent: false, verificationRequired: false };
  }
}

/**
 * Resends the email verification link using Supabase native resend AND
 * falls back to our Vercel backend `/api/auth/resend-verification` for
 * accounts using app-enforced verification links.
 */
export async function resendVerificationEmail(
  backend: AuthBackend,
  email: string,
  returnTo?: string,
): Promise<{ success: boolean; error?: string; alreadyVerified?: boolean }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'Please enter your email address first.' };
  }

  let supabaseResent = false;
  let supabaseErrorMsg: string | null = null;
  const client = getSupabaseClientForBackend(backend);

  if (client) {
    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: getEmailVerificationRedirectUrl(backend, returnTo),
        },
      });
      if (!error) {
        supabaseResent = true;
      } else {
        supabaseErrorMsg = error.message;
      }
    } catch (err: any) {
      supabaseErrorMsg = err?.message || 'Unable to resend via auth service.';
    }
  }

  let backendResent = false;
  let alreadyVerified = false;
  try {
    const res = await fetch('/api/auth/resend-verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        backend,
        return_to: returnTo || getDefaultReturnTo(backend),
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.already_verified) {
        alreadyVerified = true;
      }
      if (data?.email_sent) {
        backendResent = true;
      }
    }
  } catch (err) {
    console.warn('[EmailVerification] Backend resend-verification failed:', err);
  }

  if (alreadyVerified && !supabaseResent) {
    return {
      success: true,
      alreadyVerified: true,
    };
  }

  if (supabaseResent || backendResent) {
    return { success: true };
  }

  return {
    success: false,
    error:
      supabaseErrorMsg ||
      'Unable to resend verification email right now. Please wait a minute and try again.',
  };
}
