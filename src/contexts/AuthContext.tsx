import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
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
import { SUPER_ADMIN_EMAIL } from '@/config/constants';

interface MFAEnrollResult {
    id: string;
    type: 'totp';
    totp: {
        qr_code: string;
        secret: string;
        uri: string;
    };
}

type AuthBackend = 'shop' | 'beeyield' | 'ceba';

interface AuthContextType {
    // Current active user/session based on path
    user: User | null;
    session: Session | null;
    loading: boolean;
    activeBackend: AuthBackend;

    // Backend-specific users
    shopUser: User | null;
    beeyieldUser: User | null;
    cebaUser: User | null;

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

// Internal sync component that uses useLocation from Router
const BackendSynchronizer = ({ onPathChange }: { onPathChange: (path: string) => void }) => {
    const location = useLocation();
    useEffect(() => {
        onPathChange(location.pathname);
    }, [location.pathname, onPathChange]);
    return null;
};

interface AuthProviderProps {
    children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    const [shopUser, setShopUser] = useState<User | null>(null);
    const [shopSession, setShopSession] = useState<Session | null>(null);
    const [beeyieldUser, setBeeyieldUser] = useState<User | null>(null);
    const [beeyieldSession, setBeeyieldSession] = useState<Session | null>(null);
    const [cebaUser, setCebaUser] = useState<User | null>(null);
    const [cebaSession, setCebaSession] = useState<Session | null>(null);

    const [loading, setLoading] = useState(true);
    const [mfaRequired, setMfaRequired] = useState(false);
    const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);

    // Determine current backend based on path
    const getActiveBackendFromPath = (path: string): AuthBackend => {
        const lowerPath = path.toLowerCase();
        if (lowerPath.includes('/ceba') || lowerPath.startsWith('/admin')) {
            return 'ceba';
        }
        if (lowerPath.includes('/beeyield')) {
            return 'beeyield';
        }
        if (lowerPath.includes('/auth/callback')) {
            return readAuthCallbackState().backend as AuthBackend;
        }
        return 'shop';
    };

    const [activeBackend, setActiveBackend] = useState<AuthBackend>(getActiveBackendFromPath(window.location.pathname));

    const handlePathChange = useMemo(() => (path: string) => {
        const newBackend = getActiveBackendFromPath(path);
        setActiveBackend(prev => prev !== newBackend ? newBackend : prev);
    }, []);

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
        if (backend === 'shop' && metadata.shop_active === true) return true;
        if (backend === 'beeyield' && metadata.beeyield_active === true) return true;
        if (backend === 'ceba' && metadata.ceba_active === true) return true;
        return false;
    };

    const canBootstrapMissingProfile = (user: User, backend: AuthBackend) => {
        if (backend === 'shop') return true;
        if (backend === 'beeyield') return true;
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

    const requirePlatformMembership = async (client: SupabaseClient, backend: AuthBackend, user: User) => {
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
            const area = backend === 'beeyield' ? 'BeeYield dashboard' : backend === 'ceba' ? 'admin dashboard' : 'shop';
            return platformError(`This email is not registered for the ${area}. Please create the right account first.`);
        }

        const { error } = await withAuthTimeout(
            `${backend} profile sync`,
            ensureProfileForUser(client, backend, user, {
                role: backend === 'ceba'
                    ? (user.user_metadata?.role === 'super_admin' ? 'super_admin' : 'admin')
                    : typeof user.user_metadata?.role === 'string'
                        ? user.user_metadata.role
                        : backend === 'beeyield'
                            ? 'professional'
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

        const initAuth = async () => {
            // Short-circuit if no supabase clients exist
            if (!supabaseShop && !supabaseBeeYield && !supabaseCEBA) {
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

                if (results[0].status === 'fulfilled' && results[0].value?.data?.session) {
                    const s = results[0].value.data.session;
                    if (isEmailVerifiedUser(s.user)) {
                        setShopSession(s);
                        setShopUser(s.user);
                    } else {
                        void supabaseShop?.auth.signOut({ scope: 'local' }).catch(() => {});
                    }
                }

                if (results[1].status === 'fulfilled' && results[1].value?.data?.session) {
                    const s = results[1].value.data.session;
                    if (isEmailVerifiedUser(s.user)) {
                        setBeeyieldSession(s);
                        setBeeyieldUser(s.user);
                    } else {
                        void supabaseBeeYield?.auth.signOut({ scope: 'local' }).catch(() => {});
                    }
                }

                if (results[2].status === 'fulfilled' && results[2].value?.data?.session) {
                    const s = results[2].value.data.session;
                    if (isEmailVerifiedUser(s.user)) {
                        setCebaSession(s);
                        setCebaUser(s.user);
                    } else {
                        void supabaseCEBA?.auth.signOut({ scope: 'local' }).catch(() => {});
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
                setLoading(false);
            }
        };

        initAuth();

        const subscriptions: Array<{ data: { subscription: { unsubscribe: () => void } } }> = [];

        if (supabaseShop) {
            subscriptions.push(supabaseShop.auth.onAuthStateChange((_event, session) => {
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
            subscriptions.push(supabaseBeeYield.auth.onAuthStateChange((_event, session) => {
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
            subscriptions.push(supabaseCEBA.auth.onAuthStateChange((_event, session) => {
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
    // authenticated with the active BeeYield/Shop session so tools querying it
    // directly pass strict per-user RLS (`user_id = auth.uid()`).
    const activeToken = beeyieldSession?.access_token || shopSession?.access_token || null;
    const activeRefresh = beeyieldSession?.refresh_token || shopSession?.refresh_token || null;
    useEffect(() => {
        let cancelled = false;
        const syncKnowledgeSession = async () => {
            try {
                const { supabase: knowledgeSupabase } = await import('@/integrations/supabase/client');
                if (cancelled || !knowledgeSupabase?.auth) return;
                if (activeToken && activeRefresh) {
                    const { data } = await knowledgeSupabase.auth.getSession();
                    if (data?.session?.access_token !== activeToken) {
                        await knowledgeSupabase.auth.setSession({
                            access_token: activeToken,
                            refresh_token: activeRefresh,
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
    }, [activeToken, activeRefresh]);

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
                    [`${targetBackend}_active`]: true,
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
                queryParams: { access_type: 'offline', prompt: 'select_account' },
            },
        });
        return { error };
    };

    const signOut = async (backend?: AuthBackend | 'all') => {
        void clearQueryCache().catch(() => {});
        try {
            for (const k of [
                'beeyield_local_user',
                'beeyield_auth:email',
                'beeyield:auth:email',
                'beeyield_saved_email',
                'beeyield_user_profile',
                'profile',
            ]) {
                localStorage.removeItem(k);
            }
        } catch {}
        setMfaRequired(false);
        setMfaFactorId(null);

        if (backend === 'all') {
            await Promise.allSettled([
                supabaseShop?.auth.signOut(),
                supabaseBeeYield?.auth.signOut(),
                supabaseCEBA?.auth.signOut()
            ]);
        } else {
            const client = getClient(backend);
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
            {/* Note: This component MUST be rendered inside a Router. 
                Move AuthProvider inside BrowserRouter in main.tsx if using this. */}
            <BackendSynchronizer onPathChange={handlePathChange} />
        </AuthContext.Provider>
    );
};

export default AuthContext;
