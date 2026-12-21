import React, { useMemo } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileDown,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { isOrderPaid } from "@/services/shopService";
import {
  formatSafeDate,
  getOrderStatusStyle,
  type Order,
} from "./types";

export interface OrdersViewProps {
  orders: Order[];
  loading: boolean;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  expandedOrderId: string | null;
  onToggleExpand: (orderId: string) => void;
  trackingResult: Order | null;
  onClearTrackingResult: () => void;
  onOpenTrackingModal: (order: Order) => void;
  onDownloadInvoice: (order: Order) => void;
  onRequestCancelOrder: (order: Order) => void;
  onRequestDeleteOrder: (order: Order) => void;
  onOpenCebaForOrder: (order: Order) => void;
  onBrowseProducts: () => void;
}

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "processing", label: "Processing" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
] as const;

const PROGRESS_STEPS = [
  "Ordered",
  "Confirmed",
  "Dispatched",
  "Delivered",
] as const;

function normalizeOrderStatus(status?: string): string {
  const s = (status || "pending").toLowerCase().trim();
  if (s === "completed") return "delivered";
  if (s === "in_transit" || s === "dispatched") return "shipped";
  if (s === "confirmed") return "processing";
  if (s === "canceled") return "cancelled";
  return s;
}

function formatStatusLabel(status?: string): string {
  const normalized = (status || "pending").replace(/_/g, " ").trim();
  if (!normalized) return "Pending";
  return normalized.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getProgressStepIndex(status?: string): number {
  const normalized = normalizeOrderStatus(status);
  switch (normalized) {
    case "delivered":
      return 3;
    case "shipped":
      return 2;
    case "processing":
      return 1;
    default:
      return 0;
  }
}

function isOrderCancellable(status?: string): boolean {
  const s = (status || "").toLowerCase().trim();
  return s === "pending" || s === "processing";
}

function formatOrderAddress(address?: Order["shipping_address"]): string[] {
  if (!address) return [];
  const recipient = [address.first_name, address.last_name]
    .filter(Boolean)
    .join(" ")
    .trim() || address.name?.trim();
  const streetLine = address.street?.trim() || address.address?.trim();
  const regionLine = [address.city, address.county, address.postal_code]
    .filter(Boolean)
    .join(", ")
    .trim();

  return [recipient, streetLine, regionLine, address.phone?.trim()].filter(
    (line): line is string => Boolean(line)
  );
}

function formatPaymentMethod(method?: string): string {
  const m = (method || "").toLowerCase().trim();
  if (m === "mpesa" || m === "m-pesa") return "M-Pesa";
  if (m === "card") return "Card";
  return method ? formatStatusLabel(method) : "M-Pesa";
}

const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  loading,
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  expandedOrderId,
  onToggleExpand,
  trackingResult,
  onClearTrackingResult,
  onOpenTrackingModal,
  onDownloadInvoice,
  onRequestCancelOrder,
  onRequestDeleteOrder,
  onOpenCebaForOrder,
  onBrowseProducts,
}) => {
  const activeFilter = (statusFilter || "all").toLowerCase();

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return orders.filter((order) => {
      const normalizedStatus = normalizeOrderStatus(order.status);
      if (activeFilter !== "all" && normalizedStatus !== activeFilter) {
        return false;
      }

      if (!query) return true;

      const orderNumber = (order.order_number || order.id || "").toLowerCase();
      const city = (order.shipping_address?.city || "").toLowerCase();
      const county = (order.shipping_address?.county || "").toLowerCase();
      const street = (
        order.shipping_address?.street ||
        order.shipping_address?.address ||
        ""
      ).toLowerCase();
      const itemMatch = order.items.some((item) =>
        (item.product_name || "").toLowerCase().includes(query)
      );

      return (
        orderNumber.includes(query) ||
        city.includes(query) ||
        county.includes(query) ||
        street.includes(query) ||
        itemMatch
      );
    });
  }, [orders, activeFilter, searchQuery]);

  const hasActiveFilters = Boolean(searchQuery.trim()) || activeFilter !== "all";

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
              Orders &amp; Tracking
            </h1>
            <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums">
              {orders.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Review order history, download receipts, and track deliveries in real time.
          </p>
        </div>
      </div>

      {/* Highlighted Tracking Lookup Banner */}
      {trackingResult && (
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-white text-beeyield-green">
                <Truck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-neutral-900">
                    Tracking Order #{trackingResult.order_number}
                  </p>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getOrderStatusStyle(
                      trackingResult.status
                    )}`}
                  >
                    {formatStatusLabel(trackingResult.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-neutral-600">
                  Placed on {formatSafeDate(trackingResult.created_at)} &middot; KES{" "}
                  {(trackingResult.total_kes || trackingResult.total_amount || 0).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-end sm:self-center">
              <button
                type="button"
                onClick={() => onOpenTrackingModal(trackingResult)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-beeyield-green px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
              >
                <Truck className="h-4 w-4" />
                Track
              </button>
              <button
                type="button"
                onClick={onClearTrackingResult}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
              >
                <X className="h-4 w-4" />
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search by order number or city..."
            aria-label="Search orders by order number or city"
            className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-9 text-sm text-neutral-900 placeholder:text-neutral-400 transition-all focus:border-beeyield-green focus:outline-none focus:ring-2 focus:ring-beeyield-green/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange("")}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          {STATUS_FILTERS.map((filter) => {
            const isActive = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => onStatusFilterChange(filter.id)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                  isActive
                    ? "border-neutral-900 bg-neutral-900 text-white shadow-xs"
                    : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && orders.length === 0 ? (
        <div className="space-y-4">
          {[0, 1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="animate-pulse rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-10 w-10 rounded-xl bg-neutral-100" />
                  <div className="space-y-2">
                    <div className="h-4 w-36 rounded bg-neutral-100" />
                    <div className="h-3 w-24 rounded bg-neutral-100" />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-6 w-20 rounded-full bg-neutral-100" />
                  <div className="h-5 w-24 rounded bg-neutral-100" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl border border-neutral-200/80 bg-white px-6 py-14 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] text-neutral-500">
            <Package className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold tracking-tight text-neutral-900">
            {orders.length === 0 ? "No orders yet" : "No matching orders"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-neutral-600">
            {orders.length === 0
              ? "When you place an order, you'll be able to track shipments and download receipts right here."
              : "Try adjusting your status filter or searching with a different order number or city."}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange("");
                  onStatusFilterChange("all");
                }}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
              >
                Reset Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onBrowseProducts}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-beeyield-green px-5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
              >
                <ShoppingBag className="h-4 w-4" />
                Browse Products
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Order Cards */
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const isExpanded = expandedOrderId === order.id;
            const paid = isOrderPaid(order);
            const normalizedStatus = normalizeOrderStatus(order.status);
            const isCancelled = normalizedStatus === "cancelled";
            const currentStep = getProgressStepIndex(order.status);
            const orderTotal = order.total_kes || order.total_amount || 0;
            const itemCount = order.items.reduce(
              (sum, item) => sum + (item.quantity || 1),
              0
            );
            const addressLines = formatOrderAddress(order.shipping_address);
            const canCancel = isOrderCancellable(order.status);

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-neutral-300/80"
              >
                {/* Order Summary Row */}
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => onToggleExpand(order.id)}
                    aria-expanded={isExpanded}
                    className="flex flex-1 flex-col gap-4 p-5 text-left transition-colors hover:bg-[#FAFAF8]/60 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3.5 sm:items-center">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200/80 bg-[#FAFAF8] text-neutral-700">
                        <Package className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold tracking-tight text-neutral-900">
                            Order #{order.order_number}
                          </span>
                          <span className="text-xs text-neutral-400">&middot;</span>
                          <span className="text-xs text-neutral-500">
                            {formatSafeDate(order.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-neutral-500">
                          {itemCount > 0
                            ? `${itemCount} ${itemCount === 1 ? "item" : "items"}`
                            : "Order details"}
                          {order.shipping_address?.city
                            ? ` \u00B7 ${order.shipping_address.city}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                      <div className="flex flex-wrap items-center gap-2">
                        {paid ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Pending Payment
                          </span>
                        )}

                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getOrderStatusStyle(
                            order.status
                          )}`}
                        >
                          {formatStatusLabel(order.status)}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 pl-1">
                        <span className="text-sm font-semibold text-neutral-900 tabular-nums">
                          KES {orderTotal.toLocaleString()}
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200/70 bg-white text-neutral-500">
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-200 ${
                              isExpanded ? "rotate-180 text-neutral-900" : ""
                            }`}
                          />
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center pr-3 sm:pr-4 border-l border-neutral-100">
                    <button
                      type="button"
                      onClick={() => onRequestDeleteOrder(order)}
                      aria-label={`Delete order #${order.order_number}`}
                      title="Delete Order"
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Expanded Order Details */}
                {isExpanded && (
                  <div className="space-y-6 border-t border-neutral-100 bg-[#FAFAF8]/70 p-5 sm:p-6">
                    {/* 4-Step Progress Bar */}
                    {isCancelled ? (
                      <div className="flex items-center gap-3 rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-sm text-rose-700">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>
                          This order has been cancelled. Reach out to CEBA if you need help with a replacement or refund.
                        </span>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-neutral-200/70 bg-white p-4 sm:p-5">
                        <div className="relative grid grid-cols-4 gap-2">
                          {/* Connecting Track */}
                          <div
                            aria-hidden="true"
                            className="absolute left-[12.5%] right-[12.5%] top-3.5 h-0.5 bg-neutral-200"
                          >
                            <div
                              className="h-full bg-beeyield-green transition-all duration-300"
                              style={{
                                width: `${(currentStep / (PROGRESS_STEPS.length - 1)) * 100}%`,
                              }}
                            />
                          </div>

                          {PROGRESS_STEPS.map((stepLabel, index) => {
                            const isCompleted = index <= currentStep;
                            const isCurrent = index === currentStep;

                            return (
                              <div
                                key={stepLabel}
                                className="relative flex flex-col items-center text-center"
                              >
                                <div
                                  className={`z-10 flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                                    isCompleted
                                      ? "border-beeyield-green bg-beeyield-green text-white"
                                      : "border-neutral-200 bg-white text-neutral-400"
                                  } ${
                                    isCurrent
                                      ? "ring-4 ring-emerald-50"
                                      : ""
                                  }`}
                                >
                                  {index < currentStep || currentStep === 3 ? (
                                    <Check className="h-3.5 w-3.5" />
                                  ) : (
                                    index + 1
                                  )}
                                </div>
                                <span
                                  className={`mt-2 text-xs font-medium ${
                                    isCompleted
                                      ? "text-neutral-900"
                                      : "text-neutral-400"
                                  }`}
                                >
                                  {stepLabel}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Items & Shipping Grid */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      {/* Itemized List */}
                      <div className="rounded-xl border border-neutral-200/70 bg-white lg:col-span-7">
                        <div className="border-b border-neutral-100 px-4 py-3">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                            Items ({order.items.length})
                          </h3>
                        </div>
                        {order.items.length === 0 ? (
                          <p className="px-4 py-5 text-sm text-neutral-500">
                            No line items recorded for this order.
                          </p>
                        ) : (
                          <ul className="divide-y divide-neutral-100">
                            {order.items.map((item) => {
                              const lineTotal =
                                item.total_price ||
                                (item.unit_price || item.price_at_purchase || 0) *
                                  (item.quantity || 1);

                              return (
                                <li
                                  key={item.id}
                                  className="flex items-center justify-between gap-3.5 px-4 py-3.5"
                                >
                                  <div className="flex min-w-0 items-center gap-3">
                                    {item.product_image ? (
                                      <img
                                        src={item.product_image}
                                        alt={item.product_name}
                                        className="h-11 w-11 shrink-0 rounded-lg border border-neutral-200/70 bg-[#FAFAF8] object-cover"
                                      />
                                    ) : (
                                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200/70 bg-[#FAFAF8] text-neutral-400">
                                        <Package className="h-4 w-4" />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="truncate text-sm font-medium text-neutral-900">
                                        {item.product_name}
                                      </p>
                                      <p className="mt-0.5 text-xs text-neutral-500">
                                        {item.variant_size} &middot; Qty {item.quantity}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-sm font-medium text-neutral-900 tabular-nums">
                                    KES {lineTotal.toLocaleString()}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>

                      {/* Shipping Destination & Payment */}
                      <div className="flex flex-col justify-between gap-4 rounded-xl border border-neutral-200/70 bg-white p-4 lg:col-span-5">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-500">
                            <MapPin className="h-3.5 w-3.5 text-beeyield-green" />
                            Shipping Destination
                          </div>
                          {addressLines.length > 0 ? (
                            <div className="mt-2.5 space-y-1 text-sm text-neutral-600">
                              {addressLines.map((line, idx) => (
                                <p
                                  key={`${order.id}-addr-${idx}`}
                                  className={
                                    idx === 0
                                      ? "font-medium text-neutral-900"
                                      : "text-neutral-600"
                                  }
                                >
                                  {line}
                                </p>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-2.5 text-sm text-neutral-500">
                              No shipping address provided.
                            </p>
                          )}
                        </div>

                        <div className="border-t border-neutral-100 pt-3.5">
                          <div className="flex items-center justify-between text-xs text-neutral-500">
                            <span className="inline-flex items-center gap-1.5">
                              <CreditCard className="h-3.5 w-3.5 text-neutral-400" />
                              Payment Method
                            </span>
                            <span className="font-medium text-neutral-800">
                              {formatPaymentMethod(order.payment_method)}
                            </span>
                          </div>
                          {order.mpesa_code && (
                            <div className="mt-1.5 flex items-center justify-between text-xs text-neutral-500">
                              <span>M-Pesa Ref</span>
                              <span className="font-mono font-medium text-neutral-800">
                                {order.mpesa_code}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200/70 pt-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenTrackingModal(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-beeyield-green px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
                        >
                          <Truck className="h-4 w-4" />
                          Live Tracking
                        </button>

                        <button
                          type="button"
                          onClick={() => onDownloadInvoice(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
                        >
                          <FileDown className="h-4 w-4 text-neutral-500" />
                          Download Receipt PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenCebaForOrder(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
                        >
                          <Sparkles className="h-4 w-4 text-beeyield-green" />
                          Ask CEBA
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => onRequestCancelOrder(order)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-200/80 px-3.5 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-50"
                          >
                            <XCircle className="h-4 w-4" />
                            Cancel Order
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRequestDeleteOrder(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200/80 px-3.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete Order
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default OrdersView;
