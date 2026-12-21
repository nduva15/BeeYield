import React, { useEffect, useState } from "react";
import { CardElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, CreditCard, Shield, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { createStripeSetupIntent } from "@/services/shopService";

interface StripeCardInputProps {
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
  mode: "save" | "checkout";
  clientSecret?: string;
  amount?: number;
  buttonText?: string;
  showCardholderName?: boolean;
}

const CARD_ELEMENT_OPTIONS = {
  style: {
    base: {
      color: "#171717",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSmoothing: "antialiased",
      fontSize: "15px",
      "::placeholder": {
        color: "#a3a3a3",
      },
    },
    invalid: {
      color: "#e11d48",
      iconColor: "#e11d48",
    },
  },
  hidePostalCode: true,
};

export const StripeCardInput: React.FC<StripeCardInputProps> = ({
  onSuccess,
  onError,
  mode = "save",
  clientSecret,
  amount,
  buttonText,
  showCardholderName = true,
}) => {
  const stripe = useStripe();
  const elements = useElements();
  const [cardholderName, setCardholderName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isPreparing, setIsPreparing] = useState(mode === "save" && !clientSecret);
  const [cardComplete, setCardComplete] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [setupClientSecret, setSetupClientSecret] = useState(clientSecret ?? "");
  const [vaultedCard, setVaultedCard] = useState<{
    paymentMethodId?: string;
    setupIntentId?: string;
  } | null>(null);

  useEffect(() => {
    setSetupClientSecret(clientSecret ?? "");
  }, [clientSecret]);

  useEffect(() => {
    let cancelled = false;

    const prepareSetupIntent = async () => {
      if (mode !== "save" || clientSecret || setupClientSecret) {
        setIsPreparing(false);
        return;
      }

      setIsPreparing(true);
      try {
        const intent = await createStripeSetupIntent();
        if (!cancelled && intent?.client_secret) {
          setSetupClientSecret(intent.client_secret);
          setCardError(null);
        }
      } catch {
        // Keep the Stripe CardElement mounted & usable via stripe.createPaymentMethod()
        // instead of unmounting the form on SetupIntent failure.
      } finally {
        if (!cancelled) {
          setIsPreparing(false);
        }
      }
    };

    void prepareSetupIntent();

    return () => {
      cancelled = true;
    };
  }, [clientSecret, mode, setupClientSecret]);

  if (!stripe || !elements) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-neutral-200 bg-white text-center space-y-2">
        <Loader2 className="w-5 h-5 mx-auto animate-spin text-beeyield-green" />
        <p className="text-xs text-neutral-500">Initializing secure card fields...</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardError(null);

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) {
      toast.error("Card input not found");
      return;
    }

    const trimmedName = cardholderName.trim();
    if (showCardholderName && !trimmedName) {
      setCardError("Please enter the cardholder name.");
      return;
    }

    setIsLoading(true);

    try {
      if (mode === "save") {
        // First tokenize via createPaymentMethod so we ALWAYS receive real brand, last4, exp_month, exp_year
        // directly from Stripe (confirmCardSetup returns only a string pm_ ID without expanded card fields).
        const { error: pmError, paymentMethod } = await stripe.createPaymentMethod({
          type: "card",
          card: cardElement,
          billing_details: {
            name: trimmedName || undefined,
          },
        });

        if (pmError || !paymentMethod) {
          throw new Error(pmError?.message || "Could not verify your card details.");
        }

        let setupIntentId: string | undefined;
        if (setupClientSecret) {
          const { error: setupError, setupIntent } = await stripe.confirmCardSetup(
            setupClientSecret,
            {
              payment_method: paymentMethod.id,
            }
          );
          if (setupError) {
            throw new Error(setupError.message);
          }
          if (setupIntent?.status === "succeeded") {
            setupIntentId = setupIntent.id;
          }
        }

        setVaultedCard({
          paymentMethodId: paymentMethod.id,
          setupIntentId,
        });

        onSuccess?.({
          id: paymentMethod.id,
          paymentMethodId: paymentMethod.id,
          setupIntentId,
          last4: paymentMethod.card?.last4,
          brand: paymentMethod.card?.brand,
          exp_month: paymentMethod.card?.exp_month,
          exp_year: paymentMethod.card?.exp_year,
          cardholderName: trimmedName || undefined,
        });

        cardElement.clear();
        setCardholderName("");
        setCardComplete(false);
        setCardError(null);
      } else if (mode === "checkout" && clientSecret) {
        const { paymentIntent, error } = await stripe.confirmCardPayment(
          clientSecret,
          {
            payment_method: {
              card: cardElement,
              billing_details: {
                name: trimmedName || undefined,
              },
            },
          }
        );

        if (error) {
          throw new Error(error.message);
        }

        if (paymentIntent?.status === "succeeded") {
          const paymentMethodObj =
            typeof paymentIntent.payment_method === "object" &&
            paymentIntent.payment_method !== null
              ? paymentIntent.payment_method
              : null;
          const paymentMethodId =
            typeof paymentIntent.payment_method === "string"
              ? paymentIntent.payment_method
              : paymentMethodObj?.id;

          onSuccess?.({
            id: paymentIntent.id,
            paymentMethodId,
            last4: paymentMethodObj?.card?.last4,
            brand: paymentMethodObj?.card?.brand,
            exp_month: paymentMethodObj?.card?.exp_month,
            exp_year: paymentMethodObj?.card?.exp_year,
            cardholderName: trimmedName || undefined,
          });
          toast.success("Payment successful!");
        }
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : "Card verification failed";
      setCardError(errorMessage);
      onError?.(error instanceof Error ? error : errorMessage);
      toast.error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCardChange = (event: {
    complete: boolean;
    error?: { message: string };
  }) => {
    setCardComplete(event.complete);
    setCardError(event.error?.message || null);
  };

  const defaultButtonText =
    mode === "save"
      ? "Verify & Save Card"
      : amount
        ? `Pay KES ${amount.toLocaleString()}`
        : "Complete Payment";

  const isDisabled =
    isLoading ||
    isPreparing ||
    !cardComplete ||
    (showCardholderName && !cardholderName.trim());

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {vaultedCard && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-beeyield-green shrink-0" />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-emerald-900">Card verified with Stripe</p>
            <p className="text-xs text-emerald-700">
              Syncing your tokenized card to your BeeYield account.
            </p>
          </div>
        </div>
      )}

      {showCardholderName && (
        <div className="space-y-1.5">
          <Label htmlFor="cardholder-name" className="text-xs font-medium text-neutral-700">
            Cardholder Name
          </Label>
          <Input
            id="cardholder-name"
            name="cardholderName"
            value={cardholderName}
            onChange={(e) => setCardholderName(e.target.value)}
            placeholder="Full name as printed on card"
            disabled={isLoading}
            required
            className="h-11 rounded-xl border-neutral-200 bg-white text-neutral-900"
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-neutral-700">Card Details</Label>
        <div className="px-3.5 py-3.5 border border-neutral-200 rounded-xl bg-white focus-within:ring-2 focus-within:ring-beeyield-green/15 focus-within:border-beeyield-green transition-all">
          <CardElement
            options={CARD_ELEMENT_OPTIONS}
            onChange={handleCardChange}
          />
        </div>
        {cardError && (
          <p className="text-xs font-medium text-rose-600">{cardError}</p>
        )}
      </div>

      <div className="flex items-center gap-2 p-3 bg-emerald-50/70 rounded-xl border border-emerald-200/70">
        <Shield className="w-4 h-4 text-beeyield-green shrink-0" />
        <p className="text-xs text-emerald-900">
          Encrypted directly by Stripe. BeeYield never stores your full card number or CVV.
        </p>
      </div>

      <Button
        type="submit"
        disabled={isDisabled}
        className="w-full h-11 rounded-xl font-semibold bg-beeyield-green hover:bg-beeyield-green-dark text-white"
      >
        {isLoading || isPreparing ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            {isPreparing ? "Preparing Secure Vault..." : "Verifying Card..."}
          </>
        ) : (
          <>
            <CreditCard className="w-4 h-4 mr-2" />
            {buttonText || defaultButtonText}
          </>
        )}
      </Button>
    </form>
  );
};

export default StripeCardInput;
