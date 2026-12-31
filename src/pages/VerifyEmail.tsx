import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Loader2, Mail, RefreshCw, ArrowRight, Sprout } from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getLoginPathForBackend, type AuthBackend } from '@/lib/authRedirect';
import { getSupabaseClientForBackend, resendVerificationEmail } from '@/lib/emailVerification';

type VerifyStatus = 'verifying' | 'verified' | 'error';

const VALID_BACKENDS: AuthBackend[] = ['shop', 'beeyield', 'ceba'];

const VerifyEmail: React.FC = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const ranRef = useRef(false);

    const rawBackend = (searchParams.get('backend') || 'beeyield').toLowerCase();
    const initialBackend: AuthBackend = VALID_BACKENDS.includes(rawBackend as AuthBackend)
        ? (rawBackend as AuthBackend)
        : 'beeyield';

    const [status, setStatus] = useState<VerifyStatus>('verifying');
    const [message, setMessage] = useState('Verifying your email address...');
    const [verifiedEmail, setVerifiedEmail] = useState<string>('');
    const [backend, setBackend] = useState<AuthBackend>(initialBackend);
    const [resendEmail, setResendEmail] = useState<string>(searchParams.get('email') || '');
    const [resending, setResending] = useState(false);

    useEffect(() => {
        if (ranRef.current) return;
        ranRef.current = true;

        const runVerification = async () => {
            const token = searchParams.get('token');
            const tokenHash = searchParams.get('token_hash');
            const otpType = (searchParams.get('type') || 'signup') as 'signup' | 'email';
            const code = searchParams.get('code');

            try {
                // Path 1: HMAC-signed backend verification token
                if (token) {
                    const res = await fetch('/api/auth/verify-email', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ token }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data?.verified) {
                        const resolvedBackend: AuthBackend = VALID_BACKENDS.includes(data.backend)
                            ? data.backend
                            : initialBackend;
                        setBackend(resolvedBackend);
                        setVerifiedEmail(data.email || '');
                        setStatus('verified');
                        setMessage('Your email address has been verified. You can now sign in to your account.');
                        toast.success('Email verified successfully!');
                        return;
                    }
                    setStatus('error');
                    setMessage(data?.detail || 'This verification link is invalid or has expired.');
                    return;
                }

                // Path 2: Supabase native token_hash verification
                if (tokenHash) {
                    const client = getSupabaseClientForBackend(initialBackend);
                    if (!client) {
                        setStatus('error');
                        setMessage('Authentication service is unavailable.');
                        return;
                    }
                    const { data, error } = await client.auth.verifyOtp({
                        token_hash: tokenHash,
                        type: otpType === 'email' ? 'email' : 'signup',
                    });
                    if (error) {
                        setStatus('error');
                        setMessage(error.message || 'This verification link is invalid or has expired.');
                        return;
                    }
                    setVerifiedEmail(data.user?.email || '');
                    setStatus('verified');
                    toast.success('Email verified! Opening your dashboard...');
                    if (data.session) {
                        const targetDash = initialBackend === 'beeyield' ? '/beeyield-dashboard' : '/shop-dashboard';
                        navigate(targetDash, { replace: true });
                        return;
                    }
                    setMessage('Your email address has been verified. You can now sign in to your account.');
                    return;
                }

                // Path 3: Supabase PKCE code verification
                if (code) {
                    const client = getSupabaseClientForBackend(initialBackend);
                    if (!client) {
                        setStatus('error');
                        setMessage('Authentication service is unavailable.');
                        return;
                    }
                    const { data, error } = await client.auth.exchangeCodeForSession(code);
                    if (error) {
                        setStatus('error');
                        setMessage(error.message || 'This verification link is invalid or has expired.');
                        return;
                    }
                    setVerifiedEmail(data.user?.email || '');
                    setStatus('verified');
                    toast.success('Email verified! Opening your dashboard...');
                    if (data.session) {
                        const targetDash = initialBackend === 'beeyield' ? '/beeyield-dashboard' : '/shop-dashboard';
                        navigate(targetDash, { replace: true });
                        return;
                    }
                    setMessage('Your email address has been verified. You can now sign in to your account.');
                    return;
                }

                setStatus('error');
                setMessage('Missing verification token. Please use the verification link sent to your email.');
            } catch (err: any) {
                setStatus('error');
                setMessage(err?.message || 'Unable to verify your email right now.');
            }
        };

        void runVerification();
    }, [initialBackend, searchParams]);

    const handleResend = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!resendEmail.trim()) {
            toast.error('Please enter your email address');
            return;
        }
        setResending(true);
        try {
            const res = await resendVerificationEmail(backend, resendEmail);
            if (res.alreadyVerified) {
                toast.success('Your email is already verified! You can sign in now.');
                navigate(`${getLoginPathForBackend(backend)}?verified=1`, { replace: true });
            } else if (res.success) {
                toast.success('Fresh verification link sent!', {
                    description: 'Please check your inbox and spam folder.',
                });
            } else {
                toast.error('Failed to resend email', { description: res.error });
            }
        } finally {
            setResending(false);
        }
    };

    const loginPath = `${getLoginPathForBackend(backend)}?verified=1${verifiedEmail ? `&email=${encodeURIComponent(verifiedEmail)}` : ''}`;

    return (
        <BeeYieldPageShell className="bg-[#FDFCF9] min-h-screen flex flex-col justify-between p-6">
            <SEO
                title="Verify Your Email | BeeYield"
                description="Confirm your email address to activate your BeeYield account."
                url="/auth/verify-email"
            />

            <header className="max-w-md w-full mx-auto pt-4 flex items-center justify-center">
                <Link to="/" className="flex items-center gap-3">
                    <div className="w-11 h-11 bg-white rounded-2xl shadow-sm flex items-center justify-center border border-gray-100">
                        <Sprout className="h-5 w-5 text-beeyield-green" />
                    </div>
                    <span className="text-2xl font-bold tracking-tight text-gray-900">
                        Bee<span className="text-honey">Yield</span>
                    </span>
                </Link>
            </header>

            <main className="flex-1 flex items-center justify-center py-12">
                <Card className="max-w-md w-full border border-gray-200/80 shadow-xl bg-white rounded-3xl overflow-hidden">
                    <CardContent className="p-8 text-center space-y-6">
                        {status === 'verifying' && (
                            <>
                                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-beeyield-green mx-auto flex items-center justify-center">
                                    <Loader2 className="w-8 h-8 animate-spin" />
                                </div>
                                <div className="space-y-2">
                                    <h1 className="text-2xl font-bold text-gray-900">Verifying your email</h1>
                                    <p className="text-sm text-gray-500">{message}</p>
                                </div>
                            </>
                        )}

                        {status === 'verified' && (
                            <>
                                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-beeyield-green mx-auto flex items-center justify-center">
                                    <CheckCircle2 className="w-8 h-8" />
                                </div>
                                <div className="space-y-2">
                                    <h1 className="text-2xl font-bold text-gray-900">Email Verified!</h1>
                                    <p className="text-sm text-gray-600 leading-relaxed">
                                        {verifiedEmail ? (
                                            <>
                                                <span className="font-bold text-gray-900 break-all">{verifiedEmail}</span> is now verified.
                                                You can sign in to your account.
                                            </>
                                        ) : (
                                            message
                                        )}
                                    </p>
                                </div>
                                <Button
                                    onClick={() => navigate(loginPath, { replace: true })}
                                    className="w-full h-12 bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-2"
                                >
                                    <span>Continue to Sign In</span>
                                    <ArrowRight className="w-4 h-4" />
                                </Button>
                            </>
                        )}

                        {status === 'error' && (
                            <>
                                <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 mx-auto flex items-center justify-center">
                                    <AlertCircle className="w-8 h-8" />
                                </div>
                                <div className="space-y-2">
                                    <h1 className="text-2xl font-bold text-gray-900">Verification Link Expired</h1>
                                    <p className="text-sm text-gray-600 leading-relaxed">{message}</p>
                                </div>

                                <form onSubmit={handleResend} className="space-y-3 text-left pt-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="resend-email" className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                                            Email Address
                                        </Label>
                                        <div className="relative">
                                            <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                            <Input
                                                id="resend-email"
                                                type="email"
                                                required
                                                placeholder="you@example.com"
                                                value={resendEmail}
                                                onChange={(e) => setResendEmail(e.target.value)}
                                                className="pl-10 h-11 rounded-xl bg-gray-50"
                                            />
                                        </div>
                                    </div>
                                    <Button
                                        type="submit"
                                        disabled={resending}
                                        className="w-full h-11 bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold rounded-xl flex items-center justify-center gap-2"
                                    >
                                        <RefreshCw className={`w-4 h-4 ${resending ? 'animate-spin' : ''}`} />
                                        {resending ? 'Sending fresh link...' : 'Send New Verification Link'}
                                    </Button>
                                </form>

                                <div className="pt-2">
                                    <Link
                                        to={getLoginPathForBackend(backend)}
                                        className="text-xs font-bold text-beeyield-green hover:underline"
                                    >
                                        Return to Sign In
                                    </Link>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>
            </main>

            <footer className="text-center text-xs text-gray-400 pb-4">
                © 2026 BeeYield. All rights reserved.
            </footer>
        </BeeYieldPageShell>
    );
};

export default VerifyEmail;
