import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { isSoleAdminEmail } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import NotFound from '@/pages/NotFound';

interface ProtectedRouteProps {
    children: React.ReactNode;
    requireBeeYield?: boolean;
    requireShop?: boolean;
    requireSoleAdmin?: boolean;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
    children,
    requireBeeYield = false,
    requireShop = false,
    requireSoleAdmin = false,
}) => {
    const { user, loading, beeyieldUser, cebaUser } = useAuth();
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
        path === '/admin' ||
        path.startsWith('/admin/') ||
        path === '/ceba' ||
        path.startsWith('/ceba/');

    // Layer 1 Admin Lockdown: render standard 404 Not Found (no redirect, no Access Denied leak)
    // unless the authenticated, email-verified user matches the sole admin email.
    if (isAdminRoute) {
        const adminCandidate = cebaUser || beeyieldUser || user;
        const isAuthorizedAdmin =
            Boolean(adminCandidate) &&
            isEmailVerifiedUser(adminCandidate) &&
            isSoleAdminEmail(adminCandidate?.email);
        if (!isAuthorizedAdmin) {
            return <NotFound />;
        }
        return <>{children}</>;
    }

    // Determine the relevant user for non-admin protected paths (strict BeeYield vs Shop separation)
    let effectiveUser = user;
    let loginPath = '/login';

    if (requireBeeYield || path.includes('beeyield') || path.startsWith('/assistant')) {
        effectiveUser = beeyieldUser || user;
        loginPath = '/beeyield-login';
    } else if (requireShop || path.startsWith('/shop-dashboard') || path.startsWith('/my-account') || path.startsWith('/buyer-dashboard')) {
        effectiveUser = user;
        loginPath = '/login';
    }

    if (!effectiveUser) {
        return <Navigate to={loginPath} state={{ from: location }} replace />;
    }

    // Enforce verified email before entering any protected area
    if (!isEmailVerifiedUser(effectiveUser)) {
        return <Navigate to={`${loginPath}?verify_required=1`} state={{ from: location }} replace />;
    }

    // Special check for BeeYield dashboard if required
    if (requireBeeYield) {
        const isBeeYieldActive =
            Boolean(effectiveUser) ||
            !!user?.user_metadata?.beeyield_active ||
            isSoleAdminEmail(user?.email) ||
            !!beeyieldUser;
        if (!isBeeYieldActive) {
            return <Navigate to="/beeyield-login" replace />;
        }
    }

    return <>{children}</>;
};

export default ProtectedRoute;
