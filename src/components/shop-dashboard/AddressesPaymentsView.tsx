import React, { useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import ShopCardWidget from "@/components/ShopCardWidget";
import StripeCardForm from "@/components/payments/StripeCardForm";
import type {
  Address,
  AddressDraft,
  PaymentDraft,
  PaymentMethod,
} from "./types";

export interface AddressesViewProps {
  addresses: Address[];
  showForm: boolean;
  editingAddressId: string | null;
  draft: AddressDraft;
  onDraftChange: (d: AddressDraft) => void;
  onStartAdd: () => void;
  onStartEdit: (addr: Address) => void;
  onCancelForm: () => void;
  onSaveAddress: () => Promise<void>;
  onDeleteAddress: (addr: Address) => void;
  saving?: boolean;
}

export interface PaymentsViewProps {
  paymentMethods: PaymentMethod[];
  showForm: boolean;
  formType: "card" | "mpesa";
  draft: PaymentDraft;
  onFormTypeChange: (t: "card" | "mpesa") => void;
  onDraftChange: (d: PaymentDraft) => void;
  onToggleForm: (open: boolean) => void;
  onSaveMpesa: () => Promise<void>;
  onStripeCardSaved: (pm: {
    id: string;
    paymentMethodId?: string;
    last4?: string;
    brand?: string;
    exp_month?: number;
    exp_year?: number;
    cardholderName?: string;
  }) => Promise<void>;
  onSetDefault: (pm: PaymentMethod) => Promise<void>;
  onDeletePayment: (pm: PaymentMethod) => void;
}

const INPUT_CLASS =
  "w-full h-11 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all";

const PRIMARY_BTN_CLASS =
  "bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold rounded-xl shadow-xs transition-all active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none";

const SECONDARY_BTN_CLASS =
  "bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium rounded-xl transition-colors disabled:opacity-50 disabled:pointer-events-none";

const DANGER_BTN_CLASS =
  "text-rose-600 hover:bg-rose-50 border border-rose-200/80 rounded-xl font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none";

function formatAddressLines(addr: Address): {
  line1: string;
  line2: string | null;
  region: string;
} {
  const unitParts = [
    addr.apartment ? `Apt ${addr.apartment}` : "",
    addr.building || "",
    addr.floor ? `Floor ${addr.floor}` : "",
  ].filter(Boolean);

  const regionParts = [addr.city, addr.county, addr.postal_code].filter(Boolean);

  return {
    line1: addr.street || "Street address not provided",
    line2: unitParts.length > 0 ? unitParts.join(", ") : null,
    region: regionParts.join(", "),
  };
}

export const AddressesView: React.FC<AddressesViewProps> = ({
  addresses,
  showForm,
  editingAddressId,
  draft,
  onDraftChange,
  onStartAdd,
  onStartEdit,
  onCancelForm,
  onSaveAddress,
  onDeleteAddress,
  saving = false,
}) => {
  const updateField = <K extends keyof AddressDraft>(
    key: K,
    value: AddressDraft[K],
  ) => {
    onDraftChange({ ...draft, [key]: value });
  };

  const canSubmit =
    Boolean(draft.name.trim()) &&
    Boolean(draft.phone.trim()) &&
    Boolean(draft.street.trim()) &&
    Boolean(draft.city.trim()) &&
    Boolean(draft.county.trim());

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit || saving) return;
    void onSaveAddress();
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl text-neutral-900 font-semibold tracking-tight">
            Saved Addresses
          </h2>
          <p className="text-neutral-600 text-sm">
            Manage delivery locations for seamless, one-tap checkout.
          </p>
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={onStartAdd}
            className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-4 h-10 text-sm shrink-0`}
          >
            <Plus className="w-4 h-4" />
            <span>Add Address</span>
          </button>
        )}
      </div>

      {/* Add / Edit Form Card */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-neutral-100">
            <div>
              <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
                {editingAddressId ? "Edit Delivery Address" : "Add Delivery Address"}
              </h3>
              <p className="text-neutral-500 text-xs mt-0.5">
                Enter accurate recipient and location details for smooth delivery.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelForm}
              disabled={saving}
              aria-label="Close address form"
              className="p-2 rounded-xl text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="addr-name"
                className="block text-xs font-medium text-neutral-700"
              >
                Recipient Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="addr-name"
                type="text"
                required
                value={draft.name}
                onChange={(e) => updateField("name", e.target.value)}
                placeholder="e.g. Amina Wanjiku"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-phone"
                className="block text-xs font-medium text-neutral-700"
              >
                Phone Number <span className="text-rose-500">*</span>
              </label>
              <input
                id="addr-phone"
                type="tel"
                required
                value={draft.phone}
                onChange={(e) => updateField("phone", e.target.value)}
                placeholder="e.g. +254 712 345 678"
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="addr-street"
                className="block text-xs font-medium text-neutral-700"
              >
                Street Address <span className="text-rose-500">*</span>
              </label>
              <input
                id="addr-street"
                type="text"
                required
                value={draft.street}
                onChange={(e) => updateField("street", e.target.value)}
                placeholder="Street name, estate, or landmark"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-apartment"
                className="block text-xs font-medium text-neutral-700"
              >
                Apartment / Suite
              </label>
              <input
                id="addr-apartment"
                type="text"
                value={draft.apartment}
                onChange={(e) => updateField("apartment", e.target.value)}
                placeholder="e.g. Unit 4B"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-building"
                className="block text-xs font-medium text-neutral-700"
              >
                Building / Complex
              </label>
              <input
                id="addr-building"
                type="text"
                value={draft.building}
                onChange={(e) => updateField("building", e.target.value)}
                placeholder="e.g. Westlands Plaza"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-city"
                className="block text-xs font-medium text-neutral-700"
              >
                City / Town <span className="text-rose-500">*</span>
              </label>
              <input
                id="addr-city"
                type="text"
                required
                value={draft.city}
                onChange={(e) => updateField("city", e.target.value)}
                placeholder="e.g. Nairobi"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-county"
                className="block text-xs font-medium text-neutral-700"
              >
                County <span className="text-rose-500">*</span>
              </label>
              <input
                id="addr-county"
                type="text"
                required
                value={draft.county}
                onChange={(e) => updateField("county", e.target.value)}
                placeholder="e.g. Nairobi County"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-postal"
                className="block text-xs font-medium text-neutral-700"
              >
                Postal Code
              </label>
              <input
                id="addr-postal"
                type="text"
                value={draft.postal_code}
                onChange={(e) => updateField("postal_code", e.target.value)}
                placeholder="e.g. 00100"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="addr-floor"
                className="block text-xs font-medium text-neutral-700"
              >
                Floor (Optional)
              </label>
              <input
                id="addr-floor"
                type="text"
                value={draft.floor}
                onChange={(e) => updateField("floor", e.target.value)}
                placeholder="e.g. 3rd Floor"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAFAF8] border border-neutral-200/70 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.is_default}
              onChange={(e) => updateField("is_default", e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-beeyield-green focus:ring-beeyield-green/30"
            />
            <div>
              <span className="block text-sm font-medium text-neutral-900">
                Set as default delivery address
              </span>
              <span className="block text-xs text-neutral-500">
                Pre-selected automatically whenever you check out.
              </span>
            </div>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancelForm}
              disabled={saving}
              className={`${SECONDARY_BTN_CLASS} px-4 h-10 text-sm`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit || saving}
              className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-5 h-10 text-sm`}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {editingAddressId ? "Save Changes" : "Save Address"}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Address Cards Grid */}
      {addresses.length === 0 ? (
        !showForm && (
          <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 flex items-center justify-center mx-auto text-neutral-500">
              <MapPin className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
                No saved addresses yet
              </h3>
              <p className="text-neutral-600 text-sm">
                Add your home, office, or apiary delivery address so you can check out in seconds.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartAdd}
              className={`${PRIMARY_BTN_CLASS} inline-flex items-center gap-2 px-4 h-10 text-sm`}
            >
              <Plus className="w-4 h-4" />
              <span>Add Address</span>
            </button>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const formatted = formatAddressLines(addr);
            return (
              <div
                key={addr.id}
                className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 flex flex-col justify-between gap-4 hover:border-neutral-300/80 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-beeyield-green shrink-0">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-neutral-900 truncate">
                          {addr.name}
                        </h3>
                        <p className="text-xs text-neutral-500 flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3 h-3 text-neutral-400 shrink-0" />
                          <span className="truncate">{addr.phone || "No phone listed"}</span>
                        </p>
                      </div>
                    </div>

                    {addr.is_default && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Default
                      </span>
                    )}
                  </div>

                  <div className="pl-12 space-y-1 text-sm text-neutral-600 leading-relaxed">
                    <p className="text-neutral-800">{formatted.line1}</p>
                    {formatted.line2 && <p>{formatted.line2}</p>}
                    {formatted.region && (
                      <p className="text-neutral-500 text-xs">{formatted.region}</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onStartEdit(addr)}
                    className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-1.5 px-3 h-9 text-xs`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAddress(addr)}
                    className={`${DANGER_BTN_CLASS} inline-flex items-center gap-1.5 px-3 h-9 text-xs`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

function getPaymentExpiry(pm: PaymentMethod): string | null {
  if (pm.expiry && pm.expiry.trim()) return pm.expiry.trim();
  if (pm.expiry_month && pm.expiry_year) {
    return `${String(pm.expiry_month).padStart(2, "0")}/${String(pm.expiry_year).slice(-2)}`;
  }
  return null;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  paymentMethods,
  showForm,
  formType,
  draft,
  onFormTypeChange,
  onDraftChange,
  onToggleForm,
  onSaveMpesa,
  onStripeCardSaved,
  onSetDefault,
  onDeletePayment,
}) => {
  const [savingMpesa, setSavingMpesa] = useState(false);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);

  const handleMpesaSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draft.phone.trim() || savingMpesa) return;
    setSavingMpesa(true);
    try {
      await onSaveMpesa();
    } finally {
      setSavingMpesa(false);
    }
  };

  const handleSetDefaultClick = async (pm: PaymentMethod) => {
    if (settingDefaultId) return;
    setSettingDefaultId(pm.id);
    try {
      await onSetDefault(pm);
    } finally {
      setSettingDefaultId(null);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl text-neutral-900 font-semibold tracking-tight">
            Payment Methods
          </h2>
          <p className="text-neutral-600 text-sm">
            Manage your BeeYield wallet, saved M-Pesa numbers, and Stripe cards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleForm(!showForm)}
          className={
            showForm
              ? `${SECONDARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-4 h-10 text-sm shrink-0`
              : `${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-4 h-10 text-sm shrink-0`
          }
        >
          {showForm ? (
            <>
              <X className="w-4 h-4" />
              <span>Close Panel</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Add Payment Method</span>
            </>
          )}
        </button>
      </div>

      {/* Collapsible Add Payment Method Panel */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100">
            <div>
              <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
                Add Payment Method
              </h3>
              <p className="text-neutral-500 text-xs mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-beeyield-green" />
                <span>Cards are securely tokenized by Stripe; full card numbers are never stored.</span>
              </p>
            </div>

            {/* Segmented Toggle */}
            <div className="inline-flex p-1 rounded-xl bg-neutral-100/90 border border-neutral-200/60 self-start">
              <button
                type="button"
                onClick={() => onFormTypeChange("card")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  formType === "card"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Card (Stripe)</span>
              </button>
              <button
                type="button"
                onClick={() => onFormTypeChange("mpesa")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  formType === "mpesa"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>M-Pesa Number</span>
              </button>
            </div>
          </div>

          {formType === "card" ? (
            <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/70 p-4 sm:p-5">
              <StripeCardForm
                mode="save"
                onSwitchToMpesa={() => onFormTypeChange("mpesa")}
                onSuccess={(pm) => {
                  void onStripeCardSaved(pm);
                }}
              />
            </div>
          ) : (
            <form onSubmit={handleMpesaSubmit} className="space-y-4">
              <div className="max-w-md space-y-1.5">
                <label
                  htmlFor="mpesa-phone"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Safaricom M-Pesa Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  id="mpesa-phone"
                  type="tel"
                  required
                  value={draft.phone}
                  onChange={(e) =>
                    onDraftChange({ ...draft, type: "mpesa", phone: e.target.value })
                  }
                  placeholder="e.g. 0712 345 678 or 254712345678"
                  className={INPUT_CLASS}
                />
                <p className="text-xs text-neutral-500">
                  Used to pre-fill STK Push prompts when paying with M-Pesa.
                </p>
              </div>

              <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAFAF8] border border-neutral-200/70 cursor-pointer select-none max-w-md">
                <input
                  type="checkbox"
                  checked={draft.is_default}
                  onChange={(e) =>
                    onDraftChange({ ...draft, is_default: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-neutral-300 text-beeyield-green focus:ring-beeyield-green/30"
                />
                <span className="text-sm font-medium text-neutral-800">
                  Set as default payment method
                </span>
              </label>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onToggleForm(false)}
                  disabled={savingMpesa}
                  className={`${SECONDARY_BTN_CLASS} px-4 h-10 text-sm`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!draft.phone.trim() || savingMpesa}
                  className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-5 h-10 text-sm`}
                >
                  {savingMpesa && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save M-Pesa Number</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ShopCardWidget Container */}
      <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-4 sm:p-5">
        <ShopCardWidget
          onAddCardClick={() => {
            onFormTypeChange("card");
            onToggleForm(true);
          }}
          className="border-neutral-200/80 shadow-none"
        />
      </div>

      {/* Saved Payment Methods List */}
      <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
              Saved Payment Methods
            </h3>
            <p className="text-neutral-500 text-xs mt-0.5">
              Choose your preferred default method for checkout.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700">
            {paymentMethods.length} saved
          </span>
        </div>

        {paymentMethods.length === 0 ? (
          <div className="p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 flex items-center justify-center mx-auto text-neutral-500">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <p className="text-sm font-semibold text-neutral-900">
                No payment methods saved yet
              </p>
              <p className="text-xs text-neutral-500">
                Save an M-Pesa number or tokenized card to speed up future orders.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onFormTypeChange("mpesa");
                  onToggleForm(true);
                }}
                className={`${PRIMARY_BTN_CLASS} inline-flex items-center gap-1.5 px-4 h-9 text-xs`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Add M-Pesa</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onFormTypeChange("card");
                  onToggleForm(true);
                }}
                className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-1.5 px-4 h-9 text-xs`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Add Card</span>
              </button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {paymentMethods.map((pm) => {
              const isMpesa = pm.type === "mpesa";
              const expiry = getPaymentExpiry(pm);
              const primaryLabel = isMpesa
                ? pm.phone
                  ? `M-Pesa · +${pm.phone}`
                  : `M-Pesa${pm.last4 ? ` •••• ${pm.last4}` : ""}`
                : `${pm.brand || pm.provider || "Card"}${pm.last4 ? ` •••• ${pm.last4}` : ""}`;
              const secondaryParts = isMpesa
                ? [pm.provider || "Safaricom M-Pesa"]
                : [
                    pm.card_holder_name || "",
                    expiry ? `Expires ${expiry}` : "",
                  ].filter(Boolean);

              return (
                <li
                  key={pm.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFAF8]/80 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isMpesa
                          ? "bg-emerald-50 text-beeyield-green border-emerald-200/70"
                          : "bg-neutral-50 text-neutral-700 border-neutral-200/80"
                      }`}
                    >
                      {isMpesa ? (
                        <Smartphone className="w-4 h-4" />
                      ) : (
                        <CreditCard className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-neutral-900 truncate">
                          {primaryLabel}
                        </span>
                        {pm.is_default && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                            <CheckCircle2 className="w-3 h-3" />
                            Default
                          </span>
                        )}
                      </div>
                      {secondaryParts.length > 0 && (
                        <p className="text-xs text-neutral-500 mt-0.5 truncate">
                          {secondaryParts.join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:shrink-0 justify-end">
                    {!pm.is_default && (
                      <button
                        type="button"
                        onClick={() => void handleSetDefaultClick(pm)}
                        disabled={settingDefaultId === pm.id}
                        className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-1.5 px-3 h-9 text-xs`}
                      >
                        {settingDefaultId === pm.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-beeyield-green" />
                        )}
                        <span>Set Default</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePayment(pm)}
                      className={`${DANGER_BTN_CLASS} inline-flex items-center gap-1.5 px-3 h-9 text-xs`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
