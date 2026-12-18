import React, { useState, useEffect, useCallback } from "react";
import {
  CreditCard,
  Plus,
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  CheckCircle2,
  Trash2,
  Wallet,
  User,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  ShopCard,
  getShopCards,
  toggleFreezeShopCard,
  setDefaultShopCard,
  deleteShopCard,
} from "@/services/shopCardService";
import * as shopService from "@/services/shopService";
import { supabaseShop } from "@/lib/supabase";
import { useShopAuth } from "@/hooks/use-shop-auth";

export interface ShopCardWidgetProps {
  onCardSelect?: (card: ShopCard) => void;
  onAddCardClick?: () => void;
  className?: string;
  compact?: boolean;
}

interface WalletState {
  balanceKes: number;
  currency: string;
  accountReference: string | null;
}

export default function ShopCardWidget({
  onCardSelect,
  onAddCardClick,
  className = "",
  compact = false,
}: ShopCardWidgetProps) {
  const { shopUser, isShopAuthenticated } = useShopAuth();
  const [cards, setCards] = useState<ShopCard[]>([]);
  const [selectedCardIndex, setSelectedCardIndex] = useState(0);
  const [wallet, setWallet] = useState<WalletState>({
    balanceKes: 0,
    currency: "KES",
    accountReference: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  const loadWalletAndCards = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Load tokenized saved cards (shop_cards + payment_methods)
      const [vaultCards, paymentMethods] = await Promise.all([
        getShopCards(shopUser?.id).catch(() => []),
        shopService.getPaymentMethods().catch(() => []),
      ]);

      const cardMap = new Map<string, ShopCard>();
      vaultCards.forEach((c) => cardMap.set(c.id, c));
      paymentMethods
        .filter((pm) => pm.type === "card" && pm.last4)
        .forEach((pm) => {
          const cleanLast4 = String(pm.last4 || "").replace(/\D/g, "").slice(-4);
          if (cleanLast4.length !== 4) return;
          if (!cardMap.has(pm.id)) {
            cardMap.set(pm.id, {
              id: pm.id,
              type: "card",
              provider: pm.provider || pm.brand || "Card",
              brand: pm.brand || pm.provider || "Card",
              last4: cleanLast4,
              cardNumberMasked: `•••• •••• •••• ${cleanLast4}`,
              card_holder_name: pm.card_holder_name || "",
              expiry:
                pm.expiry ||
                (pm.expiry_month && pm.expiry_year
                  ? `${String(pm.expiry_month).padStart(2, "0")}/${String(pm.expiry_year).slice(-2)}`
                  : ""),
              expiry_month: pm.expiry_month,
              expiry_year: pm.expiry_year,
              stripe_payment_method_id: pm.stripe_payment_method_id,
              is_default: Boolean(pm.is_default),
              status: pm.status === "frozen" ? "frozen" : "active",
              created_at: pm.created_at,
              backend_source: "supabase_shop",
            });
          }
        });

      const mergedCards = Array.from(cardMap.values()).sort((a, b) => {
        if (a.is_default && !b.is_default) return -1;
        if (!a.is_default && b.is_default) return 1;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });

      setCards(mergedCards);
      setSelectedCardIndex((prev) => (mergedCards.length > 0 && prev >= mergedCards.length ? 0 : prev));

      // 2. Load real buyer wallet balance (read-only)
      let nextWallet: WalletState = { balanceKes: 0, currency: "KES", accountReference: null };
      const getWalletFn = (shopService as Record<string, unknown>).getWallet as
        | (() => Promise<any>)
        | undefined;

      if (typeof getWalletFn === "function") {
        const walletData = await getWalletFn().catch(() => null);
        if (walletData && typeof walletData === "object") {
          const bal = Number(walletData.balance_kes ?? walletData.balance ?? 0);
          nextWallet = {
            balanceKes: Number.isFinite(bal) ? bal : 0,
            currency: String(walletData.currency || "KES"),
            accountReference: walletData.account_reference ? String(walletData.account_reference) : null,
          };
        } else if (typeof walletData === "number" && Number.isFinite(walletData)) {
          nextWallet.balanceKes = walletData;
        }
      } else if (supabaseShop && shopUser?.id) {
        const { data: walletRow } = await (supabaseShop as any)
          .from("wallets")
          .select("balance, currency, account_reference")
          .eq("user_id", shopUser.id)
          .maybeSingle();
        if (walletRow) {
          const bal = Number(walletRow.balance ?? 0);
          nextWallet = {
            balanceKes: Number.isFinite(bal) ? bal : 0,
            currency: String(walletRow.currency || "KES"),
            accountReference: walletRow.account_reference ? String(walletRow.account_reference) : null,
          };
        }
      }
      setWallet(nextWallet);
    } catch {
      toast.error("Could not load buyer wallet and saved cards");
    } finally {
      setIsLoading(false);
    }
  }, [shopUser?.id]);

  useEffect(() => {
    void loadWalletAndCards();
  }, [loadWalletAndCards]);

  const activeCard: ShopCard | undefined = cards[selectedCardIndex] || cards[0];

  const handleToggleFreeze = async () => {
    if (!activeCard) return;
    setIsProcessingAction(true);
    try {
      const updated = await toggleFreezeShopCard(activeCard.id);
      if (updated) {
        toast.info(
          updated.status === "frozen"
            ? `Card •••• ${activeCard.last4} has been frozen.`
            : `Card •••• ${activeCard.last4} is now active.`
        );
        await loadWalletAndCards();
      }
    } catch {
      toast.error("Failed to update card status");
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleSetDefault = async () => {
    if (!activeCard || activeCard.is_default) return;
    setIsProcessingAction(true);
    try {
      await setDefaultShopCard(activeCard.id);
      toast.success("Default saved card updated");
      await loadWalletAndCards();
    } catch {
      toast.error("Failed to set default card");
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleDeleteCard = async () => {
    if (!activeCard) return;
    if (!window.confirm(`Remove card ending in •••• ${activeCard.last4}?`)) return;

    setIsProcessingAction(true);
    try {
      await deleteShopCard(activeCard.id);
      await shopService.deletePaymentMethod(activeCard.id).catch(() => {});
      toast.success("Saved card removed");
      setSelectedCardIndex(0);
      await loadWalletAndCards();
    } catch {
      toast.error("Failed to remove saved card");
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleAddCardRedirect = () => {
    if (onAddCardClick) {
      onAddCardClick();
    } else {
      toast.info("Use the Payments tab to save a tokenized card via Stripe.");
    }
  };

  return (
    <div
      className={`rounded-2xl border border-emerald-500/30 bg-card/95 backdrop-blur-md shadow-lg overflow-hidden transition-all ${className}`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 border-b border-border/60 bg-gradient-to-r from-emerald-950/20 via-card to-card">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-honey/20 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shadow-inner">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-foreground">
                BeeYield Buyer Account &amp; Wallet Overview
              </h3>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500" /> Tokenized
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isShopAuthenticated && shopUser
                ? `${shopUser.full_name}${shopUser.email ? ` · ${shopUser.email}` : ""}`
                : "Sign in to sync your buyer wallet and Stripe-tokenized payment methods"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAddCardRedirect}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Card via Stripe
          </button>
          <button
            type="button"
            onClick={() => void loadWalletAndCards()}
            disabled={isLoading}
            className="p-1.5 rounded-xl border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Refresh wallet & saved cards"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-emerald-500" : ""}`} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-4 sm:p-5">
        <div className={`grid ${compact ? "gap-4" : "lg:grid-cols-12 gap-5 items-start"}`}>
          {/* TOKENIZED SAVED CARD PREVIEW (Col 1-7) */}
          <div className={compact ? "" : "lg:col-span-7"}>
            {activeCard ? (
              <div
                className={`relative overflow-hidden rounded-2xl p-5 sm:p-6 text-white shadow-xl transition-all border ${
                  activeCard.status === "frozen"
                    ? "bg-gradient-to-tr from-slate-900 via-gray-900 to-slate-950 border-amber-500/40 opacity-90"
                    : "bg-gradient-to-tr from-slate-950 via-indigo-950 to-slate-900 border-indigo-500/40"
                }`}
              >
                <div className="absolute -top-14 -right-14 w-44 h-44 bg-honey/15 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-14 -left-14 w-44 h-44 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />

                {/* Top Row: Brand & Status */}
                <div className="relative z-10 flex items-center justify-between pb-5">
                  <div className="flex items-center gap-2.5">
                    <CreditCard className="w-5 h-5 text-emerald-400" />
                    <span className="text-xs font-mono tracking-wide uppercase font-bold text-emerald-400">
                      {activeCard.brand}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeCard.is_default && (
                      <span className="px-2 py-0.5 rounded-full bg-honey/20 border border-honey/40 text-[11px] font-bold text-honey">
                        DEFAULT
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${
                        activeCard.status === "frozen"
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      }`}
                    >
                      ● {activeCard.status}
                    </span>
                  </div>
                </div>

                {/* Masked Last4 Display (PCI-DSS compliant: never displays full PAN) */}
                <div className="relative z-10 py-2">
                  <div className="font-mono text-lg sm:text-2xl font-bold tracking-wide text-slate-100 drop-shadow">
                    •••• •••• •••• {activeCard.last4}
                  </div>
                </div>

                {/* Cardholder & Expiry Row */}
                <div className="relative z-10 flex items-end justify-between pt-3 text-xs border-t border-white/10">
                  <div>
                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">Cardholder</span>
                    <span className="font-bold tracking-wide uppercase truncate max-w-[200px] block text-slate-200">
                      {activeCard.card_holder_name || shopUser?.full_name || "—"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">Expires</span>
                    <span className="font-mono font-bold text-slate-200">
                      {activeCard.expiry || "—"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">Network</span>
                    <span className="font-bold text-emerald-400">{activeCard.brand}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center border border-dashed border-border rounded-2xl bg-card/60 space-y-2.5">
                <CreditCard className="w-8 h-8 text-muted-foreground mx-auto mb-1 opacity-50" />
                <p className="text-sm font-semibold text-foreground">No saved cards on file</p>
                <p className="text-xs text-muted-foreground">
                  Save a card securely through Stripe tokenization in the Payments tab.
                </p>
                <button
                  type="button"
                  onClick={handleAddCardRedirect}
                  className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Go to Stripe Payments
                </button>
              </div>
            )}

            {/* Saved Card Switcher */}
            {cards.length > 1 && (
              <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1 custom-scroll">
                {cards.map((card, idx) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setSelectedCardIndex(idx);
                      onCardSelect?.(card);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      selectedCardIndex === idx
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                        : "border-border bg-card/60 hover:bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {card.brand} •••• {card.last4}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* BUYER ACCOUNT & READ-ONLY WALLET BALANCE (Col 8-12) */}
          <div className={`${compact ? "" : "lg:col-span-5"} space-y-4`}>
            <div className="p-4 rounded-xl border border-border bg-gradient-to-br from-card to-emerald-950/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-honey" /> Buyer Wallet Balance
                </span>
                <span className="text-xs font-mono text-muted-foreground font-semibold">READ-ONLY</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-display font-bold text-foreground">
                  {wallet.currency} {wallet.balanceKes.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground font-semibold">Verified</span>
              </div>
              {wallet.accountReference && (
                <p className="text-[11px] font-mono text-muted-foreground">
                  Wallet Ref: <span className="text-foreground font-semibold">{wallet.accountReference}</span>
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Wallet credits are read-only and update only via settled M-Pesa C2B or Stripe transactions.
              </p>
            </div>

            {/* Buyer Account Status */}
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="truncate">
                  <p className="font-bold text-foreground truncate">
                    {shopUser?.full_name || "Guest Buyer"}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {shopUser?.role === "wholesale" ? "Wholesale Partner" : isShopAuthenticated ? "Retail Customer" : "Not signed in"}
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                {cards.length} Saved Card{cards.length === 1 ? "" : "s"}
              </span>
            </div>

            {/* Card Controls (only when a saved tokenized card exists) */}
            {activeCard && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleToggleFreeze}
                  disabled={isProcessingAction}
                  className={`p-2.5 rounded-xl font-bold border flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                    activeCard.status === "frozen"
                      ? "bg-amber-500/10 text-amber-500 border-amber-500/20 hover:bg-amber-500/20"
                      : "bg-muted/40 text-foreground border-border hover:bg-muted"
                  }`}
                >
                  {activeCard.status === "frozen" ? (
                    <>
                      <Unlock className="w-4 h-4 text-amber-500" />
                      <span>Unfreeze</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4 text-muted-foreground" />
                      <span>Freeze Card</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDeleteCard}
                  disabled={isProcessingAction}
                  className="p-2.5 rounded-xl border border-rose-500/20 text-rose-500 hover:bg-rose-500/10 font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>

                {!activeCard.is_default && (
                  <button
                    type="button"
                    onClick={handleSetDefault}
                    disabled={isProcessingAction}
                    className="col-span-2 p-2 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-muted font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Set as Default Checkout Card</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
