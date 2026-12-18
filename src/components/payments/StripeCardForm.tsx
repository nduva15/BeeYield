import React, { useState } from 'react';
import { Elements } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import StripeCardInput from './StripeCardInput';
import { AlertCircle } from 'lucide-react';

const stripePublishableKey = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim();

let stripePromise: Promise<any> | null = null;
try {
    if (stripePublishableKey && stripePublishableKey.startsWith('pk_')) {
        stripePromise = loadStripe(stripePublishableKey);
    }
} catch (e) {
    console.warn('[Stripe] Could not initialize Stripe SDK:', e);
}

interface StripeCardFormProps {
    onSuccess?: (paymentMethod: {
        id: string;
        paymentMethodId?: string;
        setupIntentId?: string;
        last4?: string;
        brand?: string;
        exp_month?: number;
        exp_year?: number;
    }) => void;
    onError?: (error: string | Error) => void;
    mode?: 'save' | 'checkout';
    clientSecret?: string;
    amount?: number;
    buttonText?: string;
    showCardholderName?: boolean;
}

export const StripeCardForm: React.FC<StripeCardFormProps> = ({
    mode = 'save',
    ...props
}) => {
    const [elementsFailed, setElementsFailed] = useState(false);

    if (!stripePromise || elementsFailed) {
        return (
            <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/80 text-amber-900 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-left">
                    <p className="text-sm font-bold">Card payments unavailable right now — use M-Pesa</p>
                    <p className="text-xs text-amber-800/90">
                        Secure Stripe card processing is not configured in this environment. Please select M-Pesa to complete your payment safely.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <Elements
            stripe={stripePromise}
            options={{
                appearance: {
                    theme: 'stripe',
                    variables: {
                        colorPrimary: '#f59e0b',
                        colorBackground: '#ffffff',
                        colorText: '#1f2937',
                        colorDanger: '#ef4444',
                        fontFamily: 'system-ui, -apple-system, sans-serif',
                        borderRadius: '12px',
                    },
                },
            }}
        >
            <StripeCardInput
                mode={mode}
                {...props}
                onError={(err) => {
                    setElementsFailed(true);
                    props.onError?.(err);
                }}
            />
        </Elements>
    );
};

export default StripeCardForm;
