import React, { useState, useEffect } from 'react';
import SEO from "@/components/SEO";
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { isSoleAdminEmail } from '@/config/constants';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { BeeYieldPageShell as BeeYieldShell } from "@/components/beeyield/BeeYieldUI";
import {
    Shield,
    Lock as LockIcon,
    Cpu,
    Hexagon,
    ChevronRight,
    ArrowLeft,
    Terminal,
    Database,
    Activity,
    Bot,
    Sprout,
    LineChart,
    Layers
} from "lucide-react";
import BeeYieldLoginForm from '@/components/auth/beeyield/BeeYieldLoginForm';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import BeeYieldRegisterForm from '@/components/auth/beeyield/BeeYieldRegisterForm';
import BeeYieldForgotPasswordForm from '@/components/auth/beeyield/BeeYieldForgotPasswordForm';
type AuthMode = 'login' | 'register' | 'forgot-password';

const sanitizeReturnTo = (candidate: string | null | undefined): string | null => {
    if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//')) return null;
    if (candidate === '/beeyield-login' || candidate.startsWith('/beeyield-login?')) return null;
    return candidate;
};

const ProfessionalAuth: React.FC = () => {
    const navigate = useNavigate();
    const { loading: authLoading, beeyieldUser, beeyieldAccess, beeyieldAccessLoading } = useAuth();
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const modeParam = searchParams.get('mode');
    const resolvedMode: AuthMode =
        modeParam === 'register' || modeParam === 'signup'
            ? 'register'
            : modeParam === 'forgot-password'
                ? 'forgot-password'
                : 'login';
    const [authMode, setAuthMode] = useState<AuthMode>(resolvedMode);

    const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
    const fromCandidate = fromState?.pathname ? `${fromState.pathname}${fromState.search || ''}` : null;
    const safeReturnTo =
        sanitizeReturnTo(searchParams.get('returnTo')) ||
        sanitizeReturnTo(fromCandidate) ||
        '/beeyield-dashboard';
    const isWhatsAppReturn = safeReturnTo.toLowerCase().includes('whatsapp');

    const justVerified = searchParams.get('verified') === '1';
    const verifyRequired = searchParams.get('verify_required') === '1';

    useEffect(() => {
        if (modeParam === 'register' || modeParam === 'signup') {
            setAuthMode('register');
        } else if (modeParam === 'forgot-password' || modeParam === 'login') {
            setAuthMode(modeParam);
        }
    }, [modeParam]);

    useEffect(() => {
        if (
            beeyieldUser &&
            isEmailVerifiedUser(beeyieldUser) &&
            !authLoading &&
            !beeyieldAccessLoading &&
            (isSoleAdminEmail(beeyieldUser.email) || beeyieldAccess === true)
        ) {
            navigate(safeReturnTo, { replace: true });
        }
    }, [beeyieldUser, beeyieldAccess, beeyieldAccessLoading, authLoading, navigate, safeReturnTo]);

    if (authLoading) {
        return (
            <div className="min-h-screen bg-white flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="relative">
                        <div className="w-12 h-12 rounded-full border-4 border-beeyield-green/10 border-t-beeyield-green animate-spin" />
                    </div>
                    <span className="text-beeyield-green font-bold text-sm">Connecting...</span>
                </div>
            </div>
        );
    }

    return (
        <BeeYieldShell className="bg-[#FDFCF9] text-gray-900 selection:bg-honey/20 font-sans relative overflow-hidden p-0 md:p-0 -m-4 md:-m-6">
            <SEO title="BeeYield Dashboard Sign In" description="Sign in to your BeeYield Dashboard to monitor apiaries, hive telemetry, sound analysis, harvests, and Ceba AI." url="/beeyield-login" />
            {/* Ambient Background */}
            <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-honey/5 rounded-full blur-[120px] -mr-96 -mt-96 opacity-60" />
            <div className="absolute bottom-0 left-0 w-[800px] h-[800px] bg-beeyield-green/5 rounded-full blur-[120px] -ml-96 -mb-96 opacity-60" />

            <div className="container mx-auto px-6 min-h-screen flex flex-col relative z-10">
                <header className="py-10 flex items-center justify-between">
                    <Link to="/" className="flex items-center gap-4 group">
                        <div className="w-12 h-12 bg-white rounded-2xl shadow-sm flex items-center justify-center border border-gray-100 group-hover:border-beeyield-green/30 group-hover:shadow-beeyield-green/10 transition-all duration-500">
                            <Sprout className="h-6 w-6 text-beeyield-green" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-2xl font-bold tracking-tight text-gray-900 leading-none">
                                Bee<span className="text-honey">Yield</span>
                            </span>
                            <span className="text-xs font-bold text-gray-400 mt-1.5 ml-0.5">BeeYield dashboard</span>
                        </div>
                    </Link>

                    <Link
                        to="/"
                        className="flex items-center gap-2.5 text-sm font-bold text-gray-400 hover:text-gray-900 transition-all group"
                    >
                        <ArrowLeft className="h-4 w-4 group-hover:-translate-x-1 transition-transform" />
                        <span>Back Home</span>
                    </Link>
                </header>

                <main className="flex-1 flex flex-col items-center justify-center py-16">
                    <motion.div 
                        initial={{ opacity: 0, y: 30 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.8, ease: "easeOut" }}
                        className="max-w-md w-full"
                    >
                        <div className="text-center mb-12 space-y-4">
                            {isWhatsAppReturn && (
                                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-800">
                                    <span className="h-2 w-2 rounded-full bg-[#25D366]" />
                                    <span>CEBA AI WhatsApp uses your BeeYield Dashboard account</span>
                                </div>
                            )}
                            <h2 className="text-4xl font-bold tracking-tight text-gray-900 leading-tight">
                                {authMode === 'login' ? 'Sign in' : authMode === 'register' ? 'Create an account' : 'Reset password'}
                            </h2>
                            <p className="text-gray-500 font-medium text-lg max-w-[85%] mx-auto leading-relaxed">
                                {authMode === 'login' 
                                    ? 'Sign in to manage your apiaries and view reports.' 
                                    : authMode === 'register' 
                                    ? 'Create an account to access the BeeYield dashboard.' 
                                    : 'Enter your email and we’ll send a reset link.'}
                            </p>
                        </div>

                        <Card className="border-none shadow-[0_32px_64px_-16px_rgba(0,0,0,0.08)] bg-white/80 backdrop-blur-3xl rounded-2xl overflow-hidden">
                            <CardContent className="p-10">
                                <div className="space-y-8">
                                    {justVerified && (
                                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
                                            Your email is verified! Sign in below to access your BeeYield dashboard.
                                        </div>
                                    )}
                                    {verifyRequired && !justVerified && (
                                        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                                            Please verify your email address before signing in.
                                        </div>
                                    )}
                                    {authMode === 'login' && (
                                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
                                            <BeeYieldLoginForm
                                                returnTo={safeReturnTo}
                                                onSuccess={() => navigate(safeReturnTo, { replace: true })}
                                                onSwitchToRegister={() => setAuthMode('register')}
                                                onForgotPassword={() => setAuthMode('forgot-password')}
                                            />
                                        </motion.div>
                                    )}

                                    {authMode === 'register' && (
                                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
                                            <BeeYieldRegisterForm
                                                returnTo={safeReturnTo}
                                                onSuccess={() => {
                                                    toast.success("Account created successfully");
                                                    setAuthMode('login');
                                                }}
                                                onSwitchToLogin={() => setAuthMode('login')}
                                            />
                                        </motion.div>
                                    )}

                                    {authMode === 'forgot-password' && (
                                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
                                            <BeeYieldForgotPasswordForm
                                                onBackToLogin={() => setAuthMode('login')}
                                            />
                                        </motion.div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        <div className="mt-12 text-center space-y-8">
                            <div className="flex items-center justify-center gap-10 opacity-20 grayscale hover:grayscale-0 transition-all duration-700">
                                <LineChart className="h-6 w-6" />
                                <Activity className="h-6 w-6" />
                                <Layers className="h-6 w-6" />
                            </div>
                            
                            <div className="inline-flex items-center gap-3 px-5 py-2.5 bg-gray-50 border border-gray-100 rounded-2xl">
                                <div className="w-2 h-2 rounded-full bg-honey" />
                                <span className="text-xs font-bold text-gray-400">
                                    Secure sign-in
                                </span>
                            </div>
                        </div>
                    </motion.div>
                </main>

                <footer className="py-12 border-t border-gray-100 flex flex-col md:flex-row items-center justify-between gap-6">
                    <div className="flex flex-col gap-1 items-center md:items-start text-xs font-bold text-gray-400">
                        <p>© 2026 BeeYield. All rights reserved.</p>
                        <p className="opacity-60">For beekeepers and growers</p>
                    </div>
                    <div className="flex gap-8 text-xs font-bold">
                        <Link to="/privacy" className="text-gray-400 hover:text-beeyield-green transition-colors">Privacy</Link>
                        <Link to="/terms" className="text-gray-400 hover:text-beeyield-green transition-colors">Terms</Link>
                        <Link to="/contact" className="text-gray-400 hover:text-beeyield-green transition-colors">Support</Link>
                    </div>
                </footer>
            </div>
        </BeeYieldShell>
    );
};

export default ProfessionalAuth;
