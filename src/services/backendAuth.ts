/**
 * Backend Authentication Service - Email-Verification Enforced
 * Handles signup, signin, logout, and backend isolation across shop, beeyield, and ceba.
 */

import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';
import { getDefaultReturnTo } from '@/lib/authRedirect';
import { isSoleAdminEmail } from '@/config/constants';
import {
    getEmailVerificationRedirectUrl,
    isEmailNotConfirmedError,
    isEmailVerifiedUser,
    requestBackendVerificationEmail,
    UNVERIFIED_SIGNIN_MESSAGE,
} from '@/lib/emailVerification';
import { notifySignupEmails } from '@/lib/signupNotifications';

export type AuthBackend = 'shop' | 'beeyield' | 'ceba';

/**
 * Get backend-specific storage key
 */
export function getBackendStorageKey(backend: AuthBackend, key: string): string {
    return `${backend}:${key}`;
}

/**
 * Clear all storage for a specific backend
 */
export function clearBackendStorage(backend: AuthBackend): void {
    const keysToRemove: string[] = [];

    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(`${backend}:`)) {
            keysToRemove.push(key);
        }
    }

    keysToRemove.forEach(key => localStorage.removeItem(key));
}

/**
 * Prevent cross-backend session mixing without globally revoking shared-project sessions.
 * Uses `{ scope: 'local' }` so clearing another client's storage key never calls
 * GoTrue `POST /auth/v1/logout?scope=global`, which would revoke the active
 * BeeYield Dashboard refresh token across clients/tabs sharing the same Supabase project.
 */
export async function isolateBackendSession(targetBackend: AuthBackend): Promise<void> {
    const otherBackends: AuthBackend[] = (['shop', 'beeyield', 'ceba'] as const).filter(
        b => b !== targetBackend
    );

    await Promise.allSettled(
        otherBackends.map(async (backend) => {
            const client = backend === 'shop' ? supabaseShop : backend === 'beeyield' ? supabaseBeeYield : supabaseCEBA;
            if (!client) return;
            try {
                const { data } = await client.auth.getSession();
                if (data?.session) {
                    await client.auth.signOut({ scope: 'local' });
                }
            } catch (err) {
                console.warn(`[Auth] Local isolation cleanup for ${backend} failed:`, err);
            } finally {
                clearBackendStorage(backend);
            }
        })
    );
}

const COMMON_BREACHED_PASSWORDS = new Set([
    'password1234', '123456789012', 'qwertyuiop12', 'beeyield1234',
    'password12345', 'iloveyou1234', 'admin1234567', 'welcome12345',
    'letmein12345', 'changeme1234', '000000000000', '111111111111',
]);

export function validateNistPassword(password: string): string | null {
    if (password.length < 12) {
        return 'Password must be at least 12 characters long (spaces and symbols allowed).';
    }
    if (password.length > 128) {
        return 'Password must be 128 characters or fewer.';
    }
    const normalized = password.trim().toLowerCase();
    if (COMMON_BREACHED_PASSWORDS.has(normalized) || /^(.)\1{7,}$/.test(normalized)) {
        return 'This password is too common. Please choose a stronger passphrase.';
    }
    return null;
}

/**
 * Signup flow with strict email verification, NIST SP 800-63B password policy,
 * role-injection blocking, and anti-enumeration enforcement.
 */
