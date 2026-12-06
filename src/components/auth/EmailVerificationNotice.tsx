import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { MailCheck, AlertTriangle, RefreshCw, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { resendVerificationEmail } from '@/lib/emailVerification';
import type { AuthBackend } from '@/lib/authRedirect';

interface VerificationSentPanelProps {
    email: string;
    backend: AuthBackend;
    accent?: 'green' | 'honey';
    onBackToLogin?: () => void;
    returnTo?: string;
}

export const VerificationSentPanel: React.FC<VerificationSentPanelProps> = ({
    email,
    backend,
    accent = 'green',
    onBackToLogin,
    returnTo,
}) => {
    const [resending, setResending] = useState(false);
    const [cooldown, setCooldown] = useState(0);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setInterval(() => {
            setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    const handleResend = async () => {
        if (resending || cooldown > 0) return;
        setResending(true);
        try {
            const res = await resendVerificationEmail(backend, email, returnTo);
            if (res.alreadyVerified) {
                toast.success('Email already verified!', {
                    description: 'You can sign in to your account now.',
                });
                onBackToLogin?.();
            } else if (res.success) {
                toast.success('Verification email resent!', {
                    description: 'Check your inbox and spam folder for the fresh link.',
                });
                setCooldown(60);
            } else {
                toast.error('Could not resend email', { description: res.error });
            }
        } finally {
            setResending(false);
        }
    };

    const isGreen = accent === 'green';

    return (
        <div className="space-y-6 text-center py-2">
            <div
                className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center border ${
                    isGreen
                        ? 'bg-emerald-50 border-emerald-200 text-beeyield-green'
                        : 'bg-amber-50 border-amber-200 text-amber-600'
                }`}
            >
                <MailCheck className="w-8 h-8" />
            </div>

            <div className="space-y-2">
                <h3 className="text-xl font-black text-gray-900 tracking-tight">
                    Verify your email address
                </h3>
                <p className="text-sm text-gray-600 leading-relaxed">
                    We sent a verification link to{' '}
                    <span className="font-bold text-gray-900 break-all">{email}</span>.
                    <br />
                    Please verify your account before signing in.
                </p>
            </div>

            <div className="rounded-2xl bg-gray-50 border border-gray-200/80 p-4 text-left space-y-2 text-xs text-gray-600">
                <p className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Open the email from <strong>BeeYield</strong> and click the <strong>Verify My Email</strong> link.</span>
                </p>
                <p className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Didn&apos;t see it? Check your <strong>Spam</strong> or <strong>Promotions</strong> folder.</span>
                </p>
            </div>

            <div className="space-y-3 pt-1">
                <Button
                    type="button"
                    variant="outline"
                    onClick={handleResend}
                    disabled={resending || cooldown > 0}
                    className="w-full h-11 rounded-xl font-bold border-gray-200 hover:bg-gray-50 flex items-center justify-center gap-2"
                >
                    <RefreshCw className={`w-4 h-4 ${resending ? 'animate-spin' : ''}`} />
                    {resending
                        ? 'Sending verification email...'
                        : cooldown > 0
                            ? `Resend available in ${cooldown}s`
                            : 'Resend Verification Email'}
                </Button>

                {onBackToLogin && (
                    <Button
                        type="button"
                        onClick={onBackToLogin}
                        className={`w-full h-11 rounded-xl font-bold flex items-center justify-center gap-2 ${
                            isGreen
                                ? 'bg-beeyield-green hover:bg-beeyield-green/90 text-white'
                                : 'bg-[#F4D03F] hover:bg-[#F4D03F]/90 text-[#1A1A1A]'
                        }`}
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back to Sign In
                    </Button>
                )}
            </div>
        </div>
    );
};

interface UnverifiedEmailBannerProps {
    email: string;
    backend: AuthBackend;
    returnTo?: string;
}

export const UnverifiedEmailBanner: React.FC<UnverifiedEmailBannerProps> = ({
    email,
    backend,
    returnTo,
}) => {
    const [resending, setResending] = useState(false);
    const [cooldown, setCooldown] = useState(0);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setInterval(() => {
            setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    const handleResend = async () => {
        if (!email.trim() || resending || cooldown > 0) return;
        setResending(true);
        try {
            const res = await resendVerificationEmail(backend, email, returnTo);
            if (res.alreadyVerified) {
                toast.success('Your email is verified! Please sign in now.');
            } else if (res.success) {
                toast.success('Verification email sent!', {
                    description: 'Check your inbox and spam folder, then sign in once verified.',
                });
                setCooldown(60);
            } else {
                toast.error('Could not resend verification email', { description: res.error });
            }
        } finally {
            setResending(false);
        }
    };

    return (
        <div className="rounded-2xl border border-amber-300/80 bg-amber-50 p-4 text-left space-y-2.5">
            <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-1">
                    <p className="font-bold">Email verification required</p>
                    <p className="text-amber-900/90 leading-relaxed">
                        You must verify <span className="font-semibold break-all">{email || 'your email'}</span> before signing in.
                        Check your inbox and spam folder for your verification link.
                    </p>
                </div>
            </div>
            <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleResend}
                disabled={resending || cooldown > 0 || !email.trim()}
                className="w-full h-9 text-xs font-bold rounded-xl border-amber-400 bg-white text-amber-900 hover:bg-amber-100 flex items-center justify-center gap-1.5"
            >
                <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                {resending
                    ? 'Sending link...'
                    : cooldown > 0
                        ? `Resend again in ${cooldown}s`
                        : 'Resend Verification Email'}
            </Button>
        </div>
    );
};
