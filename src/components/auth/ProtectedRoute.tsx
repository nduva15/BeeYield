import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PRIVATE_ADMIN_PATH, isSoleAdminEmail } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import NotFound from '@/pages/NotFound';
import { Button } from '@/components/ui/button';
import { Loader2, ShoppingBag, Sprout, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

interface ProtectedRouteProps {
    children: React.ReactNode;
    requireBeeYield?: boolean;
    requireShop?: boolean;
    requireSoleAdmin?: boolean;
}

interface ShopAccountBeeYieldNoticeProps {
    email?: string | null;
    accessToken?: string | null;
    hasBeeYieldSession?: boolean;
    onActivated?: () => Promise<void> | void;
}

export const ShopAccountBeeYieldNotice: React.FC<ShopAccountBeeYieldNoticeProps> = ({
    email,
    accessToken,
    hasBeeYieldSession = false,
    onActivated,
}) => {
    const navigate = useNavigate();
    const [activating, setActivating] = useState(false);

    const handleActivate = async () => {
        if (!accessToken) {
            navigate('/beeyield-login?mode=register');
            return;
        }

        setActivating(true);
        try {
            const res = await fetch('/api/v1/auth/activate-beeyield', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
            });
            const payload = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(
                    payload?.detail ||
                    payload?.error ||
                    payload?.message ||
                    'Could not activate BeeYield workspace.'
                );
            }

            if (hasBeeYieldSession) {
                await onActivated?.();
                toast.success('BeeYield workspace activated! Welcome to BeeYield.');
            } else {
                toast.success('BeeYield workspace activated! Sign in below to open your dashboard.');
                navigate('/beeyield-login');
            }
        } catch (err: any) {
            toast.error('Activation failed', {
                description: err?.message || 'Please try registering on the BeeYield portal.',
            });
        } finally {
            setActivating(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#FDFCF9] flex items-center justify-center p-6">
            <div className="max-w-lg w-full bg-white border border-stone-200 rounded-3xl shadow-xl p-8 sm:p-10 space-y-6 text-center">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                    <ShoppingBag className="w-8 h-8 text-amber-600" />
                </div>

                <div className="space-y-2">
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                        Shop Account Detected
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                        Shop Account Detected — BeeYield Workspace Required
                    </h1>
                    <p className="text-sm text-stone-600 leading-relaxed">
                        {email ? (
                            <>
                                Your account (<strong className="text-stone-900">{email}</strong>) is currently active as a{' '}
                                <strong>BeeYield Shop</strong> customer account. Activate a BeeYield Beekeeper workspace
                                to manage apiaries, hives, IoT telemetry, and CEBA tools.
                            </>
                        ) : (
                            <>
                                You are currently signed in with a <strong>BeeYield Shop</strong> customer account.
                                Activate a BeeYield Beekeeper workspace to access apiary and hive management tools.
                            </>
                        )}
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => navigate('/shop-dashboard')}
                        className="flex-1 h-12 rounded-xl font-bold text-sm border-stone-200 hover:bg-stone-50 gap-2"
                    >
                        <ShoppingBag className="w-4 h-4 text-amber-600" />
                        Go to My Shop Account
                    </Button>
                    <Button
                        type="button"
                        onClick={handleActivate}
                        disabled={activating}
                        className="flex-1 h-12 rounded-xl font-bold text-sm bg-beeyield-green hover:bg-beeyield-green/90 text-white gap-2"
                    >
                        {activating ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Sprout className="w-4 h-4" />
                        )}
                        Activate Beekeeper Account
                        {!activating && <ArrowRight className="w-4 h-4" />}
                    </Button>
                </div>
            </div>
        </div>
    );
};

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
    children,
    requireBeeYield = false,
    requireShop = false,
    requireSoleAdmin = false,
}) => {
    const {
        user,
        loading,
        shopUser,
        beeyieldUser,
        cebaUser,
        shopSession,
        beeyieldSession,
        beeyieldAccess,
        beeyieldAccessLoading,
        refreshBeeYieldAccess,
    } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-white">
                <img src="/logo.png" alt="Loading..." className="h-16 w-auto animate-pulse" />
            </div>
        );
    }

    const path = location.pathname.toLowerCase();
    const isAdminRoute =
        requireSoleAdmin ||
        (Boolean(PRIVATE_ADMIN_PATH) && path.startsWith(PRIVATE_ADMIN_PATH.toLowerCase())) ||
        path === '/admin' ||
        path.startsWith('/admin/') ||
        path === '/ceba' ||
        path.startsWith('/ceba/');

    // Layer 1 Admin Lockdown: render standard 404 Not Found (no redirect, no Access Denied leak)
    // unless the authenticated, email-verified user matches the sole admin email.
    if (isAdminRoute) {
        const candidates = [cebaUser, beeyieldUser, user].filter(Boolean);
        const isAuthorizedAdmin = candidates.some(
            (candidate) => isEmailVerifiedUser(candidate) && isSoleAdminEmail(candidate?.email)
        );
        if (!isAuthorizedAdmin) {
            return <NotFound />;
        }
        return <>{children}</>;
    }

    const isBeeYieldRoute =
        requireBeeYield ||
        path.includes('beeyield') ||
        path.startsWith('/assistant') ||
        path.startsWith('/bee-calculator') ||
        path.startsWith('/calculator-suite');

    if (isBeeYieldRoute) {
        if (beeyieldAccessLoading) {
            return (
                <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-white">
                    <img src="/logo.png" alt="Loading..." className="h-16 w-auto animate-pulse" />
                </div>
            );
        }

        if (beeyieldUser) {
            if (!isEmailVerifiedUser(beeyieldUser)) {
                return <Navigate to="/beeyield-login?verify_required=1" state={{ from: location }} replace />;
            }

            const hasAccess = isSoleAdminEmail(beeyieldUser.email) || beeyieldAccess === true;
            if (!hasAccess) {
                return (
                    <ShopAccountBeeYieldNotice
                        email={beeyieldUser.email}
                        accessToken={beeyieldSession?.access_token || shopSession?.access_token}
                        hasBeeYieldSession={true}
                        onActivated={async () => {
                            await refreshBeeYieldAccess();
                        }}
                    />
                );
            }

            return <>{children}</>;
        }

        if (shopUser && isEmailVerifiedUser(shopUser)) {
            return (
                <ShopAccountBeeYieldNotice
                    email={shopUser.email}
                    accessToken={shopSession?.access_token}
                    hasBeeYieldSession={false}
                />
            );
        }

        return <Navigate to="/beeyield-login" state={{ from: location }} replace />;
    }

    const isShopRoute =
        requireShop ||
        path.startsWith('/shop-dashboard') ||
        path.startsWith('/my-account') ||
        path.startsWith('/buyer-dashboard');

    if (isShopRoute) {
        if (!shopUser) {
            return <Navigate to="/login" state={{ from: location }} replace />;
        }
        if (!isEmailVerifiedUser(shopUser)) {
            return <Navigate to="/login?verify_required=1" state={{ from: location }} replace />;
        }
        return <>{children}</>;
    }

    const effectiveUser = user || beeyieldUser || shopUser;
    if (!effectiveUser) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }
    if (!isEmailVerifiedUser(effectiveUser)) {
        return <Navigate to="/login?verify_required=1" state={{ from: location }} replace />;
    }

    return <>{children}</>;
};

export default ProtectedRoute;
