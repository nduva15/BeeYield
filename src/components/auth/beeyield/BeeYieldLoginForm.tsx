import React, { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, Mail, Lock as LockIcon, LogIn, AlertCircle, ShoppingBag } from "lucide-react";
import { buildAuthCallbackUrl, persistAuthRedirectState } from '@/lib/authRedirect';
import { completeLoginFlow, getBackendStorageKey } from '@/services/backendAuth';
import { UnverifiedEmailBanner } from '@/components/auth/EmailVerificationNotice';

interface BeeYieldLoginFormProps {
    onSuccess?: () => void;
    onForgotPassword?: () => void;
    onSwitchToRegister?: () => void;
    returnTo?: string;
    compact?: boolean;
    idPrefix?: string;
}

const BeeYieldLoginForm: React.FC<BeeYieldLoginFormProps> = ({
    onSuccess,
    onForgotPassword,
    onSwitchToRegister,
    returnTo,
    compact = false,
    idPrefix,
}) => {
    const safeReturnTo =
        returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
            ? returnTo
            : '/beeyield-dashboard';
    const prefix = idPrefix || 'beeyield';
    const { signInWithGoogle, verifyMFAChallenge } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const isShopOnlyQueryError = new URLSearchParams(location.search).get('error') === 'shop_account_only';
    const [shopOnlyAccountEmail, setShopOnlyAccountEmail] = useState<string | null>(null);
    const [email, setEmail] = useState(() => {
        try {
            return localStorage.getItem(getBackendStorageKey('beeyield', 'savedEmail')) || '';
        } catch {
            return '';
        }
    });
    const [password, setPassword] = useState('');
    const [mfaCode, setMfaCode] = useState('');
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [showMFAInput, setShowMFAInput] = useState(false);
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
    const [rememberMe, setRememberMe] = useState(() => {
        try {
            return Boolean(localStorage.getItem(getBackendStorageKey('beeyield', 'savedEmail')));
        } catch {
            return false;
        }
    });
    const [, startTransition] = useTransition();

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedEmail = email.trim();
        if (!trimmedEmail || !password) {
            toast.error('Please enter email and password');
            return;
        }

        // Fast synchronous visual update in next animation frame to prevent INP blocking
        setUnverifiedEmail(null);
        setShopOnlyAccountEmail(null);
        setLoading(true);

        requestAnimationFrame(() => {
            startTransition(async () => {
                try {
                    const result = await completeLoginFlow('beeyield', trimmedEmail, password);

                    if (!result.success) {
                        if (result.needsMFA) {
                            setShowMFAInput(true);
                            toast.info('Two-step verification required');
                        } else if (result.emailNotConfirmed) {
                            setUnverifiedEmail(result.email || trimmedEmail);
                            toast.error('Email verification required', {
                                description: result.error,
                            });
                        } else if (result.code === 'SHOP_ONLY_ACCOUNT') {
                            setShopOnlyAccountEmail(result.email || trimmedEmail);
                            toast.error('Shop account detected', {
                                description: result.error,
                            });
                        } else {
                            toast.error('Login failed', { description: result.error || 'Invalid credentials' });
                        }
                    } else {
                        toast.success('Logged in!');
                        try {
                            if (rememberMe) {
                                localStorage.setItem(getBackendStorageKey('beeyield', 'savedEmail'), trimmedEmail);
                            } else {
                                localStorage.removeItem(getBackendStorageKey('beeyield', 'savedEmail'));
                            }
                        } catch {
                            // Non-blocking storage
                        }
                        onSuccess?.();
                    }
                } catch (error: any) {
                    toast.error('Login failed', { description: error.message || 'An error occurred' });
                } finally {
                    setLoading(false);
                }
            });
        });
    };

    const handleMFAVerify = (e: React.FormEvent) => {
        e.preventDefault();
        if (!mfaCode || mfaCode.length !== 6) {
            toast.error('Enter valid 6-digit code');
            return;
        }

        setLoading(true);

        requestAnimationFrame(() => {
            startTransition(async () => {
                try {
                    const { error } = await verifyMFAChallenge(mfaCode, 'beeyield');

                    if (error) {
                        toast.error('Invalid code', { description: error.message });
                    } else {
                        toast.success('Verified!');
                        setShowMFAInput(false);
                        onSuccess?.();
                    }
                } catch (error: any) {
                    toast.error('Verification failed', { description: error.message });
                } finally {
                    setLoading(false);
                }
            });
        });
    };

    const handleGoogleSignIn = () => {
        setGoogleLoading(true);
        requestAnimationFrame(() => {
            startTransition(async () => {
                try {
                    const redirectTo = buildAuthCallbackUrl({ backend: 'beeyield', returnTo: safeReturnTo, intent: 'login' });
                    persistAuthRedirectState({ backend: 'beeyield', returnTo: safeReturnTo, intent: 'login' });

                    const { error } = await signInWithGoogle(undefined, 'beeyield', { redirectTo });
                    if (error) {
                        toast.error('Google login failed', { description: error.message });
                    }
                } catch (error: any) {
                    toast.error('Google login failed', { description: error.message });
                } finally {
                    setGoogleLoading(false);
                }
            });
        });
    };

    if (showMFAInput) {
        return (
            <form onSubmit={handleMFAVerify} className={compact ? "space-y-3.5" : "space-y-6"}>
                <div className="text-center space-y-2">
                    <div className={compact ? "w-10 h-10 rounded-full bg-beeyield-green/10 flex items-center justify-center mx-auto mb-2" : "w-12 h-12 rounded-full bg-beeyield-green/10 flex items-center justify-center mx-auto mb-4"}>
                        <LockIcon className={compact ? "h-5 w-5 text-beeyield-green" : "h-6 w-6 text-beeyield-green"} />
                    </div>
                    <h3 className={compact ? "text-sm font-bold text-gray-900" : "text-lg font-bold text-gray-900"}>Two-step verification</h3>
                    <p className={compact ? "text-xs text-gray-500 font-medium" : "text-sm text-gray-500 font-medium"}>
                        Enter the 6-digit code from your authenticator app.
                    </p>
                </div>

                <div className="space-y-2">
                    <Input
                        id={`${prefix}-mfa-code`}
                        name="mfa_code"
                        autoComplete="one-time-code"
                        type="text"
                        inputMode="numeric"
                        placeholder="000 000"
                        value={mfaCode}
                        onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                            startTransition(() => {
                                setMfaCode(val);
                            });
                        }}
                        className={compact ? "text-center text-2xl font-bold h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl touch-manipulation" : "text-center text-3xl font-bold h-16 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl touch-manipulation"}
                        maxLength={6}
                        required
                        autoFocus
                    />
                </div>

                <Button type="submit" className={compact ? "w-full h-10 bg-beeyield-green hover:bg-beeyield-green/90 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95 touch-manipulation" : "w-full h-12 bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold rounded-xl shadow-md transition-all active:scale-95 touch-manipulation"} disabled={loading || mfaCode.length !== 6}>
                    {loading ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                        'Verify Identity'
                    )}
                </Button>

                <button
                    type="button"
                    onClick={() => {
                        setShowMFAInput(false);
                        setMfaCode('');
                    }}
                    className="w-full text-xs font-bold text-gray-400 hover:text-gray-900 transition-colors py-2 cursor-pointer touch-manipulation active:scale-95"
                >
                    Back to login
                </button>
            </form>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={compact ? "space-y-3.5" : "space-y-6"}>
            {(shopOnlyAccountEmail || isShopOnlyQueryError) && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-3">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <p className="font-bold text-amber-950">BeeYield Shop Account Detected</p>
                            <p className="text-amber-900 leading-relaxed">
                                {shopOnlyAccountEmail ? (
                                    <>
                                        <strong>{shopOnlyAccountEmail}</strong> is registered as a BeeYield Shop customer
                                        account and does not have BeeYield workspace access yet.
                                    </>
                                ) : (
                                    <>
                                        This email is registered as a BeeYield Shop customer account and does not have
                                        BeeYield workspace access yet.
                                    </>
                                )}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => navigate('/login')}
                            className="h-8 text-xs font-bold border-amber-300 bg-white hover:bg-amber-100 text-amber-950 gap-1.5"
                        >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            Go to Shop Login
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                                if (onSwitchToRegister) {
                                    onSwitchToRegister();
                                } else {
                                    navigate(`/beeyield-login?mode=register&returnTo=${encodeURIComponent(safeReturnTo)}`);
                                }
                            }}
                            className="h-8 text-xs font-bold bg-beeyield-green hover:bg-beeyield-green/90 text-white"
                        >
                            Create BeeYield Account
                        </Button>
                    </div>
                </div>
            )}
            {unverifiedEmail && (
                <UnverifiedEmailBanner
                    email={unverifiedEmail}
                    backend="beeyield"
                    returnTo={safeReturnTo}
                />
            )}
            <Button
                type="button"
                variant="outline"
                className={compact
                    ? "w-full h-10 bg-white border border-gray-200 hover:border-beeyield-green/50 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2.5 touch-manipulation active:scale-95"
                    : "w-full h-12 bg-white border border-gray-200 hover:border-beeyield-green/50 hover:bg-gray-50 text-gray-600 font-bold rounded-xl transition-all flex items-center justify-center gap-3 touch-manipulation active:scale-95"
                }
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
            >
                {googleLoading ? (
                    <Loader2 className={compact ? "h-4 w-4 animate-spin text-beeyield-green" : "h-5 w-5 animate-spin text-beeyield-green"} />
                ) : (
                    <svg className={compact ? "h-4 w-4 pointer-events-none select-none" : "h-5 w-5 pointer-events-none select-none"} viewBox="0 0 24 24">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </svg>
                )}
                Continue with Google
            </Button>

            <div className={compact ? "relative py-0.5" : "relative py-2"}>
                <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-gray-100" />
                </div>
                <div className="relative flex justify-center text-xs font-bold">
                    <span className="bg-white px-4 text-gray-300">or</span>
                </div>
            </div>

            <div className={compact ? "space-y-2.5" : "space-y-4"}>
                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <Label htmlFor={`${prefix}-email`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">Email Address</Label>
                    <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none select-none" />
                        <Input
                            id={`${prefix}-email`}
                            name="email"
                            type="email"
                            placeholder="name@example.com"
                            value={email}
                            onChange={(e) => {
                                const val = e.target.value;
                                startTransition(() => {
                                    setEmail(val);
                                });
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    document.getElementById(`${prefix}-password`)?.focus();
                                }
                            }}
                            className={compact
                                ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium touch-manipulation"
                                : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium touch-manipulation"
                            }
                            required
                            autoComplete="email username"
                        />
                    </div>
                </div>

                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <div className="flex items-center justify-between ml-1">
                        <Label htmlFor={`${prefix}-password`} className="text-xs font-bold text-gray-500 uppercase tracking-wider">Password</Label>
                        {onForgotPassword && (
                            <button
                                type="button"
                                onClick={onForgotPassword}
                                className="text-xs font-bold text-beeyield-green hover:underline cursor-pointer touch-manipulation active:scale-95"
                            >
                                Forgot?
                            </button>
                        )}
                    </div>
                    <div className="relative">
                        <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none select-none" />
                        <Input
                            id={`${prefix}-password`}
                            name="password"
                            type="password"
                            placeholder="••••••••"
                            value={password}
                            onChange={(e) => {
                                const val = e.target.value;
                                startTransition(() => {
                                    setPassword(val);
                                });
                            }}
                            className={compact
                                ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium touch-manipulation"
                                : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium touch-manipulation"
                            }
                            required
                            autoComplete="current-password"
                        />
                    </div>
                </div>

                <div className="flex items-center space-x-2 ml-1">
                    <Checkbox
                        id={`${prefix}-remember`}
                        checked={rememberMe}
                        onCheckedChange={(checked) => setRememberMe(checked === true)}
                        className="rounded-md border-gray-300 text-beeyield-green focus:ring-beeyield-green/20 touch-manipulation"
                    />
                    <label
                        htmlFor={`${prefix}-remember`}
                        className="text-xs font-bold text-gray-500 cursor-pointer hover:text-gray-900 transition-colors select-none"
                    >
                        Remember me on this device
                    </label>
                </div>
            </div>

            <Button
                type="submit"
                className={compact
                    ? "w-full h-10 bg-beeyield-green hover:bg-beeyield-green/90 text-white text-xs font-bold rounded-xl shadow-md shadow-beeyield-green/15 transition-all active:scale-95 flex items-center justify-center gap-2 touch-manipulation"
                    : "w-full h-12 bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold rounded-xl shadow-lg shadow-beeyield-green/20 transition-all active:scale-95 flex items-center justify-center gap-2 touch-manipulation"
                }
                disabled={loading || !email || !password}
            >
                {loading ? <Loader2 className={compact ? "h-4 w-4 animate-spin" : "h-5 w-5 animate-spin"} /> : <LogIn className={compact ? "w-4 h-4 transition-transform group-hover:translate-x-1" : "w-5 h-5 transition-transform group-hover:translate-x-1"} />}
                Log In to Dashboard
            </Button>

            {onSwitchToRegister && (
                <p className={compact ? "text-center text-xs text-gray-500 font-medium" : "text-center text-sm text-gray-500 font-medium"}>
                    Don't have an account?{' '}
                    <button
                        type="button"
                        onClick={onSwitchToRegister}
                        className="text-beeyield-green font-bold hover:underline cursor-pointer touch-manipulation"
                    >
                        Create one
                    </button>
                </p>
            )}
        </form>
    );
};

export default BeeYieldLoginForm;
