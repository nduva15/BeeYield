import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { SUPER_ADMIN_EMAIL, isSoleAdminEmail } from '@/config/constants';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import { GoogleDataConsentModal } from '@/components/auth/GoogleDataConsentModal';
import { ensureProfileForUser, hasProfileForUser } from '@/lib/profileSync';
import { clearAuthRedirectState, getLoginPathForBackend, readAuthCallbackState } from '@/lib/authRedirect';
import { consumeGoogleIdTokenFromHash } from '@/lib/googleAuth';
import { clearQueryCache } from '@/components/QueryClientProvider';
import { notifySignupEmails } from '@/lib/signupNotifications';
import { setBeeYieldPendingOnboarding } from '@/lib/beeyieldOnboarding';
import { trackSignUp } from '@/lib/analytics';

/**
 * Auth Callback Page
 * Handles the redirect from OAuth providers (Google OIDC / Supabase OAuth PKCE / implicit hash).
 * Always auto-provisions shop & beeyield platform profiles so Google sign-up and sign-in
 * create the user's account and sign them in seamlessly.
 */
interface PendingGoogleConsent {
    activeClient: any;
    session: any;
    user: any;
    storedBackend: 'shop' | 'beeyield' | 'ceba';
    callbackState: {
        backend: 'shop' | 'beeyield' | 'ceba';
        returnTo?: string;
        intent?: 'login' | 'signup';
        requireMetadata?: Record<string, any> | null;
    };
    profileExists: boolean;
    isNewAccount: boolean;
    isEmailVerificationFlow: boolean;
    shouldCreatePlatformProfile: boolean;
}

