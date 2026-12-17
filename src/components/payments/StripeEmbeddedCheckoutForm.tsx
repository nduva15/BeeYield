import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadStripe, type StripeCheckoutForm, type StripeCheckoutFormSdkOptions } from '@stripe/stripe-js';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';

export interface EmbeddedCheckoutLineItem {
  name: string;
  unit_amount: number; // Minor units (e.g. KES * 100)
  quantity: number;
  description?: string;
}

interface StripeEmbeddedCheckoutFormProps {
  items: EmbeddedCheckoutLineItem[];
  totalAmountMajor: number; // Total in major units (e.g. KES)
  currency?: string;
  customerEmail?: string;
  orderId?: string;
  orderNumber?: string;
  onSuccess?: (result: { sessionId?: string }) => void;
  onError?: (error: string) => void;
  onUnavailable?: (reason: string) => void;
}

const CHECKOUT_APPEARANCE: NonNullable<StripeCheckoutFormSdkOptions['appearance']> = {
  theme: 'stripe',
  inputs: 'spaced',
  labels: 'auto',
  variables: {
    borderRadius: '4px',
    colorBackground: '#ffffff',
    colorDanger: '#df1b41',
    colorPrimary: '#0570de',
    colorSuccess: '#00c853',
    colorText: '#30313d',
    fontFamily: 'default',
    fontSizeBase: '16px',
    spacingUnit: '4px',
  },
};

export const StripeEmbeddedCheckoutForm: React.FC<StripeEmbeddedCheckoutFormProps> = ({
  items,
  totalAmountMajor,
  currency = 'kes',
  customerEmail,
  orderId,
  orderNumber,
  onSuccess,
  onError,
  onUnavailable,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const onUnavailableRef = useRef(onUnavailable);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
    onUnavailableRef.current = onUnavailable;
  }, [onSuccess, onError, onUnavailable]);

  const itemsKey = JSON.stringify(items);
  const stableItems = useMemo<EmbeddedCheckoutLineItem[]>(() => JSON.parse(itemsKey), [itemsKey]);

  useEffect(() => {
    let active = true;
    let mountedForm: StripeCheckoutForm | null = null;

    const init = async () => {
      setLoading(true);
      setErrorMsg(null);

      try {
        const publishableKey = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim();
        if (!publishableKey || !publishableKey.startsWith('pk_')) {
          const msg = 'Card checkout is currently unavailable.';
          onUnavailableRef.current?.(msg);
          setErrorMsg(msg);
          setLoading(false);
          return;
        }

        const stripe = await loadStripe(publishableKey);
        if (!active) return;

        if (!stripe || typeof stripe.initCheckoutFormSdk !== 'function') {
          const msg = 'Card checkout is unavailable in this environment.';
          onUnavailableRef.current?.(msg);
          setErrorMsg(msg);
          setLoading(false);
          return;
        }

        let createdSessionId: string | undefined;
        const idempotencyKey = orderId
          ? `by_chk_${orderId}`
          : orderNumber
            ? `by_chk_${orderNumber}`
            : `by_chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

        const clientSecretPromise = fetch('/api/create-checkout-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            items: stableItems.length > 0 ? stableItems : undefined,
            amount: totalAmountMajor,
            currency,
            customer_email: customerEmail || undefined,
            order_id: orderId,
            order_number: orderNumber,
            return_url: `${window.location.origin}/checkout?session_id={CHECKOUT_SESSION_ID}`,
            ui_mode: 'form',
          }),
        }).then(async (response) => {
          const json = await response.json().catch(() => ({}));
          if (!response.ok || !json.client_secret) {
            throw new Error(json.detail || 'Could not initialize payment session.');
          }
          createdSessionId = json.session_id;
          return json.client_secret as string;
        });

        // Validate client secret resolves before mounting so failures trigger clean fallback
        const resolvedClientSecret = await clientSecretPromise;
        if (!active) return;

        const checkout = stripe.initCheckoutFormSdk({
          clientSecret: resolvedClientSecret,
          appearance: CHECKOUT_APPEARANCE,
          defaultValues: customerEmail ? { email: customerEmail } : undefined,
        });

        const checkoutForm = checkout.createForm({ layout: 'expanded' });
        mountedForm = checkoutForm;

        if (containerRef.current) {
          checkoutForm.mount(containerRef.current);
        }

        const loadActionsResult = await checkout.loadActions();
        if (!active) return;

        if (loadActionsResult.type === 'success') {
          checkoutForm.on('confirm', async (event) => {
            const confirmResult = await loadActionsResult.actions.confirm({
              formConfirmEvent: event,
            });
            if (confirmResult.type === 'error') {
              const msg = confirmResult.error?.message || 'Payment confirmation failed.';
              toast.error(msg);
              onErrorRef.current?.(msg);
            } else {
              onSuccessRef.current?.({ sessionId: createdSessionId });
            }
          });
        } else {
          const msg = loadActionsResult.error?.message || 'Unable to load payment form.';
          onUnavailableRef.current?.(msg);
          setErrorMsg(msg);
        }
      } catch (err: any) {
        if (!active) return;
        const msg = err?.message || 'Unable to initialize card payment form.';
        onUnavailableRef.current?.(msg);
        setErrorMsg(msg);
      } finally {
        if (active) setLoading(false);
      }
    };

    init();

    return () => {
      active = false;
      try {
        mountedForm?.unmount();
      } catch {
        // Ignore unmount errors
      }
    };
  }, [stableItems, totalAmountMajor, currency, customerEmail, orderId, orderNumber]);

  return (
    <div className="space-y-4 text-left">
      <div className="flex items-center justify-between pb-2 border-b border-border/60">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#1B9157]" />
          Secure Card Checkout
        </span>
        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-500/10 px-2.5 py-0.5 rounded-full">
          PCI-DSS Level 1
        </span>
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          <span>Loading secure card checkout form...</span>
        </div>
      )}

      {errorMsg && !loading && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div
        id="checkout-form"
        ref={containerRef}
        className={errorMsg ? 'hidden' : 'min-h-[240px]'}
      />
    </div>
  );
};

export default StripeEmbeddedCheckoutForm;
