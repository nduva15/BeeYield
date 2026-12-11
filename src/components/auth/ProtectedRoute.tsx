import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { SUPER_ADMIN_EMAIL } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';

interface ProtectedRouteProps {
    children: React.ReactNode;
    requireBeeYield?: boolean;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requireBeeYield = false }) => {
    const { user, loading, beeyieldUser, cebaUser } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-white">
                <img src="/logo.png" alt="Loading..." className="h-16 w-auto animate-pulse" />
            </div>
        );
    }

    // Determine the relevant user for the current path
    let effectiveUser = user;
    let loginPath = '/login';
    const path = location.pathname.toLowerCase();

    if (requireBeeYield || path.includes('beeyield') || path.startsWith('/assistant')) {
        effectiveUser = beeyieldUser || user;
        loginPath = '/beeyield-login';
    } else if (path.includes('ceba') || path.startsWith('/admin')) {
        effectiveUser = cebaUser;
        loginPath = '/ceba/login';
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
            ['timothynduva349@gmail.com', SUPER_ADMIN_EMAIL.toLowerCase()].includes(user?.email?.toLowerCase() || '') ||
            !!beeyieldUser;
        if (!isBeeYieldActive) {
            return <Navigate to="/beeyield-login" replace />;
        }
    }

    return <>{children}</>;
};

export default ProtectedRoute;