export async function completeSignupFlow(
    backend: AuthBackend,
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    _clientRole: string = 'user',
    metadata?: Record<string, any>,
    returnTo?: string
): Promise<{
    success: boolean;
    error?: string;
    requiresEmailVerification?: boolean;
    alreadyExists?: boolean;
    email?: string;
}> {
    try {
        // Layer 2 Admin Lockdown: admin/ceba signup is permanently disabled
        if (backend === 'ceba') {
            return { success: false, error: 'Registration is not available.' };
        }

        const passwordErr = validateNistPassword(password);
        if (passwordErr) {
            return { success: false, error: passwordErr };
        }

        const cleanEmail = email.trim().toLowerCase();
        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
        const client = backend === 'shop' ? supabaseShop : supabaseBeeYield;
        if (!client) {
            return { success: false, error: 'Backend not configured' };
        }

        void isolateBackendSession(backend).catch(() => {});

        const resolvedReturnTo =
            returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
                ? returnTo
                : getDefaultReturnTo(backend);
        const emailRedirectTo = getEmailVerificationRedirectUrl(backend, resolvedReturnTo);

        // Strip privileged fields from any caller-supplied metadata to block role/access injection
        const safeMeta: Record<string, any> = {};
        if (metadata && typeof metadata === 'object') {
            for (const [k, v] of Object.entries(metadata)) {
                if (
                    ![
                        'role',
                        'is_admin',
                        'isAdmin',
                        'status',
                        'shop_id',
                        'shopId',
                        'auth_backend',
                        'beeyield_active',
                        'shop_active',
                        'ceba_active',
                        'signup_source',
                        'beeyield_access',
                    ].includes(k)
                ) {
                    safeMeta[k] = v;
                }
            }
        }
        const enforcedRole = backend === 'beeyield' ? 'professional' : 'user';

        const { data, error } = await client.auth.signUp({
            email: cleanEmail,
            password,
            options: {
                emailRedirectTo,
                data: {
                    ...safeMeta,
                    first_name: firstName.trim(),
                    last_name: lastName.trim(),
                    full_name: fullName,
                    role: enforcedRole,
                    is_admin: false,
                    auth_backend: backend,
                    beeyield_active: backend === 'beeyield',
                    shop_active: backend === 'shop',
                    signup_source: backend,
                },
            },
        });

        if (error) {
            console.error(`[${backend}] Supabase signup error:`, error.message);
            return { success: false, error: 'Unable to complete signup. Please check your details and try again.' };
        }

        if (!data.user) {
            return { success: false, error: 'User creation failed' };
        }

        // Anti-enumeration: return identical verification-sent response even if email already exists
        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            return {
                success: true,
                requiresEmailVerification: true,
                email: cleanEmail,
            };
        }

        // Case 1: Supabase native email confirmation is enabled (no active session or unconfirmed user)
        if (!data.session || !isEmailVerifiedUser(data.user)) {
            if (data.session) {
                await client.auth.signOut({ scope: 'local' }).catch(() => {});
            }
            void notifySignupEmails({
                email: cleanEmail,
                fullName,
                source: backend,
                emailConfirmed: false,
            });
            return {
                success: true,
                requiresEmailVerification: true,
                email: cleanEmail,
            };
        }

        // Case 2: Supabase project had auto-confirm enabled — enforce verification via our backend email link
        const verifyDispatch = await requestBackendVerificationEmail({
            accessToken: data.session.access_token,
            email: cleanEmail,
            fullName,
            backend,
            returnTo: resolvedReturnTo,
        });

        if (verifyDispatch.verificationRequired) {
            await client.auth.signOut({ scope: 'local' }).catch(() => {});
            clearBackendStorage(backend);
            void notifySignupEmails({
                email: cleanEmail,
                fullName,
                source: backend,
                emailConfirmed: false,
            });
            return {
                success: true,
                requiresEmailVerification: true,
                email: cleanEmail,
            };
        }

        // Save backend context when email verification is already satisfied
        localStorage.setItem(getBackendStorageKey(backend, 'auth:email'), cleanEmail);
        localStorage.setItem(getBackendStorageKey(backend, 'auth:backend'), backend);

        void notifySignupEmails({
            email: cleanEmail,
            fullName,
            source: backend,
            emailConfirmed: true,
        });

        return { success: true, requiresEmailVerification: false, email: cleanEmail };
    } catch (error: any) {
        console.error(`[${backend}] Signup error:`, error);
        return { success: false, error: error.message || 'Signup failed' };
    }
}

/**
 * Login flow with strict pre-signin email verification check.
 */
