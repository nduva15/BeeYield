import React, { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { SUPER_ADMIN_EMAIL } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';

interface AuthGuardProps {
    children: React.ReactNode;
    requireAdmin?: boolean;
    requireSuperAdmin?: boolean;
}

/**
 * AuthGuard - Secures pages against unauthorized or unverified access.
 * Redirects to login if not authenticated/verified, or to dashboard if unauthorized.
 */
const AuthGuard: React.FC<AuthGuardProps> = ({
    children,
    requireAdmin = false,
    requireSuperAdmin = false
}) => {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const isVerified = isEmailVerifiedUser(user);
    const userRole = user?.user_metadata?.role || 'user';
    const isSuperAdminEmail = [SUPER_ADMIN_EMAIL].includes(user?.email?.toLowerCase() || '');
    const isAdmin = userRole === 'admin' || userRole === 'super_admin' || isSuperAdminEmail;
    const isSuperAdmin = userRole === 'super_admin' || isSuperAdminEmail;

    useEffect(() => {
        if (!loading) {
            if (!user || !isVerified) {
                const path = location.pathname;
                let loginPath = '/login';
                if (path.startsWith('/admin') || path.startsWith('/ceba')) {
                    loginPath = '/ceba/login';
                } else if (path.includes('beeyield')) {
                    loginPath = '/beeyield-login';
                }
                const target = user && !isVerified ? `${loginPath}?verify_required=1` : loginPath;
                navigate(target, { state: { from: location.pathname }, replace: true });
            } else if (requireSuperAdmin && !isSuperAdmin) {
                navigate('/admin', { replace: true });
            } else if (requireAdmin && !isAdmin) {
                navigate('/beeyield-dashboard', { replace: true });
            }
        }
    }, [user, isVerified, loading, isAdmin, isSuperAdmin, requireAdmin, requireSuperAdmin, navigate, location]);

    if (loading) {
        return (
            <div className="flex h-screen w-screen items-center justify-center bg-beeyield-cream/50 backdrop-blur-sm">
                <div className="text-center">
                    <Loader2 className="mx-auto h-12 w-12 animate-spin text-beeyield-green" />
                    <p className="mt-4 text-lg font-medium text-beeyield-green/80 font-mono text-xs">Loading...</p>
                </div>
            </div>
        );
    }

    if (!user || !isVerified) return null;
    if (requireAdmin && !isAdmin) return null;
    if (requireSuperAdmin && !isSuperAdmin) return null;

    return <>{children}</>;
};

export default AuthGuard;
