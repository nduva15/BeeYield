import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Eye, EyeOff, Loader2, Mail, Lock as LockIcon, Phone, User, UserPlus } from "lucide-react";
import { buildAuthCallbackUrl, persistAuthRedirectState } from '@/lib/authRedirect';
import { completeSignupFlow, getBackendStorageKey, validateNistPassword } from '@/services/backendAuth';
import { setBeeYieldPendingOnboarding } from '@/lib/beeyieldOnboarding';
import { trackSignUp } from '@/lib/analytics';
import { VerificationSentPanel } from '@/components/auth/EmailVerificationNotice';

interface BeeYieldRegisterFormProps {
    onSuccess?: () => void;
    onSwitchToLogin?: () => void;
    returnTo?: string;
    compact?: boolean;
    idPrefix?: string;
}

const BeeYieldRegisterForm: React.FC<BeeYieldRegisterFormProps> = ({
    onSuccess,
    onSwitchToLogin,
    returnTo,
    compact = false,
    idPrefix,
}) => {
    const safeReturnTo =
        returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
            ? returnTo
            : '/beeyield-dashboard';
    const prefix = idPrefix || 'beeyield-reg';
    const { signInWithGoogle } = useAuth();
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [whatsappPhone, setWhatsappPhone] = useState(() => {
        if (typeof window === 'undefined') return '';
        return new URLSearchParams(window.location.search).get('phone') || '';
    });
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!email || !password || !firstName || !lastName) {
            toast.error('Please fill all fields');
            return;
        }

        if (password !== confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }

        const pwError = validateNistPassword(password);
        if (pwError) {
            toast.error(pwError);
            return;
        }

        setLoading(true);

        try {
            const cleanPhone = whatsappPhone.trim();
            const result = await completeSignupFlow(
                'beeyield',
                email,
                password,
                firstName,
                lastName,
                'professional',
                cleanPhone
                    ? {
                        phone: cleanPhone,
                        whatsapp_phone: cleanPhone,
                    }
                    : undefined,
                safeReturnTo,
            );

            if (result.success) {
                trackSignUp('email', 'beeyield_dashboard');
                localStorage.setItem(getBackendStorageKey('beeyield', 'newUser'), 'true');
                setBeeYieldPendingOnboarding({ step: 'profile', email: result.email || email });
                if (result.requiresEmailVerification) {
                    setPendingVerificationEmail(result.email || email.trim().toLowerCase());
                    toast.success("Check your email to continue", {
                        description: "If eligible, a verification link has been sent to your email address.",
                    });
                } else {
                    toast.success("Account created! Logging you in...");
                    onSuccess?.();
                }
            } else {
                toast.error("Signup failed", { description: result.error || 'Please try again' });
            }
        } catch (error: any) {
            toast.error("Signup failed", { description: error.message || 'An error occurred' });
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSignUp = async () => {
        setGoogleLoading(true);
        try {
            localStorage.setItem(getBackendStorageKey('beeyield', 'authReturnTo'), safeReturnTo);
            localStorage.setItem(getBackendStorageKey('beeyield', 'authBackend'), 'beeyield');
            persistAuthRedirectState({ backend: 'beeyield', returnTo: safeReturnTo, intent: 'signup' });
            setBeeYieldPendingOnboarding({ step: 'profile' });
            const redirectTo = buildAuthCallbackUrl({ backend: 'beeyield', returnTo: safeReturnTo, intent: 'signup' });
            const { error } = await signInWithGoogle({ intent: 'signup' }, 'beeyield', { redirectTo });
            if (error) {
                toast.error("Google signup failed", { description: error.message });
            }
        } catch (error: any) {
            toast.error("Google signup failed", { description: error.message });
        } finally {
            setGoogleLoading(false);
        }
    };

    if (pendingVerificationEmail) {
        return (
            <VerificationSentPanel
                email={pendingVerificationEmail}
                backend="beeyield"
                accent="green"
                returnTo={safeReturnTo}
                onBackToLogin={onSwitchToLogin}
            />
        );
    }

    return (
        <form onSubmit={handleSubmit} className={compact ? "space-y-3" : "space-y-6"}>
            <Button
                type="button"
                variant="outline"
                className={compact
                    ? "w-full h-10 bg-white border border-gray-200 hover:border-beeyield-green/50 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2.5"
                    : "w-full h-12 bg-white border border-gray-200 hover:border-beeyield-green/50 hover:bg-gray-50 text-gray-600 font-bold rounded-xl transition-all flex items-center justify-center gap-3"
                }
                onClick={handleGoogleSignUp}
                disabled={googleLoading}
            >
                {googleLoading ? (
                    <Loader2 className={compact ? "h-4 w-4 animate-spin text-beeyield-green" : "h-5 w-5 animate-spin text-beeyield-green"} />
                ) : (
                    <svg className={compact ? "h-4 w-4" : "h-5 w-5"} viewBox="0 0 24 24">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </svg>
                )}
                Sign up with Google
            </Button>

            <div className={compact ? "relative py-0.5" : "relative py-2"}>
                <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-gray-100" />
                </div>
                <div className="relative flex justify-center text-xs font-bold">
                    <span className="bg-white px-4 text-gray-300">or</span>
                </div>
            </div>

            <div className={compact ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-2 gap-4"}>
                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <Label htmlFor={`${prefix}-firstName`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">First Name</Label>
                    <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <Input
                            id={`${prefix}-firstName`}
                            name="given-name"
                            autoComplete="given-name"
                            placeholder="John"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className={compact
                                ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                                : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                            }
                            required
                        />
                    </div>
                </div>
                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <Label htmlFor={`${prefix}-lastName`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">Last Name</Label>
                    <Input
                        id={`${prefix}-lastName`}
                        name="family-name"
                        autoComplete="family-name"
                        placeholder="Doe"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className={compact
                            ? "h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                            : "h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                        }
                        required
                    />
                </div>
            </div>

            <div className={compact ? "space-y-1" : "space-y-2"}>
                <Label htmlFor={`${prefix}-email`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">Email Address</Label>
                <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                        id={`${prefix}-email`}
                        name="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={compact
                            ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                            : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                        }
                        required
                    />
                </div>
            </div>

            <div className={compact ? "space-y-1" : "space-y-2"}>
                <Label htmlFor={`${prefix}-phone`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">
                    WhatsApp / Phone Number <span className="normal-case font-medium text-emerald-700">(auto-links CEBA WhatsApp)</span>
                </Label>
                <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                        id={`${prefix}-phone`}
                        name="tel"
                        type="tel"
                        autoComplete="tel"
                        placeholder="+254712345678 or 0712345678"
                        value={whatsappPhone}
                        onChange={(e) => setWhatsappPhone(e.target.value)}
                        className={compact
                            ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                            : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                        }
                    />
                </div>
            </div>

            <div className={compact ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-2 gap-4"}>
                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <Label htmlFor={`${prefix}-password`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">Password (12+ chars)</Label>
                    <div className="relative">
                        <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <Input
                            id={`${prefix}-password`}
                            name="new-password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="e.g. asali makueni 2026"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={compact
                                ? "pl-9 pr-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                                : "pl-10 pr-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                            }
                            required
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                        >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                    </div>
                </div>
                <div className={compact ? "space-y-1" : "space-y-2"}>
                    <Label htmlFor={`${prefix}-confirm`} className="text-xs font-bold text-gray-500 ml-1 uppercase tracking-wider">Confirm</Label>
                    <div className="relative">
                        <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <Input
                            id={`${prefix}-confirm`}
                            name="confirm-password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Repeat phrase"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className={compact
                                ? "pl-9 h-10 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl text-xs font-medium"
                                : "pl-10 h-12 bg-gray-50 border-gray-200 focus:border-beeyield-green focus:ring-beeyield-green/20 rounded-xl font-medium"
                            }
                            required
                        />
                    </div>
                </div>
            </div>
            <p className={`text-[11px] ml-1 ${password.length >= 12 ? "text-emerald-700 font-semibold" : "text-gray-500"}`}>
                {password.length >= 12
                    ? `✓ Strong passphrase (${password.length} characters)`
                    : `Tip: Use a 3-word phrase (${password.length}/12 characters minimum, e.g. "asali makueni 2026")`}
            </p>

            <Button
                type="submit"
                className={compact
                    ? "w-full h-10 bg-beeyield-green hover:bg-beeyield-green/90 text-white text-xs font-bold rounded-xl shadow-md shadow-beeyield-green/15 transition-all active:scale-95 flex items-center justify-center gap-2"
                    : "w-full h-12 bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold rounded-xl shadow-lg shadow-beeyield-green/20 transition-all active:scale-95 flex items-center justify-center gap-2"
                }
                disabled={loading || !email || !password || !firstName || !lastName}
            >
                {loading ? <Loader2 className={compact ? "h-4 w-4 animate-spin" : "h-5 w-5 animate-spin"} /> : <UserPlus className={compact ? "w-4 h-4 transition-transform group-hover:scale-110" : "w-5 h-5 transition-transform group-hover:scale-110"} />}
                Create Professional Account
            </Button>

            {onSwitchToLogin && (
                <p className={compact ? "text-center text-xs text-gray-500 font-medium pt-1" : "text-center text-sm text-gray-500 font-medium pt-2"}>
                    Already have an account?{' '}
                    <button
                        type="button"
                        onClick={onSwitchToLogin}
                        className="text-beeyield-green font-bold hover:underline"
                    >
                        Log in
                    </button>
                </p>
            )}
        </form>
    );
};

export default BeeYieldRegisterForm;