const AuthCallback = () => {
    const navigate = useNavigate();
    const handledRef = useRef(false);
    const [pendingConsent, setPendingConsent] = useState<PendingGoogleConsent | null>(null);
    const [consentBusy, setConsentBusy] = useState(false);

    const finalizeAuthenticatedSession = useCallback(async (
        ctx: PendingGoogleConsent,
        acceptedGoogleConsent = false,
    ) => {
        const {
            activeClient,
            session,
            user,
            storedBackend,
            callbackState,
            profileExists,
            isNewAccount,
            isEmailVerificationFlow,
            shouldCreatePlatformProfile,
        } = ctx;

        if (user) {
            if (isNewAccount) {
                trackSignUp('google', storedBackend === 'beeyield' ? 'beeyield_dashboard' : storedBackend, {
                    from_sandbox: typeof window !== 'undefined' && Boolean(window.sessionStorage?.getItem('beeyield_pending_sandbox_result')),
                });
            }
            if (isNewAccount && user.email) {
                void notifySignupEmails({
                    email: user.email,
                    fullName: user.user_metadata?.full_name || user.user_metadata?.name || '',
                    phone: user.user_metadata?.phone || '',
                    country: user.user_metadata?.country || '',
                    source: `${storedBackend}_oauth`,
                    emailConfirmed: true,
                });
            }

            const targetRole = storedBackend === 'ceba'
                ? (user.user_metadata?.role === 'super_admin' ? 'super_admin' : 'admin')
                : storedBackend === 'beeyield'
                    ? 'professional'
                    : 'user';

            const metadataUpdates: Record<string, any> = {};
            const isSuperAdmin = user.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

            if (acceptedGoogleConsent) {
                metadataUpdates.google_data_consent_accepted = true;
                metadataUpdates.google_data_consent_accepted_at = new Date().toISOString();
            }

            if (!isSuperAdmin) {
                if (user.user_metadata?.email_verification_pending === true) {
                    metadataUpdates.email_verification_pending = false;
                    metadataUpdates.email_verified_at = new Date().toISOString();
                }
                if (user.user_metadata?.auth_backend !== storedBackend) {
                    metadataUpdates.auth_backend = storedBackend;
                }
                const activeFlag = `${storedBackend}_active`;
                if (user.user_metadata?.[activeFlag] !== true) {
                    metadataUpdates[activeFlag] = true;
                }
                if (
                    !user.user_metadata?.role
                    || (
                        storedBackend === 'ceba'
                        && shouldCreatePlatformProfile
                        && user.user_metadata.role !== 'super_admin'
                        && user.user_metadata.role !== 'admin'
                    )
                ) {
                    metadataUpdates.role = targetRole;
                }
                if (callbackState.requireMetadata) {
                    Object.entries(callbackState.requireMetadata).forEach(([key, value]) => {
                        if (user.user_metadata?.[key] !== value) {
                            metadataUpdates[key] = value;
                        }
                    });
                }
            }

            let activeUser = user;
            if (Object.keys(metadataUpdates).length > 0) {
                try {
                    const { data: updatedData } = await activeClient.auth.updateUser({
                        data: { ...user.user_metadata, ...metadataUpdates },
                    });
                    if (updatedData?.user) {
                        activeUser = updatedData.user;
                    }
                } catch (metaErr) {
                    console.warn('Non-fatal metadata sync warning:', metaErr);
                }
            }

            if (
                storedBackend === 'beeyield'
                && (callbackState.intent === 'signup' || acceptedGoogleConsent || isNewAccount)
                && session?.access_token
            ) {
                try {
                    const activateRes = await fetch('/api/v1/auth/activate-beeyield', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${session.access_token}`,
                        },
                    });
                    if (!activateRes.ok) {
                        const errBody = await activateRes.json().catch(() => ({}));
                        console.warn('BeeYield workspace activation warning:', activateRes.status, errBody);
                    }
                } catch (activateErr) {
                    console.warn('BeeYield workspace activation call failed:', activateErr);
                }
            }

            if (!profileExists || callbackState.intent === 'signup') {
                const { error: profileError } = await ensureProfileForUser(
                    activeClient,
                    storedBackend,
                    activeUser,
                    {
                        onlyIfMissing: callbackState.intent !== 'signup',
                        role: targetRole,
                    },
                );

                if (profileError) {
                    console.warn('Client profile upsert warning (trigger fallback active):', profileError);
                }
            }

            if (isNewAccount && activeUser.email) {
                const displayName =
                    activeUser.user_metadata?.full_name
                    || activeUser.user_metadata?.name
                    || [activeUser.user_metadata?.first_name, activeUser.user_metadata?.last_name]
                        .filter(Boolean)
                        .join(' ')
                    || '';
                void notifySignupEmails({
                    email: activeUser.email,
                    fullName: displayName,
                    source: storedBackend,
                    emailConfirmed: true,
                });
            }

            if (storedBackend === 'beeyield' && session.access_token && session.refresh_token) {
                try {
                    const { supabase: knowledgeSupabase } = await import('@/integrations/supabase/client');
                    if (knowledgeSupabase?.auth) {
                        await knowledgeSupabase.auth.setSession({
                            access_token: session.access_token,
                            refresh_token: session.refresh_token,
                        });
                    }
                } catch (syncErr) {
                    console.warn('Non-fatal BeeYield dashboard session sync warning:', syncErr);
                }
            }

            if (isNewAccount && storedBackend === 'beeyield') {
                setBeeYieldPendingOnboarding({ step: 'profile', email: activeUser.email || undefined });
            }
        }

        const fullName = (user?.user_metadata?.full_name || user?.user_metadata?.name) ||
            (user?.user_metadata?.first_name ? `${user.user_metadata.first_name} ${user.user_metadata.last_name || ''}`.trim() : null) ||
            'there';

        toast.success(
            isEmailVerificationFlow
                ? `Email verified! Welcome, ${fullName}!`
                : isNewAccount
                    ? `Account created! Welcome, ${fullName}!`
                    : `Welcome back, ${fullName}!`
        );

        const returnTo =
            isNewAccount && storedBackend === 'beeyield' && (!callbackState.returnTo || callbackState.returnTo === '/')
                ? '/beeyield-dashboard'
                : (callbackState.returnTo || '/');
        clearAuthRedirectState();

        // Allow AuthContext onAuthStateChange listener to propagate before routing
        setTimeout(() => {
            navigate(returnTo, { replace: true });
        }, 350);
    }, [navigate]);

    const handleAllowGoogleConsent = async () => {
        if (!pendingConsent) return;
        setConsentBusy(true);
        try {
            await finalizeAuthenticatedSession(pendingConsent, true);
        } catch (err: any) {
            console.error('Failed to finalize Google consent:', err);
            toast.error('Could not complete sign-up', { description: err?.message });
            setConsentBusy(false);
        }
    };

    const handleCancelGoogleConsent = async () => {
        if (!pendingConsent) return;
        setConsentBusy(true);
        try {
            await pendingConsent.activeClient.auth.signOut();
        } catch {
            // Non-blocking
        }
        clearAuthRedirectState();
        setPendingConsent(null);
        toast.info('Google sign-up cancelled. No account data was shared with BeeYield.');
        navigate(getLoginPathForBackend(pendingConsent.storedBackend), { replace: true });
    };

    useEffect(() => {
        if (handledRef.current) return;
        handledRef.current = true;

        const handleAuthCallback = async () => {
            try {
                const url = new URL(window.location.href);
                const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));

                const queryError = url.searchParams.get('error') || hashParams.get('error');
                if (queryError) {
                    const desc =
                        url.searchParams.get('error_description') ||
                        hashParams.get('error_description') ||
                        queryError;
                    const fallbackState = readAuthCallbackState();
                    clearAuthRedirectState();
                    toast.error('Google sign-in failed', { description: desc });
                    navigate(`${getLoginPathForBackend(fallbackState.backend)}?error=auth_failed`, { replace: true });
                    return;
                }

                const googleOidc = consumeGoogleIdTokenFromHash();
                const callbackState = googleOidc
                    ? {
                        backend: googleOidc.backend,
                        returnTo: googleOidc.returnTo,
                        intent: googleOidc.intent,
                        requireMetadata: readAuthCallbackState().requireMetadata,
                    }
                    : readAuthCallbackState();
                const storedBackend = callbackState.backend;

                const { supabaseShop, supabaseBeeYield, supabaseCEBA } = await import('@/lib/supabase');
                const clients = {
                    shop: supabaseShop,
                    beeyield: supabaseBeeYield,
                    ceba: supabaseCEBA,
                };
                const activeClient = clients[storedBackend] || supabaseShop;

                if (!activeClient) {
                    navigate(`${getLoginPathForBackend(storedBackend)}?error=client_init_failed`, { replace: true });
                    return;
                }

                const code = url.searchParams.get('code');
                const tokenHash = url.searchParams.get('token_hash');
                const authType = url.searchParams.get('type') || hashParams.get('type');
                const isEmailVerificationFlow =
                    url.searchParams.get('verify') === '1'
                    || authType === 'signup'
                    || authType === 'email'
                    || Boolean(tokenHash);
                let sessionResult;

                if (googleOidc) {
                    sessionResult = await activeClient.auth.signInWithIdToken({
                        provider: 'google',
                        token: googleOidc.idToken,
                        nonce: googleOidc.nonce,
                    });
                } else if (tokenHash) {
                    sessionResult = await activeClient.auth.verifyOtp({
                        token_hash: tokenHash,
                        type: authType === 'email' ? 'email' : 'signup',
                    });
                } else if (code) {
                    sessionResult = await activeClient.auth.exchangeCodeForSession(code);
                } else {
                    const accessToken = hashParams.get('access_token');
                    const refreshToken = hashParams.get('refresh_token');
                    if (accessToken && refreshToken) {
                        sessionResult = await activeClient.auth.setSession({
                            access_token: accessToken,
                            refresh_token: refreshToken,
                        });
                    } else {
                        sessionResult = await activeClient.auth.getSession();
                    }
                }

                // Strip sensitive tokens/codes from the URL bar once consumed
                if (window.location.hash || code || tokenHash) {
                    window.history.replaceState(null, '', window.location.pathname);
                }

                const { data: { session }, error } = sessionResult;

                if (error) {
                    console.error('Auth callback error:', error);
                    clearAuthRedirectState();
                    toast.error(isEmailVerificationFlow ? 'Email verification failed' : 'Sign-in failed', {
                        description: error.message,
                    });
                    navigate(`${getLoginPathForBackend(storedBackend)}?error=auth_failed`, { replace: true });
                    return;
                }

                if (session) {
                    // Wipe any stale previous-user cache so Google sign-in/sign-up always starts clean for this user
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
                    // Sign out any other Supabase client still holding a DIFFERENT user's stale session
                    const newUid = session.user?.id;
                    for (const [key, otherClient] of Object.entries(clients)) {
                        if (key !== storedBackend && otherClient && otherClient !== activeClient) {
                            try {
                                const { data: otherData } = await otherClient.auth.getSession();
                                if (otherData?.session?.user?.id && otherData.session.user.id !== newUid) {
                                    await otherClient.auth.signOut({ scope: 'local' });
                                }
                            } catch {}
                        }
                    }
                    const { data: { user: fetchedUser } } = await activeClient.auth.getUser();
                    const user = fetchedUser ?? session.user;
                    let isNewAccount = false;

                    if (user) {
                        if (storedBackend === 'beeyield' && callbackState.intent === 'login' && !isSoleAdminEmail(user.email)) {
                            const { data: profileAccessRow, error: profileAccessError } = await (activeClient as any)
                                .from('profiles')
                                .select('beeyield_access, role')
                                .eq('id', user.id)
                                .maybeSingle();

                            // Only block an EXISTING shop-only profile that lacks beeyield_access.
                            // Brand-new Google users (profileAccessRow === null) auto-provision below!
                            const isExistingShopOnlyAccount =
                                !profileAccessError
                                && Boolean(profileAccessRow)
                                && profileAccessRow.beeyield_access !== true
                                && user.user_metadata?.shop_active === true;

                            if (isExistingShopOnlyAccount) {
                                await activeClient.auth.signOut({ scope: 'local' }).catch(() => {});
                                clearAuthRedirectState();
                                toast.error('Shop account detected', {
                                    description: 'This email is registered for the BeeYield Shop. Sign in at the Shop or activate a BeeYield workspace.',
                                });
                                navigate('/beeyield-login?error=shop_account_only', { replace: true });
                                return;
                            }
                        }

                        const profileStatus = await hasProfileForUser(activeClient, storedBackend, user.id);
                        isNewAccount = !profileStatus.exists;

                        const isAdminUser = storedBackend === 'ceba' && (
                            user.user_metadata?.role === 'admin'
                            || user.user_metadata?.role === 'super_admin'
                            || user.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
                        );

                        // For shop and beeyield, Google OAuth ("Sign up" OR "Sign in") always
                        // auto-creates the platform profile if it does not exist yet.
                        // Only the CEBA admin portal restricts access to pre-authorized admins.
                        const shouldCreatePlatformProfile =
                            storedBackend !== 'ceba' || callbackState.intent === 'signup' || isAdminUser;

                        if (!profileStatus.exists && !shouldCreatePlatformProfile) {
                            await activeClient.auth.signOut({ scope: 'local' });
                            clearAuthRedirectState();
                            toast.error('Account not authorized for admin access', {
                                description: 'Please sign in with an authorized admin account.',
                            });
                            navigate(`${getLoginPathForBackend(storedBackend)}?error=wrong_account`, { replace: true });
                            return;
                        }

                        const isGoogleAuth =
                            Boolean(googleOidc)
                            || String(user.app_metadata?.provider || '').toLowerCase() === 'google'
                            || (Array.isArray(user.identities) && user.identities.some((i: any) => i?.provider === 'google'));

                        const needsGoogleDataConsent =
                            isGoogleAuth
                            && !isEmailVerificationFlow
                            && (isNewAccount || callbackState.intent === 'signup')
                            && user.user_metadata?.google_data_consent_accepted !== true;

                        const pendingCtx: PendingGoogleConsent = {
                            activeClient,
                            session,
                            user,
                            storedBackend,
                            callbackState,
                            profileExists: profileStatus.exists,
                            isNewAccount,
                            isEmailVerificationFlow,
                            shouldCreatePlatformProfile,
                        };

                        if (needsGoogleDataConsent) {
                            setPendingConsent(pendingCtx);
                            return;
                        }

                        await finalizeAuthenticatedSession(pendingCtx, false);
                        return;
                    }

                    await finalizeAuthenticatedSession(
                        {
                            activeClient,
                            session,
                            user,
                            storedBackend,
                            callbackState,
                            profileExists: true,
                            isNewAccount: false,
                            isEmailVerificationFlow,
                            shouldCreatePlatformProfile: true,
                        },
                        false,
                    );
                } else {
                    console.warn('No session found after callback');
                    clearAuthRedirectState();
                    navigate(getLoginPathForBackend(storedBackend), { replace: true });
                }
            } catch (err: any) {
                console.error('Auth callback exception:', err);
                const callbackState = readAuthCallbackState();
                clearAuthRedirectState();
                toast.error('Google sign-in failed', {
                    description: err?.message || 'Please try signing in again.',
                });
                navigate(`${getLoginPathForBackend(callbackState.backend)}?error=auth_exception`, { replace: true });
            }
        };

        handleAuthCallback();
    }, [navigate, finalizeAuthenticatedSession]);

    const consentName =
        pendingConsent?.user?.user_metadata?.full_name
        || pendingConsent?.user?.user_metadata?.name
        || '';
    const consentEmail = pendingConsent?.user?.email || '';
    const consentAvatar =
        pendingConsent?.user?.user_metadata?.avatar_url
        || pendingConsent?.user?.user_metadata?.picture
        || null;

    return (
        <BeeYieldPageShell className="min-h-screen flex items-center justify-center bg-background m-0">
            <div className="text-center space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto" />
                <h2 className="text-xl font-semibold">
                    {pendingConsent ? 'Confirm Google data access' : 'Signing you in...'}
                </h2>
                <p className="text-muted-foreground">
                    {pendingConsent
                        ? 'Review the profile details shared with BeeYield to finish creating your account.'
                        : 'Setting up your account...'}
                </p>
            </div>
            <GoogleDataConsentModal
                open={Boolean(pendingConsent)}
                name={consentName}
                email={consentEmail}
                avatarUrl={consentAvatar}
                busy={consentBusy}
                onAllow={() => void handleAllowGoogleConsent()}
                onCancel={() => void handleCancelGoogleConsent()}
            />
        </BeeYieldPageShell>
    );
};

export default AuthCallback;
