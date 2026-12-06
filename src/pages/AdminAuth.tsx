import React, { useState, useEffect } from 'react';
import SEO from "@/components/SEO";
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
    Shield,
    Lock as LockIcon,
    Database,
    ArrowLeft,
    LogOut,
    AlertCircle,
} from "lucide-react";

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SUPER_ADMIN_EMAIL } from '@/config/constants';
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";

import CebaLoginForm from '@/components/auth/ceba/CebaLoginForm';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import CebaRegisterForm from '@/components/auth/ceba/CebaRegisterForm';
import CebaForgotPasswordForm from '@/components/auth/ceba/CebaForgotPasswordForm';

type AuthMode = 'login' | 'register' | 'forgot-password';

const AdminAuth = () => {
    const { user, cebaUser, loading, signOut } = useAuth();
    const activeUser = cebaUser || user;
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [authMode, setAuthMode] = useState<AuthMode>('login');
    const [switchingAccount, setSwitchingAccount] = useState(false);

    const redirectPath = searchParams.get('redirect') || '/admin';

    const userRole = activeUser?.user_metadata?.role || 'user';
    const isSuperAdminEmail = [SUPER_ADMIN_EMAIL.toLowerCase()].includes(activeUser?.email?.toLowerCase() || '');
    const isAdmin = Boolean(activeUser) && isEmailVerifiedUser(activeUser) && (userRole === 'admin' || userRole === 'super_admin' || isSuperAdminEmail);
    const justVerified = searchParams.get('verified') === '1';
    const verifyRequired = searchParams.get('verify_required') === '1';

    useEffect(() => {
        if (!loading && isAdmin) {
            navigate(redirectPath, { replace: true });
        }
    }, [isAdmin, loading, navigate, redirectPath]);

    const handleSwitchAccount = async () => {
        setSwitchingAccount(true);
        try {
            await signOut('all');
            await supabase?.auth?.signOut().catch(() => {});
            try {
                localStorage.removeItem('beeyield_local_user');
                localStorage.removeItem('beeyield_user');
                localStorage.removeItem('beeyield_auth_user');
            } catch {
                // ignore storage errors
            }
            toast.success('Signed out. You can now sign in with an admin account.');
        } catch (err: any) {
            toast.error('Failed to sign out', { description: err?.message });
        } finally {
            setSwitchingAccount(false);
        }
    };

    if (loading) {
        return (
            <BeeYieldPageShell className="bg-[#FCFAF5] min-h-screen flex items-center justify-center m-0">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-12 rounded-full border-4 border-[#1B9157]/15 border-t-[#1B9157] animate-spin" />
                    <span className="text-[#1B9157] font-bold text-sm">Authorizing Admin Portal...</span>
                </div>
            </BeeYieldPageShell>
        );
    }

    return (
        <BeeYieldPageShell className="bg-[#FCFAF5] text-stone-900 selection:bg-[#1B9157]/20 font-sans relative overflow-hidden min-h-screen p-0">
            <SEO title="BeeYield Admin Sign In" description="Sign in to the BeeYield Admin & CEBA console." url="/admin/login" />

            {/* Subtle BeeYield Ambient Accents */}
            <div className="pointer-events-none absolute top-0 right-0 w-[640px] h-[640px] bg-amber-500/8 rounded-full blur-[120px] -mr-72 -mt-72" />
            <div className="pointer-events-none absolute bottom-0 left-0 w-[640px] h-[640px] bg-[#1B9157]/8 rounded-full blur-[120px] -ml-72 -mb-72" />

            <div className="container mx-auto px-4 sm:px-6 min-h-screen flex flex-col relative z-10">
                <header className="py-6 sm:py-8 flex items-center justify-between">
                    <Link to="/" className="flex items-center gap-3 group">
                        <div className="w-11 h-11 bg-white rounded-2xl shadow-sm flex items-center justify-center border border-stone-200/80 group-hover:border-[#1B9157]/40 transition-all">
                            <Shield className="h-5 w-5 text-[#1B9157]" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-xl font-black tracking-tight text-stone-900 leading-none">
                                Bee<span className="text-[#1B9157]">Yield</span>
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 mt-1">
                                Admin Console
                            </span>
                        </div>
                    </Link>

                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-stone-500 hover:text-[#1B9157] transition-colors group"
                    >
                        <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
                        <span>Return Home</span>
                    </Link>
                </header>

                <main className="flex-1 flex flex-col items-center justify-center py-8 sm:py-12">
                    <motion.div
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, ease: "easeOut" }}
                        className="max-w-md w-full"
                    >
                        <div className="text-center mb-8 space-y-2">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1B9157]/10 border border-[#1B9157]/25 text-[#1B9157] text-[11px] font-bold">
                                <Shield className="w-3.5 h-3.5" />
                                Authorized Personnel
                            </div>
                            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-stone-900 leading-tight">
                                {authMode === 'login' ? 'Admin Sign In' : authMode === 'register' ? 'Request Admin Access' : 'Reset Password'}
                            </h1>
                            <p className="text-stone-500 font-medium text-sm max-w-sm mx-auto leading-relaxed">
                                {authMode === 'login'
                                    ? 'Sign in to manage farmers, apiaries, harvests, batches, and shop orders.'
                                    : authMode === 'register'
                                        ? 'Request an administrator account. Our team will review your request.'
                                        : 'Enter your admin email address and we will send a reset link.'}
                            </p>
                        </div>

                        {/* Non-admin active session banner */}
                        {activeUser && !isAdmin && (
                            <div className="mb-5 p-4 rounded-2xl border border-amber-500/30 bg-amber-50/90 flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5 min-w-0">
                                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                    <div className="text-xs text-amber-950 min-w-0">
                                        <p className="font-bold">Signed in as non-admin</p>
                                        <p className="text-amber-800 truncate mt-0.5">{activeUser.email}</p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={switchingAccount}
                                    onClick={handleSwitchAccount}
                                    className="h-8 px-3 text-xs font-bold border-amber-400 bg-white text-amber-900 hover:bg-amber-100 shrink-0 gap-1.5"
                                >
                                    <LogOut className="w-3.5 h-3.5" />
                                    {switchingAccount ? 'Signing out...' : 'Sign Out'}
                                </Button>
                            </div>
                        )}

                        {justVerified && (
                            <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
                                Your email is verified! You can sign in below.
                            </div>
                        )}
                        {verifyRequired && !justVerified && (
                            <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                                Please verify your email address before signing in.
                            </div>
                        )}

                        <Card className="border border-stone-200/90 shadow-xl bg-white rounded-3xl overflow-hidden">
                            <CardContent className="p-6 sm:p-8">
                                {authMode === 'login' && (
                                    <CebaLoginForm
                                        onSuccess={() => navigate(redirectPath, { replace: true })}
                                        onSwitchToRegister={() => setAuthMode('register')}
                                        onForgotPassword={() => setAuthMode('forgot-password')}
                                    />
                                )}

                                {authMode === 'register' && (
                                    <CebaRegisterForm
                                        onSuccess={() => {
                                            toast.success("Request received", { description: "We will review your application soon." });
                                            setAuthMode('login');
                                        }}
                                        onSwitchToLogin={() => setAuthMode('login')}
                                    />
                                )}

                                {authMode === 'forgot-password' && (
                                    <CebaForgotPasswordForm
                                        onBackToLogin={() => setAuthMode('login')}
                                    />
                                )}
                            </CardContent>
                        </Card>

                        <div className="mt-8 text-center">
                            <div className="inline-flex items-center gap-2.5 px-4 py-2 bg-white border border-stone-200/80 rounded-full shadow-xs">
                                <span className="w-2 h-2 rounded-full bg-[#1B9157]" />
                                <span className="text-[11px] font-semibold text-stone-600 inline-flex items-center gap-1.5">
                                    <LockIcon className="w-3 h-3 text-[#1B9157]" />
                                    Encrypted admin session
                                </span>
                                <Database className="w-3 h-3 text-stone-400" />
                            </div>
                        </div>
                    </motion.div>
                </main>

                <footer className="py-6 border-t border-stone-200/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-400">
                    <p>© {new Date().getFullYear()} BeeYield. All rights reserved.</p>
                    <div className="flex gap-6 font-semibold">
                        <Link to="/contact" className="hover:text-[#1B9157] transition-colors">Support</Link>
                        <Link to="/privacy" className="hover:text-[#1B9157] transition-colors">Privacy</Link>
                        <Link to="/terms" className="hover:text-[#1B9157] transition-colors">Terms</Link>
                    </div>
                </footer>
            </div>
        </BeeYieldPageShell>
    );
};

export default AdminAuth;
