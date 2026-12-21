import React from "react";
import {
  ArrowRight,
  Check,
  CreditCard,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import type {
  Address,
  AddressDraft,
  CartItem,
  PaymentMethod,
} from "./types";

export interface CheckoutViewProps {
  cart: CartItem[];
  addresses: Address[];
  paymentMethods: PaymentMethod[];
  selectedAddressId: string;
  onSelectAddressId: (id: string) => void;
  addressDraft: AddressDraft;
  onAddressDraftChange: (draft: AddressDraft) => void;
  deliveryMethod: "delivery" | "pickup";
  onDeliveryMethodChange: (method: "delivery" | "pickup") => void;
  paymentMethodType: "mpesa" | "card";
  onPaymentMethodTypeChange: (method: "mpesa" | "card") => void;
  selectedPaymentMethodId: string;
  onSelectPaymentMethodId: (id: string) => void;
  mpesaPhone: string;
  onMpesaPhoneChange: (val: string) => void;
  couponCode: string;
  onCouponCodeChange: (val: string) => void;
  couponDiscount: { code: string; percent: number } | null;
  onApplyCoupon: () => void;
  onRemoveCoupon: () => void;
  cartSubtotal: number;
  discountAmount: number;
  shippingCost: number;
  serviceFee: number;
  taxAmount: number;
  cartTotal: number;
  submitting: boolean;
  onUpdateQuantity: (
    cartItemId: string,
    currentQty: number,
    delta: number
  ) => void;
  onRemoveItem: (cartItemId: string) => void;
  onClearCart: () => void;
  onSubmitCheckout: () => void;
  onBrowseProducts: () => void;
  onManageAddresses: () => void;
  onManagePayments: () => void;
}

const INPUT_CLASS =
  "w-full h-11 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all";

function formatCardExpiry(pm: PaymentMethod): string | null {
  if (pm.expiry && pm.expiry.trim()) return pm.expiry.trim();
  if (pm.expiry_month && pm.expiry_year) {
    const month = String(pm.expiry_month).padStart(2, "0");
    const year = String(pm.expiry_year).slice(-2);
    return `${month}/${year}`;
  }
  return null;
}

function formatAddressLine(addr: Address): string {
  return [addr.street, addr.apartment, addr.building, addr.city, addr.county]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(", ");
}

const CheckoutView: React.FC<CheckoutViewProps> = ({
  cart,
  addresses,
  paymentMethods,
  selectedAddressId,
  onSelectAddressId,
  addressDraft,
  onAddressDraftChange,
  deliveryMethod,
  onDeliveryMethodChange,
  paymentMethodType,
  onPaymentMethodTypeChange,
  selectedPaymentMethodId,
  onSelectPaymentMethodId,
  mpesaPhone,
  onMpesaPhoneChange,
  couponCode,
  onCouponCodeChange,
  couponDiscount,
  onApplyCoupon,
  onRemoveCoupon,
  cartSubtotal,
  discountAmount,
  shippingCost,
  serviceFee,
  taxAmount,
  cartTotal,
  submitting,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onSubmitCheckout,
  onBrowseProducts,
  onManageAddresses,
  onManagePayments,
}) => {
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const savedCards = paymentMethods.filter((pm) => pm.type === "card");

  const updateDraftField = <K extends keyof AddressDraft>(
    key: K,
    value: AddressDraft[K]
  ) => {
    onAddressDraftChange({
      ...addressDraft,
      [key]: value,
    });
  };

  if (cart.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-16 sm:py-20 text-center max-w-xl mx-auto">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 text-neutral-700">
          <ShoppingBag className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">
          Your cart is empty
        </h2>
        <p className="mt-2 text-sm text-neutral-600 max-w-sm mx-auto">
          Add raw, traceable honey batches from our catalog to begin a seamless
          checkout.
        </p>
        <div className="mt-7">
          <button
            type="button"
            onClick={onBrowseProducts}
            className="inline-flex items-center justify-center gap-2 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-sm rounded-xl px-5 h-11 shadow-xs transition-all active:scale-[0.99]"
          >
            Browse Catalog
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: 3-Step Checkout Flow */}
      <div className="lg:col-span-7 space-y-5">
        {/* Step 1 — Your Items */}
        <section className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-neutral-100">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-beeyield-green text-xs font-semibold border border-emerald-200/70">
                1
              </span>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                  Your Items
                </h2>
                <p className="text-xs text-neutral-500">
                  {totalItems} {totalItems === 1 ? "item" : "items"} in your bag
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-medium text-neutral-500 hover:text-rose-600 transition-colors"
            >
              Clear cart
            </button>
          </div>

          <ul className="divide-y divide-neutral-100">
            {cart.map((item) => {
              const lineTotal = item.price * item.quantity;
              return (
                <li
                  key={item.id}
                  className="py-4 first:pt-4 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="h-16 w-16 rounded-xl bg-[#FAFAF8] border border-neutral-200/80 overflow-hidden shrink-0 flex items-center justify-center">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="h-5 w-5 text-neutral-400" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-neutral-900 truncate">
                          {item.name}
                        </h3>
                        {item.size && (
                          <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
                            {item.size}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                        KES {item.price.toLocaleString()} each
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 pl-0 sm:pl-2">
                    {/* Quantity Stepper */}
                    <div className="inline-flex items-center rounded-xl border border-neutral-200 bg-[#FAFAF8] p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQuantity(item.id, item.quantity, -1)
                        }
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-white hover:text-neutral-900 transition-colors"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-medium text-neutral-900 tabular-nums select-none">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQuantity(item.id, item.quantity, 1)
                        }
                        aria-label={`Increase quantity of ${item.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-white hover:text-neutral-900 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Line Total & Remove */}
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-neutral-900 tabular-nums min-w-[84px] text-right">
                        KES {lineTotal.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Step 2 — Delivery */}
        <section className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-beeyield-green text-xs font-semibold border border-emerald-200/70">
              2
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                Delivery
              </h2>
              <p className="text-xs text-neutral-500">
                Choose how you would like to receive your order
              </p>
            </div>
          </div>

          {/* Segmented Toggle */}
          <div
            role="radiogroup"
            aria-label="Delivery method"
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl bg-neutral-100/90 p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={deliveryMethod === "delivery"}
              onClick={() => onDeliveryMethodChange("delivery")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all ${
                deliveryMethod === "delivery"
                  ? "bg-white text-neutral-900 shadow-xs"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              <Truck className="h-4 w-4 text-beeyield-green" />
              <span>Home Delivery</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={deliveryMethod === "pickup"}
              onClick={() => onDeliveryMethodChange("pickup")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all ${
                deliveryMethod === "pickup"
                  ? "bg-white text-neutral-900 shadow-xs"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              <Store className="h-4 w-4 text-beeyield-green" />
              <span>Apiary Pickup — Free</span>
            </button>
          </div>

          {deliveryMethod === "delivery" ? (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-neutral-500 uppercase tracking-wider">
                  {addresses.length > 0
                    ? "Saved addresses"
                    : "Quick delivery address"}
                </span>
                <button
                  type="button"
                  onClick={onManageAddresses}
                  className="text-xs font-medium text-beeyield-green hover:text-beeyield-green-dark transition-colors"
                >
                  + Manage
                </button>
              </div>

              {addresses.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {addresses.map((addr) => {
                    const isSelected = selectedAddressId === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => onSelectAddressId(addr.id)}
                        className={`text-left rounded-xl border p-4 transition-all ${
                          isSelected
                            ? "border-beeyield-green bg-emerald-50/40 ring-1 ring-beeyield-green/20"
                            : "border-neutral-200/80 bg-[#FAFAF8] hover:border-neutral-300 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin
                              className={`h-4 w-4 shrink-0 ${
                                isSelected
                                  ? "text-beeyield-green"
                                  : "text-neutral-400"
                              }`}
                            />
                            <span className="text-sm font-semibold text-neutral-900 truncate">
                              {addr.name}
                            </span>
                          </div>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? "border-beeyield-green bg-beeyield-green text-white"
                                : "border-neutral-300 bg-white"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </span>
                        </div>

                        <p className="mt-2 text-xs text-neutral-600 leading-relaxed line-clamp-2">
                          {formatAddressLine(addr)}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-xs text-neutral-500 tabular-nums">
                            {addr.phone}
                          </span>
                          {addr.is_default && (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Default
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-addr-name"
                      className="block text-xs font-medium text-neutral-600"
                    >
                      Full Name
                    </label>
                    <input
                      id="checkout-addr-name"
                      type="text"
                      value={addressDraft.name}
                      onChange={(e) => updateDraftField("name", e.target.value)}
                      placeholder="e.g. Amina Wanjiku"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-addr-phone"
                      className="block text-xs font-medium text-neutral-600"
                    >
                      Phone
                    </label>
                    <input
                      id="checkout-addr-phone"
                      type="tel"
                      value={addressDraft.phone}
                      onChange={(e) =>
                        updateDraftField("phone", e.target.value)
                      }
                      placeholder="07XX XXX XXX"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1.5">
                    <label
                      htmlFor="checkout-addr-street"
                      className="block text-xs font-medium text-neutral-600"
                    >
                      Street Address
                    </label>
                    <input
                      id="checkout-addr-street"
                      type="text"
                      value={addressDraft.street}
                      onChange={(e) =>
                        updateDraftField("street", e.target.value)
                      }
                      placeholder="Road, estate, apartment or landmark"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-addr-city"
                      className="block text-xs font-medium text-neutral-600"
                    >
                      City / Town
                    </label>
                    <input
                      id="checkout-addr-city"
                      type="text"
                      value={addressDraft.city}
                      onChange={(e) => updateDraftField("city", e.target.value)}
                      placeholder="e.g. Nairobi"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-addr-county"
                      className="block text-xs font-medium text-neutral-600"
                    >
                      County
                    </label>
                    <input
                      id="checkout-addr-county"
                      type="text"
                      value={addressDraft.county}
                      onChange={(e) =>
                        updateDraftField("county", e.target.value)
                      }
                      placeholder="e.g. Nairobi County"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/80 p-4 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-beeyield-green border border-emerald-200/60">
                <Store className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-neutral-900">
                  BeeYield Apiary Hub — Free Pickup
                </p>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  No delivery fee applies. We will send you pickup readiness
                  details and your order reference as soon as your jars are
                  packed.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Step 3 — Payment */}
        <section className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-beeyield-green text-xs font-semibold border border-emerald-200/70">
                3
              </span>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                  Payment
                </h2>
                <p className="text-xs text-neutral-500">
                  Select a fast, encrypted payment option
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onManagePayments}
              className="text-xs font-medium text-beeyield-green hover:text-beeyield-green-dark transition-colors"
            >
              Manage
            </button>
          </div>

          {/* 2-Card Payment Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onPaymentMethodTypeChange("mpesa")}
              className={`text-left rounded-xl border p-4 transition-all ${
                paymentMethodType === "mpesa"
                  ? "border-beeyield-green bg-emerald-50/40 ring-1 ring-beeyield-green/20"
                  : "border-neutral-200/80 bg-[#FAFAF8] hover:border-neutral-300 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-neutral-200/80 text-beeyield-green">
                  <Smartphone className="h-4 w-4" />
                </div>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                    paymentMethodType === "mpesa"
                      ? "border-beeyield-green bg-beeyield-green text-white"
                      : "border-neutral-300 bg-white"
                  }`}
                >
                  {paymentMethodType === "mpesa" && (
                    <Check className="h-3 w-3" />
                  )}
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-neutral-900">
                M-Pesa STK Push
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                Instant PIN prompt on your phone
              </p>
            </button>

            <button
              type="button"
              onClick={() => onPaymentMethodTypeChange("card")}
              className={`text-left rounded-xl border p-4 transition-all ${
                paymentMethodType === "card"
                  ? "border-beeyield-green bg-emerald-50/40 ring-1 ring-beeyield-green/20"
                  : "border-neutral-200/80 bg-[#FAFAF8] hover:border-neutral-300 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-neutral-200/80 text-neutral-800">
                  <CreditCard className="h-4 w-4" />
                </div>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                    paymentMethodType === "card"
                      ? "border-beeyield-green bg-beeyield-green text-white"
                      : "border-neutral-300 bg-white"
                  }`}
                >
                  {paymentMethodType === "card" && (
                    <Check className="h-3 w-3" />
                  )}
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-neutral-900">
                Card Payment
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                Visa, Mastercard &amp; Stripe checkout
              </p>
            </button>
          </div>

          {/* Payment Details Panel */}
          {paymentMethodType === "mpesa" ? (
            <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/80 p-4 space-y-2">
              <label
                htmlFor="checkout-mpesa-phone"
                className="block text-xs font-medium text-neutral-700"
              >
                M-Pesa Phone Number
              </label>
              <input
                id="checkout-mpesa-phone"
                type="tel"
                inputMode="tel"
                value={mpesaPhone}
                onChange={(e) => onMpesaPhoneChange(e.target.value)}
                placeholder="07XX XXX XXX"
                className={INPUT_CLASS}
              />
              <p className="text-xs text-neutral-500">
                Keep your phone nearby — you will receive an M-Pesa prompt to
                confirm payment of KES {cartTotal.toLocaleString()}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {savedCards.length > 0 ? (
                <div className="space-y-2.5">
                  <span className="block text-xs font-medium text-neutral-500 uppercase tracking-wider">
                    Saved cards
                  </span>
                  <div className="space-y-2">
                    {savedCards.map((pm) => {
                      const isSelected = selectedPaymentMethodId === pm.id;
                      const expiry = formatCardExpiry(pm);
                      const brandLabel = pm.brand
                        ? pm.brand.charAt(0).toUpperCase() + pm.brand.slice(1)
                        : "Card";

                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => onSelectPaymentMethodId(pm.id)}
                          className={`w-full text-left rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-all ${
                            isSelected
                              ? "border-beeyield-green bg-emerald-50/40 ring-1 ring-beeyield-green/20"
                              : "border-neutral-200/80 bg-[#FAFAF8] hover:border-neutral-300 hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-neutral-200/80 text-neutral-700">
                              <CreditCard className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-neutral-900">
                                  {brandLabel} •••• {pm.last4 || "••••"}
                                </span>
                                {pm.is_default && (
                                  <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                    Default
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-neutral-500 truncate">
                                {[
                                  pm.card_holder_name,
                                  expiry ? `Expires ${expiry}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "Saved card"}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? "border-beeyield-green bg-beeyield-green text-white"
                                : "border-neutral-300 bg-white"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/80 p-4 flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white border border-neutral-200/80 text-neutral-700">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-neutral-900">
                      Stripe Checkout
                    </p>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      You have no saved cards yet. A secure Stripe checkout
                      session will open on the next step to complete your card
                      payment.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Sticky Order Summary */}
      <aside className="lg:col-span-5">
        <div className="lg:sticky lg:top-24 bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-neutral-900">
              Order Summary
            </h2>
            <span className="text-xs text-neutral-500 tabular-nums">
              {totalItems} {totalItems === 1 ? "item" : "items"}
            </span>
          </div>

          {/* Promo Code */}
          <div>
            {couponDiscount ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200/80 px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Tag className="h-4 w-4 shrink-0 text-beeyield-green" />
                  <span className="text-xs font-semibold text-emerald-700 truncate">
                    {couponDiscount.code}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200/70">
                    -{couponDiscount.percent}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRemoveCoupon}
                  aria-label="Remove promo code"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => onCouponCodeChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onApplyCoupon();
                      }
                    }}
                    placeholder="Promo code"
                    aria-label="Promo code"
                    className={`${INPUT_CLASS} pl-10`}
                  />
                </div>
                <button
                  type="button"
                  onClick={onApplyCoupon}
                  disabled={!couponCode.trim()}
                  className="h-11 px-4 bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium text-sm rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  Apply
                </button>
              </div>
            )}
          </div>

          {/* Line-by-Line Totals */}
          <dl className="space-y-3 text-sm border-t border-neutral-100 pt-4">
            <div className="flex items-center justify-between text-neutral-600">
              <dt>Subtotal</dt>
              <dd className="font-medium text-neutral-900 tabular-nums">
                KES {cartSubtotal.toLocaleString()}
              </dd>
            </div>

            {discountAmount > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <dt>
                  Discount
                  {couponDiscount ? ` (${couponDiscount.code})` : ""}
                </dt>
                <dd className="font-medium tabular-nums">
                  -KES {discountAmount.toLocaleString()}
                </dd>
              </div>
            )}

            <div className="flex items-center justify-between text-neutral-600">
              <dt>Delivery</dt>
              <dd
                className={`font-medium tabular-nums ${
                  shippingCost <= 0 ? "text-emerald-700" : "text-neutral-900"
                }`}
              >
                {shippingCost <= 0
                  ? "Free"
                  : `KES ${shippingCost.toLocaleString()}`}
              </dd>
            </div>

            <div className="flex items-center justify-between text-neutral-600">
              <dt>Service Fee (2.5%)</dt>
              <dd className="font-medium text-neutral-900 tabular-nums">
                KES {serviceFee.toLocaleString()}
              </dd>
            </div>

            <div className="flex items-center justify-between text-neutral-600">
              <dt>VAT (16%)</dt>
              <dd className="font-medium text-neutral-900 tabular-nums">
                KES {taxAmount.toLocaleString()}
              </dd>
            </div>

            <div className="flex items-center justify-between border-t border-neutral-200/80 pt-3.5">
              <dt className="text-base font-semibold text-neutral-900">
                Total
              </dt>
              <dd className="text-lg font-semibold text-neutral-900 tabular-nums">
                KES {cartTotal.toLocaleString()}
              </dd>
            </div>
          </dl>

          {/* Primary Checkout CTA */}
          <button
            type="button"
            onClick={onSubmitCheckout}
            disabled={submitting}
            className="w-full h-12 inline-flex items-center justify-center gap-2 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-sm rounded-xl shadow-xs transition-all active:scale-[0.99] disabled:opacity-65 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing Order...</span>
              </>
            ) : (
              <span>Complete Order · KES {cartTotal.toLocaleString()}</span>
            )}
          </button>

          {/* Reassurance Line */}
          <div className="flex items-center justify-center gap-2 text-xs text-neutral-500 pt-0.5">
            <ShieldCheck className="h-4 w-4 text-beeyield-green shrink-0" />
            <span>Encrypted checkout · HoneyTrace QR verified batches</span>
          </div>
        </div>
      </aside>
    </div>
  );
};

export default CheckoutView;
