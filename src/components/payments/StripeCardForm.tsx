import React, { useEffect, useState } from "react";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { AlertCircle, Loader2, Smartphone } from "lucide-react";
import { getStripePublicConfig } from "@/services/shopService";
import StripeCardInput from "./StripeCardInput";

const envPublishableKey = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "").trim();
const stripePromiseCache = new Map<string, Promise<Stripe | null>>();

function getOrLoadStripe(publishableKey: string): Promise<Stripe | null> {
  if (!stripePromiseCache.has(publishableKey)) {
    stripePromiseCache.set(publishableKey, loadStripe(publishableKey));
  }
  return stripePromiseCache.get(publishableKey)!;
}

export interface StripeCardFormProps {
  onSuccess?: (paymentMethod: {
    id: string;
    paymentMethodId?: string;
    setupIntentId?: string;
    last4?: string;
    brand?: string;
    exp_month?: number;
    exp_year?: number;
    cardholderName?: string;
  }) => void;
  onError?: (error: string | Error) => void;
  onSwitchToMpesa?: () => void;
  mode?: "save" | "checkout";
  clientSecret?: string;
  amount?: number;
  buttonText?: string;
  showCardholderName?: boolean;
}

export const StripeCardForm: React.FC<StripeCardFormProps> = ({
  mode = "save",
  onSwitchToMpesa,
  ...props
}) => {
  const [publishableKey, setPublishableKey] = useState<string | null>(
    envPublishableKey.startsWith("pk_") ? envPublishableKey : null
  );
  const [loadingConfig, setLoadingConfig] = useState(!envPublishableKey.startsWith("pk_"));

  useEffect(() => {
    if (publishableKey) {
      setLoadingConfig(false);
      return;
    }

    let cancelled = false;
    setLoadingConfig(true);
    void getStripePublicConfig()
      .then((cfg) => {
        if (!cancelled && cfg.configured && cfg.publishable_key) {
          setPublishableKey(cfg.publishable_key);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });

    return () => {
      cancelled = true;
    };
  }, [publishableKey]);

  if (loadingConfig) {
    return (
      <div className="p-5 rounded-xl border border-neutral-200 bg-white flex items-center justify-center gap-2.5 text-sm text-neutral-600">
        <Loader2 className="w-4 h-4 animate-spin text-beeyield-green" />
        <span>Loading secure Stripe card form...</span>
      </div>
    );
  }

  if (!publishableKey) {
    return (
      <div className="p-4 sm:p-5 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-left">
            <p className="text-sm font-semibold">Stripe card vault is not configured in this environment</p>
            <p className="text-xs text-amber-900/80 leading-relaxed">
              Set <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[11px]">VITE_STRIPE_PUBLISHABLE_KEY</code> or server{" "}
              <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[11px]">STRIPE_PUBLISHABLE_KEY</code> to enable card vaulting. You can save and pay with M-Pesa immediately.
            </p>
          </div>
        </div>
        {onSwitchToMpesa && (
          <button
            type="button"
            onClick={onSwitchToMpesa}
            className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-semibold shrink-0 transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Add M-Pesa Instead</span>
          </button>
        )}
      </div>
    );
  }

  const stripePromise = getOrLoadStripe(publishableKey);

  return (
    <Elements
      stripe={stripePromise}
      options={{
        appearance: {
          theme: "stripe",
          variables: {
            colorPrimary: "#1B9157",
            colorBackground: "#ffffff",
            colorText: "#171717",
            colorDanger: "#e11d48",
            fontFamily: "system-ui, -apple-system, sans-serif",
            borderRadius: "12px",
          },
        },
      }}
    >
      <StripeCardInput mode={mode} {...props} />
    </Elements>
  );
};

export default StripeCardForm;
