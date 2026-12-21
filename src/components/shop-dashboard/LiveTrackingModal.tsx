import React from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  Download,
  Loader2,
  MapPin,
  Package,
  Sparkles,
  Truck,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isOrderPaid } from "@/services/shopService";
import {
  formatSafeDate,
  formatSafeEstimatedDelivery,
  getOrderStatusStyle,
  type Order,
  type TrackingInfo,
} from "./types";

export interface LiveTrackingModalProps {
  order: Order | null;
  trackingInfo: TrackingInfo | null;
  loading: boolean;
  onClose: () => void;
  onDownloadInvoice: (order: Order) => void;
  onOpenCeba: (prompt?: string) => void;
}

type ExtendedTrackingInfo = TrackingInfo & {
  courier?: string;
  carrier?: string;
  tracking_code?: string;
  tracking_number?: string;
};

interface FallbackStage {
  key: string;
  label: string;
  description: string;
}

const FALLBACK_STAGES: FallbackStage[] = [
  {
    key: "placed",
    label: "Order Placed",
    description: "Your order has been received and logged in our fulfillment system.",
  },
  {
    key: "processing",
    label: "Processing & Packing",
    description: "Quality-checked, sealed, and prepared at the BeeYield hub.",
  },
  {
    key: "in_transit",
    label: "In Transit",
    description: "Handed over to our delivery partner and on the way to you.",
  },
  {
    key: "delivered",
    label: "Delivered",
    description: "Package arrived at the specified delivery address.",
  },
];

function getStageIndex(status?: string): number {
  const normalized = (status || "").toLowerCase().trim();
  if (normalized === "delivered" || normalized === "completed") return 3;
  if (
    normalized === "shipped" ||
    normalized === "in_transit" ||
    normalized === "dispatched"
  ) {
    return 2;
  }
  if (normalized === "processing" || normalized === "confirmed") return 1;
  return 0;
}

