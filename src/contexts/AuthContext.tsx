import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { supabaseShop, supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';
import { Session, User, AuthError, AuthMFAEnrollResponse, AuthMFAChallengeResponse, AuthMFAVerifyResponse, Factor, SupabaseClient } from '@supabase/supabase-js';
import { buildAuthCallbackUrl, persistAuthRedirectState, readAuthCallbackState } from '@/lib/authRedirect';
import { isBrandedGoogleOAuthConfigured, startBrandedGoogleOAuth } from '@/lib/googleAuth';
import { clearQueryCache } from '@/components/QueryClientProvider';
import { notifySignupEmails } from '@/lib/signupNotifications';
import { ensureProfileForUser, hasProfileForUser } from '@/lib/profileSync';
import {
    getEmailVerificationRedirectUrl,
    isEmailNotConfirmedError,
    isEmailVerifiedUser,
    requestBackendVerificationEmail,
    UNVERIFIED_SIGNIN_MESSAGE,
} from '@/lib/emailVerification';
import { PRIVATE_ADMIN_PATH, SUPER_ADMIN_EMAIL, isSoleAdminEmail } from '@/config/constants';

export interface MFAEnrollResult {
    id: string;
    type: 'totp';
    totp: {
        qr_code: string;
        secret: string;
        uri: string;
    };
}

export type AuthBackend = 'shop' | 'beeyield' | 'ceba';

export interface AuthContextType {
    // Current active user/session based on path
    user: User | null;
    session: Session | null;
    loading: boolean;
    activeBackend: AuthBackend;

    // Backend-specific users & sessions
    shopUser: User | null;
    beeyieldUser: User | null;
    cebaUser: User | null;
    shopSession: Session | null;
    beeyieldSession: Session | null;
    cebaSession: Session | null;

    // BeeYield portal access (authoritatively backed by public.profiles.beeyield_access)
    beeyieldAccess: boolean | null;
    beeyieldAccessLoading: boolean;
    refreshBeeYieldAccess: () => Promise<boolean>;

    // Methods
    signIn: (email: string, password: string, backend?: AuthBackend) => Promise<{ error: AuthError | null; mfaRequired?: boolean; emailNotConfirmed?: boolean }>;
    signUp: (
        email: string,
        password: string,
        metadata?: Record<string, any>,
        backend?: AuthBackend,
        options?: { emailRedirectTo?: string }
    ) => Promise<{ error: AuthError | null; data?: { user: User | null; session: Session | null }; requiresEmailVerification?: boolean }>;
    signInWithGoogle: (
        metadata?: Record<string, any>,
        backend?: AuthBackend,
        options?: { redirectTo?: string }
    ) => Promise<{ error: AuthError | null }>;
    signOut: (backend?: AuthBackend | 'all') => Promise<void>;

    // Password Reset Methods
    resetPassword: (email: string, backend?: AuthBackend) => Promise<{ error: AuthError | null }>;
    updatePassword: (newPassword: string, backend?: AuthBackend) => Promise<{ error: AuthError | null }>;
    updateUser: (metadata: Record<string, any>, backend?: AuthBackend) => Promise<{ error: AuthError | null }>;

    // MFA Methods
    mfaRequired: boolean;
    mfaFactorId: string | null;
    enrollMFA: (backend?: AuthBackend) => Promise<{ data: MFAEnrollResult | null; error: Error | null }>;
    verifyMFAEnrollment: (factorId: string, code: string, backend?: AuthBackend) => Promise<{ error: Error | null }>;
    verifyMFAChallenge: (code: string, backend?: AuthBackend) => Promise<{ error: Error | null }>;
    unenrollMFA: (factorId: string, backend?: AuthBackend) => Promise<{ error: Error | null }>;
    getMFAFactors: (backend?: AuthBackend) => Promise<{ factors: Factor[]; error: Error | null }>;
    hasMFAEnabled: (backend?: AuthBackend) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

const SHOP_STORAGE_KEYS = [
    'beeyield_cart',
    'beeyield_customer_cart_v2',
    'beeyield_customer_orders',
    'beeyield_saved_addresses',
    'shop_vaulted_cards',
    'beeyield_vaulted_cards',
    'beeyield_support_tickets',
    'beeyield_wishlist',
    'shop_local_user',
] as const;

const BEEYIELD_STORAGE_KEYS = [
    'beeyield_local_user',
    'beeyield_auth:email',
    'beeyield:auth:email',
    'beeyield_saved_email',
    'beeyield_user_profile',
    'profile',
] as const;

interface AuthProviderProps {
    children: ReactNode;
}

const readStoredVerifiedSession = (storageKey: string): Session | null => {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const candidate: Session | null =
            parsed?.access_token && parsed?.user
                ? (parsed as Session)
                : parsed?.currentSession?.access_token && parsed?.currentSession?.user
                    ? (parsed.currentSession as Session)
                    : null;
        if (!candidate?.user || !isEmailVerifiedUser(candidate.user)) {
            return null;
        }
        return candidate;
    } catch {
        return null;
    }
};

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    const initialShopSession = useMemo(() => readStoredVerifiedSession('sb-auth-token-shop'), []);
    const initialBeeyieldSession = useMemo(() => readStoredVerifiedSession('sb-auth-token-beeyield'), []);
    const initialCebaSession = useMemo(() => readStoredVerifiedSession('sb-auth-token-ceba'), []);

    const [shopUser, setShopUser] = useState<User | null>(initialShopSession?.user ?? null);
    const [shopSession, setShopSession] = useState<Session | null>(initialShopSession);
    const [beeyieldUser, setBeeyieldUser] = useState<User | null>(initialBeeyieldSession?.user ?? null);
    const [beeyieldSession, setBeeyieldSession] = useState<Session | null>(initialBeeyieldSession);
    const [cebaUser, setCebaUser] = useState<User | null>(initialCebaSession?.user ?? null);
    const [cebaSession, setCebaSession] = useState<Session | null>(initialCebaSession);

    const location = useLocation();
    const [loading, setLoading] = useState(true);
    const [mfaRequired, setMfaRequired] = useState(false);
    const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
    const [beeyieldAccess, setBeeyieldAccess] = useState<boolean | null>(() => {
        if (!initialBeeyieldSession?.user) return null;
        return isSoleAdminEmail(initialBeeyieldSession.user.email) ? true : null;
    });
    const [beeyieldAccessLoading, setBeeyieldAccessLoading] = useState<boolean>(() => {
        if (!initialBeeyieldSession?.user) return false;
        return !isSoleAdminEmail(initialBeeyieldSession.user.email);
    });

    // Derive active backend synchronously from location pathname (eliminates 1-frame race)
    const getActiveBackendFromPath = useCallback((path: string): AuthBackend => {
        const lowerPath = path.toLowerCase();
        if (
            (PRIVATE_ADMIN_PATH && lowerPath.startsWith(PRIVATE_ADMIN_PATH.toLowerCase())) ||
            lowerPath.includes('/ceba') ||
            lowerPath.startsWith('/admin')
        ) {
            return 'ceba';
        }
        if (
            lowerPath.includes('/beeyield') ||
            lowerPath.startsWith('/assistant') ||
            lowerPath.startsWith('/bee-calculator') ||
            lowerPath.startsWith('/calculator-suite') ||
            lowerPath.startsWith('/measurements') ||
            lowerPath === '/auth'
        ) {
            return 'beeyield';
        }
        if (lowerPath.includes('/auth/callback')) {
            return readAuthCallbackState().backend as AuthBackend;
        }
        return 'shop';
    }, []);

    const activeBackend = useMemo(
        () => getActiveBackendFromPath(location.pathname),
        [location.pathname, getActiveBackendFromPath]
    );

    const getClient = (backend?: AuthBackend): SupabaseClient => {
        const target = backend || activeBackend;
        if (target === 'ceba') return supabaseCEBA!;
        if (target === 'beeyield') return supabaseBeeYield!;
        return supabaseShop!;
    };

    const platformError = (message: string) => ({ message } as AuthError);

    const withAuthTimeout = async <T,>(operation: string, promise: Promise<T>, timeoutMs = 3500): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([
                promise,
                new Promise<T>((_, reject) => {
                    timer = setTimeout(() => reject(new Error(`${operation} timed out`)), timeoutMs);
                }),
            ]);
        } finally {
            if (timer) clearTimeout(timer);
        }
    };

    const userWasCreatedForBackend = (user: User, backend: AuthBackend) => {
        const metadata = user.user_metadata ?? {};
        if (backend === 'shop') return true;
        if (metadata.auth_backend === backend) return true;
        if (backend === 'beeyield' && metadata.beeyield_active === true) return true;
        if (backend === 'ceba' && metadata.ceba_active === true) return true;
        return false;
    };

    const canBootstrapMissingProfile = (user: User, backend: AuthBackend) => {
        if (backend === 'shop') return true;
        if (backend === 'beeyield') return false;
        if (userWasCreatedForBackend(user, backend)) return true;

        if (backend === 'ceba') {
            const role = user.user_metadata?.role;
            const email = user.email?.toLowerCase() ?? '';
            return role === 'admin'
                || role === 'super_admin'
                || email === SUPER_ADMIN_EMAIL.toLowerCase();
        }

        return false;
    };

    const resolveBeeYieldAccess = useCallback(async (uid: string, email?: string | null, metadata?: Record<string, any>): Promise<boolean> => {
        if (isSoleAdminEmail(email)) return true;
        if (!supabaseBeeYield) return false;

        try {
            const { data, error } = await withAuthTimeout(
                'beeyield access check',
                (supabaseBeeYield as any)
                    .from('profiles')
                    .select('beeyield_access')
                    .eq('id', uid)
                    .maybeSingle(),
                4000,
            ) as { data: { beeyield_access?: boolean } | null; error: any };

            if (!error && data?.beeyield_access === true) {
                return true;
            }

            // Preserve access for existing signed-up users who already own apiaries/hives/beeyield_profiles
            // (even if the SQL backfill hasn't run yet or the profiles query experienced a transient RLS/network issue)
            const [apiaryCheck, hiveCheck, bpCheck] = await Promise.allSettled([
                (supabaseBeeYield as any).from('apiaries').select('id').eq('user_id', uid).limit(1),
                (supabaseBeeYield as any).from('hives').select('id').eq('user_id', uid).limit(1),
                (supabaseBeeYield as any).from('beeyield_profiles').select('id').eq('id', uid).limit(1),
            ]);
            const ownsOperationalData = [apiaryCheck, hiveCheck, bpCheck].some(
                (res) => res.status === 'fulfilled' && !res.value?.error && Array.isArray(res.value?.data) && res.value.data.length > 0
            );
            if (ownsOperationalData) return true;

            if (error || !data) {
                const meta = metadata || {};
                return meta.beeyield_active === true || meta.auth_backend === 'beeyield';
            }
            return false;
        } catch (err) {
            console.warn('Unable to verify BeeYield workspace access:', err);
            const meta = metadata || {};
            return meta.beeyield_active === true || meta.auth_backend === 'beeyield';
        }
    }, []);

    const fetchBeeYieldAccessForUser = useCallback(async (targetUser: User | null): Promise<boolean> => {
        if (!targetUser) {
            setBeeyieldAccess(null);
            setBeeyieldAccessLoading(false);
            return false;
        }
        if (isSoleAdminEmail(targetUser.email)) {
            setBeeyieldAccess(true);
            setBeeyieldAccessLoading(false);
            return true;
        }
        if (!supabaseBeeYield) {
            setBeeyieldAccess(false);
            setBeeyieldAccessLoading(false);
            return false;
        }

        setBeeyieldAccessLoading(true);
        const allowed = await resolveBeeYieldAccess(targetUser.id, targetUser.email, targetUser.user_metadata);
        setBeeyieldAccess(allowed);
        setBeeyieldAccessLoading(false);
        return allowed;
    }, [resolveBeeYieldAccess]);

    const refreshBeeYieldAccess = useCallback(async () => {
        return fetchBeeYieldAccessForUser(beeyieldUser);
    }, [fetchBeeYieldAccessForUser, beeyieldUser]);

    const beeyieldUserId = beeyieldUser?.id ?? null;
    const beeyieldUserEmail = beeyieldUser?.email ?? null;
    const beeyieldUserMetadata = beeyieldUser?.user_metadata;

    useEffect(() => {
        let cancelled = false;
        if (!beeyieldUserId) {
            setBeeyieldAccess(null);
            setBeeyieldAccessLoading(false);
            return;
        }
        if (isSoleAdminEmail(beeyieldUserEmail)) {
            setBeeyieldAccess(true);
            setBeeyieldAccessLoading(false);
            return;
        }
        setBeeyieldAccessLoading(true);
        void (async () => {
            const allowed = await resolveBeeYieldAccess(beeyieldUserId, beeyieldUserEmail, beeyieldUserMetadata);
            if (!cancelled) {
                setBeeyieldAccess(allowed);
                setBeeyieldAccessLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [beeyieldUserId, beeyieldUserEmail, beeyieldUserMetadata, resolveBeeYieldAccess]);

    const requirePlatformMembership = async (client: SupabaseClient, backend: AuthBackend, user: User) => {
        if (backend === 'beeyield') {
            if (isSoleAdminEmail(user.email)) {
                setBeeyieldAccess(true);
                setBeeyieldAccessLoading(false);
                return null;
            }
            const allowed = await fetchBeeYieldAccessForUser(user);
            if (!allowed) {
                await client.auth.signOut({ scope: 'local' }).catch(() => {});
                return platformError(
                    'This email is registered as a BeeYield Shop customer account and does not have BeeYield workspace access. Sign in at the Shop or activate a BeeYield account.'
                );
            }
            return null;
        }

        const profile = await withAuthTimeout(
            `${backend} profile verification`,
            hasProfileForUser(client, backend, user.id),
        ).catch((error) => {
            console.warn(`Timed out verifying ${backend} profile; allowing Supabase-authenticated session`, error);
            return { exists: false, error: null, timedOut: true };
        });

        if ('timedOut' in profile && profile.timedOut) {
            return userWasCreatedForBackend(user, backend)
                ? null
                : platformError('We could not verify your account for this area. Please try again.');
        }

        if (profile.error) {
            console.error(`Unable to verify ${backend} profile`, profile.error);
            return platformError('We could not verify your account for this area. Please try again.');
        }

        if (profile.exists) {
            return null;
        }

        if (!canBootstrapMissingProfile(user, backend)) {
            await client.auth.signOut();
            const area = backend === 'ceba' ? 'admin dashboard' : 'shop';
            return platformError(`This email is not registered for the ${area}. Please create the right account first.`);
        }

        const { error } = await withAuthTimeout(
            `${backend} profile sync`,
            ensureProfileForUser(client, backend, user, {
                role: backend === 'ceba'
                    ? (user.user_metadata?.role === 'super_admin' ? 'super_admin' : 'admin')
                    : typeof user.user_metadata?.role === 'string'
                        ? user.user_metadata.role
                        : 'user',
            }),
        ).catch((error) => {
            console.warn(`Timed out syncing ${backend} profile; continuing login`, error);
            return { error: null };
        });

        if (error) {
            console.error(`Unable to create ${backend} profile`, error);
            if (backend === 'shop') {
                console.warn('Allowing shop customer session to proceed despite profile sync error.');
                return null;
            }
            await client.auth.signOut();
            return platformError('Your account was authenticated, but the platform profile could not be created.');
        }

        return null;
    };

    useEffect(() => {
        const clearCorruptSessions = () => {
            try {
                localStorage.removeItem('sb-auth-token-shop');
                localStorage.removeItem('sb-auth-token-beeyield');
                localStorage.removeItem('sb-auth-token-ceba');
            } catch (e) {
                console.warn('Unable to clear stored auth tokens', e);
            }
        };

        let initCompleted = false;

        const initAuth = async () => {
            // Short-circuit if no supabase clients exist
            if (!supabaseShop && !supabaseBeeYield && !supabaseCEBA) {
                initCompleted = true;
                setLoading(false);
                return;
            }

            try {
                // Fetch sessions in parallel - handle errors gracefully
                const results = await Promise.allSettled([
                    supabaseShop?.auth.getSession(),
                    supabaseBeeYield?.auth.getSession(),
                    supabaseCEBA?.auth.getSession()
                ]);

                if (results[0].status === 'fulfilled') {
                    const s = results[0].value?.data?.session ?? null;
                    if (s && isEmailVerifiedUser(s.user)) {
                        setShopSession(s);
                        setShopUser(s.user);
                    } else if (s) {
                        setShopSession(null);
                        setShopUser(null);
                        void supabaseShop?.auth.signOut({ scope: 'local' }).catch(() => {});
                    } else if (!results[0].value?.error) {
                        setShopSession(null);
                        setShopUser(null);
                    }
                }

                if (results[1].status === 'fulfilled') {
                    const s = results[1].value?.data?.session ?? null;
                    if (s && isEmailVerifiedUser(s.user)) {
                        setBeeyieldSession(s);
                        setBeeyieldUser(s.user);
                    } else if (s) {
                        setBeeyieldSession(null);
                        setBeeyieldUser(null);
                        void supabaseBeeYield?.auth.signOut({ scope: 'local' }).catch(() => {});
                    } else if (!results[1].value?.error) {
                        setBeeyieldSession(null);
                        setBeeyieldUser(null);
                    }
                }

                if (results[2].status === 'fulfilled') {
                    const s = results[2].value?.data?.session ?? null;
                    if (s && isEmailVerifiedUser(s.user)) {
                        setCebaSession(s);
                        setCebaUser(s.user);
                    } else if (s) {
                        setCebaSession(null);
                        setCebaUser(null);
                        void supabaseCEBA?.auth.signOut({ scope: 'local' }).catch(() => {});
                    } else if (!results[2].value?.error) {
                        setCebaSession(null);
                        setCebaUser(null);
                    }
                }
            } catch (err) {
                console.error('Auth initialization error:', err);
                if (err instanceof URIError) {
                    // Corrupted token or bad hash; clear persisted sessions and force fresh state
                    clearCorruptSessions();
                    await Promise.allSettled([
                        supabaseShop?.auth.signOut(),
                        supabaseBeeYield?.auth.signOut(),
                        supabaseCEBA?.auth.signOut()
                    ]);
                }
            } finally {
                initCompleted = true;
                setLoading(false);
            }
        };

        initAuth();

        const subscriptions: Array<{ data: { subscription: { unsubscribe: () => void } } }> = [];

        if (supabaseShop) {
            subscriptions.push(supabaseShop.auth.onAuthStateChange((event, session) => {
                if (!initCompleted && !session && event !== 'SIGNED_OUT') {
                    return;
                }
                if (session?.user && !isEmailVerifiedUser(session.user)) {
                    setShopSession(null);
                    setShopUser(null);
                    return;
                }
                setShopSession(session);
                setShopUser(session?.user ?? null);
            }));
        }

        if (supabaseBeeYield) {
            subscriptions.push(supabaseBeeYield.auth.onAuthStateChange((event, session) => {
                if (!initCompleted && !session && event !== 'SIGNED_OUT') {
                    return;
                }
                if (session?.user && !isEmailVerifiedUser(session.user)) {
                    setBeeyieldSession(null);
                    setBeeyieldUser(null);
                    return;
                }
                setBeeyieldSession(session);
                setBeeyieldUser(session?.user ?? null);
            }));
        }

        if (supabaseCEBA) {
            subscriptions.push(supabaseCEBA.auth.onAuthStateChange((event, session) => {
                if (!initCompleted && !session && event !== 'SIGNED_OUT') {
                    return;
                }
                if (session?.user && !isEmailVerifiedUser(session.user)) {
                    setCebaSession(null);
                    setCebaUser(null);
                    return;
                }
                setCebaSession(session);
                setCebaUser(session?.user ?? null);
            }));
        }

        return () => {
            subscriptions.forEach(sub => sub.data.subscription.unsubscribe());
        };
    }, []);

    // Derived user/session for backward compatibility
    const user = useMemo(() => {
        if (activeBackend === 'ceba') return cebaUser;
        if (activeBackend === 'beeyield') return beeyieldUser;
        return shopUser;
    }, [activeBackend, shopUser, beeyieldUser, cebaUser]);

    const lastUserIdRef = React.useRef<string | null>(null);
    useEffect(() => {
        const currentId = user?.id ?? null;
        if (lastUserIdRef.current !== null && lastUserIdRef.current !== currentId) {
            void clearQueryCache().catch(() => {});
        }
        lastUserIdRef.current = currentId;
    }, [user?.id]);

    const session = useMemo(() => {
        if (activeBackend === 'ceba') return cebaSession;
        if (activeBackend === 'beeyield') return beeyieldSession;
        return shopSession;
    }, [activeBackend, shopSession, beeyieldSession, cebaSession]);

    // Keep the legacy `@/integrations/supabase/client` (sb-auth-token-knowledge)
    // authenticated ONLY with a verified BeeYield session that has `beeyieldAccess === true`
    // (never fall back to shopSession).
    const beeyieldToken = beeyieldAccess === true ? (beeyieldSession?.access_token || null) : null;
    const beeyieldRefresh = beeyieldAccess === true ? (beeyieldSession?.refresh_token || null) : null;
    const beeyieldExpiresAt = beeyieldSession?.expires_at || 0;
    useEffect(() => {
        if (loading || beeyieldAccessLoading) return;
        let cancelled = false;
        const syncKnowledgeSession = async () => {
            try {
                const { supabase: knowledgeSupabase } = await import('@/integrations/supabase/client');
                if (cancelled || !knowledgeSupabase?.auth) return;
                const nowSec = Math.floor(Date.now() / 1000);
                // Only push non-expired tokens so knowledgeSupabase never triggers a competing
                // refresh-token exchange against Supabase's single-use refresh token rotation.
                if (beeyieldAccess === true && beeyieldToken && beeyieldRefresh && (!beeyieldExpiresAt || beeyieldExpiresAt > nowSec + 30)) {
                    const { data } = await knowledgeSupabase.auth.getSession();
                    if (data?.session?.access_token !== beeyieldToken) {
                        await knowledgeSupabase.auth.setSession({
                            access_token: beeyieldToken,
                            refresh_token: beeyieldRefresh,
                        });
                    }
                } else {
                    await knowledgeSupabase.auth.signOut({ scope: 'local' }).catch(() => {});
                }
            } catch {
                // non-blocking
            }
        };
        void syncKnowledgeSession();
        return () => {
            cancelled = true;
        };
    }, [loading, beeyieldAccessLoading, beeyieldAccess, beeyieldToken, beeyieldRefresh, beeyieldExpiresAt]);

    const signIn = async (email: string, password: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        const targetBackend = backend || activeBackend;
        const { data, error } = await client.auth.signInWithPassword({ email, password });

        if (error) {
            if (isEmailNotConfirmedError(error)) {
                return {
                    error: { ...error, message: UNVERIFIED_SIGNIN_MESSAGE } as AuthError,
                    emailNotConfirmed: true,
                };
            }
            return { error };
        }

        if (data?.session === null && !error) {
            const { data: factorsData } = await client.auth.mfa.listFactors();
            if (factorsData?.totp && factorsData.totp.length > 0) {
                const factor = factorsData.totp[0];
                setMfaRequired(true);
                setMfaFactorId(factor.id);
                return { error: null, mfaRequired: true };
            }
        }

        if (data?.user) {
            if (!isEmailVerifiedUser(data.user)) {
                await client.auth.signOut().catch(() => {});
                return {
                    error: {
                        name: 'AuthApiError',
                        message: UNVERIFIED_SIGNIN_MESSAGE,
                        status: 400,
                    } as AuthError,
                    emailNotConfirmed: true,
                };
            }

            const membershipError = await requirePlatformMembership(client, targetBackend, data.user);
            if (membershipError) {
                return { error: membershipError };
            }
        }

        return { error: null };
    };

    const signUp = async (
        email: string,
        password: string,
        metadata?: Record<string, any>,
        backend?: AuthBackend,
        options?: { emailRedirectTo?: string }
    ) => {
        const client = getClient(backend);
        const targetBackend = backend || activeBackend;
        const cleanEmail = email.trim().toLowerCase();
        const fullName =
            metadata?.full_name
            || metadata?.name
            || [metadata?.first_name, metadata?.last_name].filter(Boolean).join(' ').trim();
        const { data, error } = await client.auth.signUp({
            email: cleanEmail,
            password,
            options: {
                data: {
                    ...metadata,
                    ...(fullName ? { full_name: fullName } : {}),
                    auth_backend: targetBackend,
                    beeyield_active: targetBackend === 'beeyield',
                    shop_active: targetBackend === 'shop',
                    signup_source: targetBackend,
                },
                emailRedirectTo:
                    options?.emailRedirectTo
                    || getEmailVerificationRedirectUrl(targetBackend),
            },
        });
        const isExistingDuplicate = Boolean(
            data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0
        );
        if (error || !data.user || isExistingDuplicate) {
            return { error, data: { user: data.user, session: data.session }, requiresEmailVerification: false };
        }

        let requiresEmailVerification = !data.session || !isEmailVerifiedUser(data.user);

        if (!requiresEmailVerification && data.session) {
            const verifyDispatch = await requestBackendVerificationEmail({
                accessToken: data.session.access_token,
                email: cleanEmail,
                fullName,
                backend: targetBackend,
            });
            if (verifyDispatch.verificationRequired) {
                requiresEmailVerification = true;
                await client.auth.signOut().catch(() => {});
            }
        } else if (data.session) {
            await client.auth.signOut().catch(() => {});
        }

        void notifySignupEmails({
            email: cleanEmail,
            fullName,
            phone: metadata?.phone || '',
            country: metadata?.country || '',
            source: targetBackend,
            emailConfirmed: !requiresEmailVerification,
        });

        return {
            error: null,
            data: { user: data.user, session: requiresEmailVerification ? null : data.session },
            requiresEmailVerification,
        };
    };

    const signInWithGoogle = async (
        metadata?: Record<string, any>,
        backend?: AuthBackend,
        options?: { redirectTo?: string }
    ) => {
        const targetBackend = backend || activeBackend;
        let resolvedIntent: 'login' | 'signup' = metadata?.intent === 'signup' ? 'signup' : 'login';
        let resolvedReturnTo = options?.redirectTo;

        if (options?.redirectTo) {
            try {
                const parsed = new URL(options.redirectTo, window.location.origin);
                if (parsed.searchParams.get('intent') === 'signup') {
                    resolvedIntent = 'signup';
                }
                const innerReturnTo = parsed.searchParams.get('returnTo');
                if (innerReturnTo && innerReturnTo.startsWith('/') && !innerReturnTo.startsWith('//')) {
                    resolvedReturnTo = innerReturnTo;
                }
            } catch {
                // Keep original redirectTo
            }
        }

        const safeReturnTo =
            resolvedReturnTo && resolvedReturnTo.startsWith('/') && !resolvedReturnTo.startsWith('//')
                ? resolvedReturnTo
                : undefined;

        persistAuthRedirectState({
            backend: targetBackend,
            returnTo: safeReturnTo,
            intent: resolvedIntent,
        });

        if (isBrandedGoogleOAuthConfigured()) {
            try {
                await startBrandedGoogleOAuth({
                    backend: targetBackend,
                    returnTo: options?.redirectTo || safeReturnTo || '/',
                    intent: resolvedIntent,
                });
                return { error: null };
            } catch (err: any) {
                return { error: err };
            }
        }
        const client = getClient(backend);
        const callbackUrl =
            options?.redirectTo && options.redirectTo.includes('/auth/callback')
                ? options.redirectTo
                : buildAuthCallbackUrl({
                      backend: targetBackend,
                      returnTo: safeReturnTo,
                      intent: resolvedIntent,
                  });
        const { error } = await client.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: callbackUrl,
                queryParams: {
                    access_type: 'offline',
                    prompt: resolvedIntent === 'signup' ? 'select_account consent' : 'select_account',
                },
            },
        });
        return { error };
    };

    const signOut = async (backend?: AuthBackend | 'all') => {
        const target = backend || activeBackend;
        void clearQueryCache().catch(() => {});
        try {
            if (target === 'shop' || target === 'all') {
                for (const k of SHOP_STORAGE_KEYS) {
                    localStorage.removeItem(k);
                }
            }
            if (target === 'beeyield' || target === 'all') {
                for (const k of BEEYIELD_STORAGE_KEYS) {
                    localStorage.removeItem(k);
                }
            }
        } catch {}
        setMfaRequired(false);
        setMfaFactorId(null);

        if (target === 'all') {
            setBeeyieldAccess(null);
            setBeeyieldAccessLoading(false);
            await Promise.allSettled([
                supabaseShop?.auth.signOut(),
                supabaseBeeYield?.auth.signOut(),
                supabaseCEBA?.auth.signOut()
            ]);
        } else {
            if (target === 'beeyield') {
                setBeeyieldAccess(null);
                setBeeyieldAccessLoading(false);
            }
            const client = getClient(target);
            await client.auth.signOut();
        }
    };

    const resetPassword = async (email: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        const { error } = await client.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/update-password`,
        });
        return { error };
    };

    const updatePassword = async (newPassword: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        const { error } = await client.auth.updateUser({ password: newPassword });
        return { error };
    };

    const updateUser = async (metadata: Record<string, any>, backend?: AuthBackend) => {
        const client = getClient(backend);
        const { error } = await client.auth.updateUser({ data: metadata });
        return { error };
    };

    const enrollMFA = async (backend?: AuthBackend) => {
        const client = getClient(backend);
        try {
            const { data, error } = await client.auth.mfa.enroll({
                factorType: 'totp',
                friendlyName: 'BeeYield Authenticator',
            }) as AuthMFAEnrollResponse;
            if (error) throw error;
            return { data: data as MFAEnrollResult, error: null };
        } catch (err) {
            return { data: null, error: err as Error };
        }
    };

    const verifyMFAEnrollment = async (factorId: string, code: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        try {
            const { data: challengeData, error: challengeError } = await client.auth.mfa.challenge({ factorId }) as AuthMFAChallengeResponse;
            if (challengeError) throw challengeError;
            const { error: verifyError } = await client.auth.mfa.verify({ factorId, challengeId: challengeData.id, code }) as AuthMFAVerifyResponse;
            if (verifyError) throw verifyError;
            return { error: null };
        } catch (err) {
            return { error: err as Error };
        }
    };

    const verifyMFAChallenge = async (code: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        if (!mfaFactorId) return { error: new Error('No MFA factor ID available') };
        try {
            const { data: challengeData, error: challengeError } = await client.auth.mfa.challenge({ factorId: mfaFactorId }) as AuthMFAChallengeResponse;
            if (challengeError) throw challengeError;
            const { error: verifyError } = await client.auth.mfa.verify({ factorId: mfaFactorId, challengeId: challengeData.id, code }) as AuthMFAVerifyResponse;
            if (verifyError) throw verifyError;
            const { data: { user } } = await client.auth.getUser();
            if (user) {
                const membershipError = await requirePlatformMembership(client, backend || activeBackend, user);
                if (membershipError) throw new Error(membershipError.message);
            }
            setMfaRequired(false);
            setMfaFactorId(null);
            return { error: null };
        } catch (err) {
            return { error: err as Error };
        }
    };

    const unenrollMFA = async (factorId: string, backend?: AuthBackend) => {
        const client = getClient(backend);
        try {
            const { error } = await client.auth.mfa.unenroll({ factorId });
            if (error) throw error;
            return { error: null };
        } catch (err) {
            return { error: err as Error };
        }
    };

    const getMFAFactors = async (backend?: AuthBackend) => {
        const client = getClient(backend);
        try {
            const { data, error } = await client.auth.mfa.listFactors();
            if (error) throw error;
            return { factors: data.totp || [], error: null };
        } catch (err) {
            return { factors: [], error: err as Error };
        }
    };

    const hasMFAEnabled = async (backend?: AuthBackend) => {
        const client = getClient(backend);
        try {
            const { data } = await client.auth.mfa.listFactors();
            return (data?.totp?.length ?? 0) > 0;
        } catch {
            return false;
        }
    };

    const value = {
        user,
        session,
        loading,
        activeBackend,
        shopUser,
        beeyieldUser,
        cebaUser,
        shopSession,
        beeyieldSession,
        cebaSession,
        beeyieldAccess,
        beeyieldAccessLoading,
        refreshBeeYieldAccess,
        mfaRequired,
        mfaFactorId,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        resetPassword,
        updatePassword,
        updateUser,
        enrollMFA,
        verifyMFAEnrollment,
        verifyMFAChallenge,
        unenrollMFA,
        getMFAFactors,
        hasMFAEnabled,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthContext;
