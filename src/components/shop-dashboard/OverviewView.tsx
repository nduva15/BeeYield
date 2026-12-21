import type { FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Heart,
  Loader2,
  LogIn,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  Wallet,
} from "lucide-react";
import ShopCardWidget from "@/components/ShopCardWidget";
import { isOrderPaid } from "@/services/shopService";
import {
  formatSafeDate,
  getOrderStatusStyle,
  type Order,
  type Product,
  type ShopTabType,
} from "./types";

export interface OverviewViewProps {
  customerName: string;
  isAuthenticated: boolean;
  orders: Order[];
  paidOrdersCount: number;
  activeOrdersCount: number;
  totalSpentKes: number;
  wishlistCount: number;
  products: Product[];
  quickTrackQuery: string;
  quickTrackError: string | null;
  isLoadingTracking: boolean;
  onQuickTrackQueryChange: (val: string) => void;
  onQuickTrackSubmit: () => void;
  onNavigateTab: (tab: ShopTabType) => void;
  onOpenCeba: (prompt?: string) => void;
  onOpenTracking: (order: Order) => void;
  onAddToCart: (product: Product, variantIndex?: number) => void;
  onOpenSignIn: () => void;
}

function formatStatusLabel(status?: string): string {
  const normalized = (status || "pending").replace(/[_-]+/g, " ").trim();
  return normalized.replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatOrderNumber(orderNumber?: string, fallbackId?: string): string {
  const raw = (orderNumber || fallbackId || "").trim();
  if (!raw) return "#ORDER";
  return raw.startsWith("#") ? raw : `#${raw}`;
}

function getProductSummary(product: Product): {
  startingPrice: number;
  defaultVariantIndex: number;
  defaultVariantSize: string | null;
  isSoldOut: boolean;
} {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length === 0) {
    return {
      startingPrice: 0,
      defaultVariantIndex: 0,
      defaultVariantSize: null,
      isSoldOut: false,
    };
  }

  const availableEntries = variants
    .map((variant, index) => ({ variant, index }))
    .filter(({ variant }) => variant.is_available && variant.stock_quantity > 0);

  const isSoldOut = availableEntries.length === 0;
  const pool = isSoldOut
    ? variants.map((variant, index) => ({ variant, index }))
    : availableEntries;

  let best = pool[0];
  for (const entry of pool) {
    if (entry.variant.price_kes > 0 && (best.variant.price_kes <= 0 || entry.variant.price_kes < best.variant.price_kes)) {
      best = entry;
    }
  }

  return {
    startingPrice: best.variant.price_kes,
    defaultVariantIndex: best.index,
    defaultVariantSize: best.variant.size || null,
    isSoldOut,
  };
}