export async function completeLoginFlow(
    backend: AuthBackend,
    email: string,
    password: string
): Promise<{
    success: boolean;
    error?: string;
    code?: string;
    needsMFA?: boolean;
    emailNotConfirmed?: boolean;
    email?: string;
}> {
    try {
        const cleanEmail = email.trim().toLowerCase();
        const client = backend === 'shop' ? supabaseShop : backend === 'beeyield' ? supabaseBeeYield : supabaseCEBA;
        if (!client) {
            return { success: false, error: 'Backend not configured' };
        }

        void isolateBackendSession(backend).catch(() => {});

        const timeoutPromise = new Promise<{ data: any; error: any }>((_, reject) => {
            setTimeout(() => {
                reject(new Error('Sign in request timed out. Please check your network connection and try again.'));
            }, 8000);
        });

        const { data, error } = await Promise.race([
            client.auth.signInWithPassword({ email: cleanEmail, password }),
            timeoutPromise
        ]);

        if (error) {
            console.error(`[${backend}] Supabase signin error:`, error.message);
            if (isEmailNotConfirmedError(error)) {
                return {
                    success: false,
                    emailNotConfirmed: true,
                    email: cleanEmail,
                    error: UNVERIFIED_SIGNIN_MESSAGE,
                };
            }
            return { success: false, error: error.message };
        }

        // Check if MFA is required
        if (data.session === null && !error) {
            const { data: factorsData } = await client.auth.mfa.listFactors();
            if (factorsData?.totp && factorsData.totp.length > 0) {
                return { success: false, error: undefined, needsMFA: true };
            }
        }

        if (!data.user) {
            return { success: false, error: 'Login failed' };
        }

        // STRICT GATE: Block unverified accounts from signing in
        if (!isEmailVerifiedUser(data.user)) {
            await client.auth.signOut({ scope: 'local' }).catch(() => {});
            clearBackendStorage(backend);
            return {
                success: false,
                emailNotConfirmed: true,
                email: cleanEmail,
                error: UNVERIFIED_SIGNIN_MESSAGE,
            };
        }

        // STRICT PORTAL ISOLATION: Verify BeeYield workspace entitlement before completing BeeYield login
        if (backend === 'beeyield' && !isSoleAdminEmail(data.user.email)) {
            const { data: profileRow, error: profileError } = await (client as any)
                .from('profiles')
                .select('beeyield_access')
                .eq('id', data.user.id)
                .maybeSingle();

            if (profileError || profileRow?.beeyield_access !== true) {
                await client.auth.signOut({ scope: 'local' }).catch(() => {});
                clearBackendStorage('beeyield');
                return {
                    success: false,
                    code: 'SHOP_ONLY_ACCOUNT',
                    email: cleanEmail,
                    error: 'This email is registered as a BeeYield Shop customer account and does not have BeeYield workspace access. Sign in at the Shop or activate a BeeYield beekeeper account.',
                };
            }
        }

        localStorage.setItem(getBackendStorageKey(backend, 'auth:email'), cleanEmail);
        localStorage.setItem(getBackendStorageKey(backend, 'auth:backend'), backend);

        return { success: true };
    } catch (error: any) {
        console.error(`[${backend}] Login error:`, error);
        return { success: false, error: error.message || 'Login failed' };
    }
}

/**
 * FAST Logout flow
 */
export async function completeLogoutFlow(backend: AuthBackend): Promise<void> {
    try {
        const client = backend === 'shop' ? supabaseShop : backend === 'beeyield' ? supabaseBeeYield : supabaseCEBA;
        if (client) {
            await client.auth.signOut();
        }

        clearBackendStorage(backend);
    } catch (error) {
        console.error(`[${backend}] Logout error:`, error);
    }
}

/**
 * Check if user is authenticated and email-verified on backend
 */
export async function isAuthenticatedOnBackend(backend: AuthBackend): Promise<boolean> {
    try {
        const client = backend === 'shop' ? supabaseShop : backend === 'beeyield' ? supabaseBeeYield : supabaseCEBA;
        if (!client) return false;

        const { data } = await client.auth.getSession();
        return Boolean(data.session && isEmailVerifiedUser(data.session.user));
    } catch (error) {
        console.error(`[${backend}] Auth check error:`, error);
        return false;
    }
}

/**
 * Get current verified user for backend
 */
export async function getBackendUser(backend: AuthBackend) {
    try {
        const client = backend === 'shop' ? supabaseShop : backend === 'beeyield' ? supabaseBeeYield : supabaseCEBA;
        if (!client) return null;

        const { data } = await client.auth.getUser();
        if (!isEmailVerifiedUser(data.user)) return null;
        return data.user;
    } catch (error) {
        console.error(`[${backend}] Get user error:`, error);
        return null;
    }
}