function formatStatusLabel(status?: string): string {
  const cleaned = (status || "pending").replace(/_/g, " ").trim();
  if (!cleaned) return "Pending";
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const LiveTrackingModal: React.FC<LiveTrackingModalProps> = ({
  order,
  trackingInfo,
  loading,
  onClose,
  onDownloadInvoice,
  onOpenCeba,
}) => {
  const extendedTracking = trackingInfo as ExtendedTrackingInfo | null;
  const currentStatus = trackingInfo?.current_status || order?.status || "pending";
  const isCancelled = currentStatus.toLowerCase().trim() === "cancelled";
  const paid = order ? isOrderPaid(order) : false;

  const courierName = extendedTracking?.courier || extendedTracking?.carrier;
  const trackingCode =
    extendedTracking?.tracking_code || extendedTracking?.tracking_number;

  const shippingDestination = order
    ? [
        order.shipping_address?.city,
        order.shipping_address?.county,
      ]
        .filter(Boolean)
        .join(", ") ||
      order.shipping_address?.address ||
      order.shipping_address?.street ||
      "Standard delivery address"
    : "";

  const activeStageIndex = getStageIndex(currentStatus);
  const events = trackingInfo?.events ?? [];

  return (
    <Dialog
      open={Boolean(order)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="bg-white border border-neutral-200/80 rounded-2xl sm:max-w-xl max-h-[88vh] overflow-y-auto p-0 gap-0 text-neutral-900 shadow-xl">
        {order && (
          <>
            {/* Header */}
            <DialogHeader className="p-6 pb-5 border-b border-neutral-100 text-left space-y-3">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                  <Package className="w-3.5 h-3.5 text-beeyield-green" />
                  Live Delivery Tracking
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <DialogTitle className="text-xl text-neutral-900 font-semibold tracking-tight">
                    Order #{order.order_number}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-neutral-500">
                    Placed {formatSafeDate(order.created_at)} · KES{" "}
                    {(order.total_kes || order.total_amount || 0).toLocaleString()}
                  </DialogDescription>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getOrderStatusStyle(currentStatus)}`}
                  >
                    {formatStatusLabel(currentStatus)}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      paid
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {paid ? "Paid" : "Payment Pending"}
                  </span>
                </div>
              </div>
            </DialogHeader>

            {/* Summary Strip */}
            <div className="px-6 py-4 bg-[#FAFAF8] border-b border-neutral-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white border border-neutral-200/80 flex items-center justify-center text-beeyield-green shrink-0">
                  <CalendarClock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-neutral-500">Estimated Delivery</p>
                  <p className="text-sm font-semibold text-neutral-900 mt-0.5">
                    {isCancelled
                      ? "Order cancelled"
                      : formatSafeEstimatedDelivery(trackingInfo?.estimated_delivery)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white border border-neutral-200/80 flex items-center justify-center text-neutral-600 shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-neutral-500">Destination</p>
                  <p className="text-sm font-medium text-neutral-900 truncate mt-0.5">
                    {shippingDestination}
                  </p>
                </div>
              </div>

              {(courierName || trackingCode) && (
                <div className="sm:col-span-2 flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-neutral-200/60">
                  {courierName && (
                    <div className="flex items-center gap-2 text-xs">
                      <Truck className="w-3.5 h-3.5 text-beeyield-green" />
                      <span className="text-neutral-500">Courier:</span>
                      <span className="font-semibold text-neutral-900">
                        {courierName}
                      </span>
                    </div>
                  )}
                  {trackingCode && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-neutral-500">Tracking Code:</span>
                      <span className="font-mono font-semibold text-neutral-900 bg-white px-2 py-0.5 rounded-md border border-neutral-200/80">
                        {trackingCode}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Timeline Content */}
            <div className="p-6">
              {loading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-beeyield-green" />
                  <p className="text-sm text-neutral-600">
                    Fetching live shipment milestones...
                  </p>
                </div>
              ) : isCancelled ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-rose-900">
                      This order has been cancelled
                    </p>
                    <p className="text-xs text-rose-700 leading-relaxed">
                      Delivery tracking is no longer active for this order. Reach out to CEBA AI if you need help with a replacement order or refund status.
                    </p>
                  </div>
                </div>
              ) : events.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-4">
                    Shipment Timeline
                  </p>
                  <ol className="relative space-y-5">
                    {events.map((event, index) => {
                      const isLatest = index === events.length - 1;
                      const hasConnector = index < events.length - 1;

                      return (
                        <li
                          key={`${event.status}-${event.created_at}-${index}`}
                          className="relative flex gap-3.5"
                        >
                          {hasConnector && (
                            <span
                              aria-hidden="true"
                              className="absolute left-[11px] top-6 bottom-[-20px] w-px bg-emerald-200"
                            />
                          )}

                          <span
                            className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              isLatest
                                ? "bg-emerald-50 border-2 border-beeyield-green text-beeyield-green"
                                : "bg-beeyield-green text-white"
                            }`}
                          >
                            {isLatest ? (
                              <span className="w-2 h-2 rounded-full bg-beeyield-green" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </span>

                          <div className="flex-1 min-w-0 pb-1 space-y-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-sm font-semibold text-neutral-900">
                                {formatStatusLabel(event.status)}
                              </p>
                              <span className="text-xs text-neutral-500">
                                {formatSafeDate(event.created_at)}
                              </span>
                            </div>
                            <p className="text-sm text-neutral-600 leading-relaxed">
                              {event.description}
                            </p>
                            {event.location && (
                              <p className="text-xs text-neutral-500 inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-neutral-400" />
                                <span>{event.location}</span>
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-4">
                    Fulfillment Milestones
                  </p>
                  <ol className="relative space-y-5">
                    {FALLBACK_STAGES.map((stage, index) => {
                      const isCompleted = index < activeStageIndex;
                      const isCurrent = index === activeStageIndex;
                      const hasConnector = index < FALLBACK_STAGES.length - 1;

                      return (
                        <li key={stage.key} className="relative flex gap-3.5">
                          {hasConnector && (
                            <span
                              aria-hidden="true"
                              className={`absolute left-[11px] top-6 bottom-[-20px] w-px ${
                                isCompleted ? "bg-emerald-300" : "bg-neutral-200"
                              }`}
                            />
                          )}

                          <span
                            className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              isCompleted
                                ? "bg-beeyield-green text-white"
                                : isCurrent
                                  ? "bg-emerald-50 border-2 border-beeyield-green text-beeyield-green"
                                  : "bg-white border border-neutral-300 text-neutral-400"
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : isCurrent ? (
                              <span className="w-2 h-2 rounded-full bg-beeyield-green" />
                            ) : (
                              <span className="w-1.5 h-1.5 rounded-full bg-neutral-300" />
                            )}
                          </span>

                          <div className="flex-1 min-w-0 pb-1 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <p
                                className={`text-sm font-semibold ${
                                  isCompleted || isCurrent
                                    ? "text-neutral-900"
                                    : "text-neutral-400"
                                }`}
                              >
                                {stage.label}
                              </p>
                              {isCurrent && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                  Current
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-xs leading-relaxed ${
                                isCompleted || isCurrent
                                  ? "text-neutral-600"
                                  : "text-neutral-400"
                              }`}
                            >
                              {stage.description}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-neutral-100 bg-[#FAFAF8] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadInvoice(order)}
                  className="bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium rounded-xl transition-colors inline-flex items-center gap-1.5 px-3.5 h-9 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCeba(
                      `Can you help me with a delivery update for Order #${order.order_number}?`,
                    )
                  }
                  className="bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium rounded-xl transition-colors inline-flex items-center gap-1.5 px-3.5 h-9 text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 text-beeyield-green" />
                  <span>Ask CEBA</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold rounded-xl shadow-xs transition-all active:scale-[0.99] px-4 h-9 text-xs"
              >
                Close
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default LiveTrackingModal;