export default function OverviewView({
  customerName,
  isAuthenticated,
  orders,
  paidOrdersCount,
  activeOrdersCount,
  totalSpentKes,
  wishlistCount,
  products,
  quickTrackQuery,
  quickTrackError,
  isLoadingTracking,
  onQuickTrackQueryChange,
  onQuickTrackSubmit,
  onNavigateTab,
  onOpenCeba,
  onOpenTracking,
  onAddToCart,
  onOpenSignIn,
}: OverviewViewProps) {
  const firstName = customerName.trim().split(/\s+/)[0] || "there";
  const recentOrders = orders.slice(0, 4);
  const featuredProducts = products
    .filter((product) => product.is_active !== false)
    .slice(0, 3);

  const handleTrackSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onQuickTrackSubmit();
  };

  const kpiCards = [
    {
      label: "Total Orders",
      value: orders.length.toLocaleString(),
      caption: `${paidOrdersCount} paid`,
      icon: Package,
      iconBg: "bg-emerald-50 text-beeyield-green",
      tab: "orders" as ShopTabType,
    },
    {
      label: "Active Deliveries",
      value: activeOrdersCount.toLocaleString(),
      caption: activeOrdersCount === 1 ? "1 order in transit" : "In progress",
      icon: Truck,
      iconBg: "bg-sky-50 text-sky-700",
      tab: "orders" as ShopTabType,
    },
    {
      label: "Total Spent",
      value: `KES ${totalSpentKes.toLocaleString()}`,
      caption: "Settled orders",
      icon: Wallet,
      iconBg: "bg-amber-50 text-amber-700",
      tab: "orders" as ShopTabType,
    },
    {
      label: "Saved Wishlist",
      value: wishlistCount.toLocaleString(),
      caption: wishlistCount === 1 ? "1 saved item" : "Saved favorites",
      icon: Heart,
      iconBg: "bg-rose-50 text-rose-600",
      tab: "wishlist" as ShopTabType,
    },
  ];

  const quickActions = [
    {
      title: "Browse Products",
      subtitle: "Raw honey & hive gear",
      icon: ShoppingBag,
      iconBg: "bg-emerald-50 text-beeyield-green",
      onClick: () => onNavigateTab("products"),
    },
    {
      title: "Manage Addresses",
      subtitle: "Delivery locations",
      icon: MapPin,
      iconBg: "bg-neutral-100 text-neutral-700",
      onClick: () => onNavigateTab("addresses"),
    },
    {
      title: "Payment Methods",
      subtitle: "M-Pesa & saved cards",
      icon: CreditCard,
      iconBg: "bg-amber-50 text-amber-700",
      onClick: () => onNavigateTab("payments"),
    },
    {
      title: "Ask CEBA AI",
      subtitle: "Order & honey help",
      icon: Sparkles,
      iconBg: "bg-emerald-50 text-emerald-700",
      onClick: () => onOpenCeba(),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Clean Welcome & Inline Order Tracker */}
      <section className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            {!isAuthenticated && (
              <div className="pb-1">
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#FAFAF8] hover:bg-neutral-100 px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-beeyield-green" />
                  <span>Sign in to sync orders</span>
                </button>
              </div>
            )}
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              Welcome back, {firstName}
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Track active deliveries, review your orders, and reorder pure Kenyan honey from one place.
            </p>
          </div>

          <form onSubmit={handleTrackSubmit} className="w-full lg:max-w-md space-y-2">
            <label
              htmlFor="overview-quick-track"
              className="block text-xs font-medium text-neutral-500"
            >
              Quick order tracking
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="overview-quick-track"
                  type="text"
                  value={quickTrackQuery}
                  onChange={(event) => onQuickTrackQueryChange(event.target.value)}
                  placeholder="Enter order number (e.g. BY-1042)"
                  className="w-full h-11 rounded-xl border border-neutral-200 bg-white pl-10 pr-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingTracking}
                className="h-11 px-5 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-sm rounded-xl shadow-xs transition-all active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              >
                {isLoadingTracking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Tracking</span>
                  </>
                ) : (
                  <span>Track</span>
                )}
              </button>
            </div>
            {quickTrackError && (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{quickTrackError}</span>
              </p>
            )}
          </form>
        </div>
      </section>

      {/* 2. Four Crisp KPI Metric Cards */}
      <section aria-label="Account metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className="group bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 text-left hover:border-neutral-300 hover:shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-beeyield-green/20"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <span
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center ${card.iconBg}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-beeyield-green transition-colors" />
              </div>
              <p className="text-xs font-medium text-neutral-500">{card.label}</p>
              <p className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 truncate">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-neutral-500 truncate">{card.caption}</p>
            </button>
          );
        })}
      </section>

      {/* 3. Four Quick Action Cards */}
      <section aria-label="Quick actions" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.title}
              type="button"
              onClick={action.onClick}
              className="group bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-4 text-left hover:border-beeyield-green/40 hover:bg-[#FAFAF8] transition-all cursor-pointer flex items-center gap-3.5 focus:outline-none focus:ring-2 focus:ring-beeyield-green/20"
            >
              <span
                className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${action.iconBg}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-neutral-900 group-hover:text-beeyield-green transition-colors truncate">
                  {action.title}
                </p>
                <p className="text-xs text-neutral-500 truncate">{action.subtitle}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* 4. Two-Column Main Row: Recent Orders + BeeYield Wallet & Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recent Orders */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-neutral-100">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                Recent Orders
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {orders.length > 0
                  ? `Showing ${recentOrders.length} of ${orders.length} order${orders.length === 1 ? "" : "s"}`
                  : "Your latest purchases will appear here"}
              </p>
            </div>
            {orders.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab("orders")}
                className="inline-flex items-center gap-1 text-xs font-medium text-beeyield-green hover:text-beeyield-green-dark transition-colors cursor-pointer shrink-0"
              >
                <span>View all orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recentOrders.length > 0 ? (
            <div className="divide-y divide-neutral-100">
              {recentOrders.map((order) => {
                const paid = isOrderPaid(order);
                const isCancelled = (order.status || "").toLowerCase() === "cancelled";
                const totalAmount = Number(order.total_kes ?? order.total_amount ?? 0);
                const itemCount = Array.isArray(order.items)
                  ? order.items.reduce((sum, item) => sum + (item.quantity || 1), 0)
                  : 0;

                return (
                  <div
                    key={order.id}
                    className="py-4 first:pt-4 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-neutral-900">
                          {formatOrderNumber(order.order_number, order.id)}
                        </span>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getOrderStatusStyle(order.status)}`}
                        >
                          {formatStatusLabel(order.status)}
                        </span>
                        {!isCancelled && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              paid
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {paid ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Paid</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>Unpaid</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-500">
                        {formatSafeDate(order.created_at)}
                        {itemCount > 0 ? ` · ${itemCount} item${itemCount === 1 ? "" : "s"}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-sm font-semibold text-neutral-900 tabular-nums">
                        KES {totalAmount.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenTracking(order)}
                        className="h-9 px-3.5 bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium text-xs rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5 text-neutral-500" />
                        <span>Track</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 px-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 flex items-center justify-center mx-auto mb-3 text-neutral-400">
                <Package className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-neutral-900">No orders yet</h3>
              <p className="text-xs text-neutral-500 mt-1 max-w-xs mx-auto leading-relaxed">
                Explore traceable raw Kenyan honey and beekeeping essentials to place your first order.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab("products")}
                className="mt-4 h-10 px-5 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-xs rounded-xl shadow-xs transition-all active:scale-[0.99] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Browse Shop</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: BeeYield Wallet & Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                BeeYield Wallet &amp; Card
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Saved cards and buyer wallet summary
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("payments")}
              className="inline-flex items-center gap-1 text-xs font-medium text-beeyield-green hover:text-beeyield-green-dark transition-colors cursor-pointer shrink-0"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <ShopCardWidget
            compact
            onAddCardClick={() => onNavigateTab("payments")}
            className="!border-neutral-200/80 !shadow-none !bg-[#FAFAF8]"
          />
        </div>
      </section>

      {/* 5. Featured Products Strip (Top 3 Active Products) */}
      {featuredProducts.length > 0 && (
        <section aria-label="Featured products" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">
                Featured Products
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Popular selections ready to add to your cart
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("products")}
              className="inline-flex items-center gap-1 text-xs font-medium text-beeyield-green hover:text-beeyield-green-dark transition-colors cursor-pointer shrink-0"
            >
              <span>Browse all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {featuredProducts.map((product) => {
              const { startingPrice, defaultVariantIndex, defaultVariantSize, isSoldOut } =
                getProductSummary(product);
              const imageUrl = product.images?.[0];

              return (
                <article
                  key={product.id}
                  className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col hover:border-neutral-300 transition-all group"
                >
                  <div className="aspect-square bg-[#FAFAF8] relative overflow-hidden border-b border-neutral-100">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={product.name}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-300">
                        <ShoppingBag className="w-10 h-10" />
                      </div>
                    )}

                    {isSoldOut && (
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/95 border border-neutral-200 text-xs font-medium text-neutral-700 shadow-xs">
                        Sold Out
                      </span>
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold tracking-tight text-neutral-900 line-clamp-1">
                        {product.name}
                      </h3>
                      <p className="text-xs text-neutral-500">
                        {product.variants.length > 1
                          ? `From KES ${startingPrice.toLocaleString()}`
                          : `KES ${startingPrice.toLocaleString()}`}
                        {defaultVariantSize ? ` · ${defaultVariantSize}` : ""}
                      </p>
                    </div>

                    {isSoldOut ? (
                      <button
                        type="button"
                        disabled
                        className="w-full h-10 rounded-xl border border-neutral-200 bg-neutral-100 text-neutral-400 text-xs font-medium cursor-not-allowed"
                      >
                        Sold Out
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(product, defaultVariantIndex)}
                        className="w-full h-10 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-xs rounded-xl shadow-xs transition-all active:scale-[0.99] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Add to Cart</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
