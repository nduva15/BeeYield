import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  X, ShoppingBag, Plus, Search, Trash2, CreditCard, Package, Truck,
  Loader2, Save, MapPin, RefreshCw,
  CheckCircle2, Clock, ChevronRight, ChevronDown, Layers, FileDown,
  User, Heart, HelpCircle, Tag,
  ArrowRight, ArrowLeft, Home, ShieldCheck, MessageSquare, Send, Edit3,
  Sparkles, AlertCircle,
  LogIn, LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useShopAuth, ShopAuthProvider, ShopAuthContext, defaultShopAuthContext } from "@/hooks/use-shop-auth";
import { useCart } from "@/contexts/CartContext";
import { useWishlist, type WishlistItem } from "@/contexts/WishlistContext";
import ShopAuthModal from "@/components/ShopAuthModal";
import ShopCardWidget from "@/components/ShopCardWidget";
import { StripeCardForm } from "@/components/payments/StripeCardForm";
import { StripeEmbeddedCheckoutForm } from "@/components/payments/StripeEmbeddedCheckoutForm";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import ShopCebaAssistant from "@/components/shop/ShopCebaAssistant";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { downloadReportPdf } from "@/lib/report-pdf";
import { autoSyncRecord } from "@/lib/integration-sync";
import {
  getProducts,
  getUserOrders,
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  getPaymentMethods,
  addPaymentMethod,
  updatePaymentMethod,
  deletePaymentMethod,
  initializeCheckout,
  cancelOrder,
  validateCoupon,
  getOrder,
  getOrderTracking,
  getCustomerProfile,
  updateCustomerProfile,
  getSupportTickets,
  submitSupportTicket,
  type Product,
  type Order,
  type Address,
  type PaymentMethod,
  type CheckoutOrder,
  type CustomerProfileData,
  type SupportTicket,
  type TrackingInfo,
  type MpesaPaymentStatusResponse,
  isOrderPaid,
} from "@/services/shopService";
import { MpesaPaymentModal } from "@/components/payments/MpesaPaymentModal";

export interface ShopDashboardProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  initialTab?: string;
}

type TabType =
  | "overview"
  | "orders"
  | "products"
  | "checkout"
  | "addresses"
  | "payments"
  | "wishlist"
  | "profile"
  | "support"
  | "assistant";

const VALID_TABS = new Set<TabType>([
  "overview",
  "orders",
  "products",
  "checkout",
  "addresses",
  "payments",
  "wishlist",
  "profile",
  "support",
  "assistant",
]);

function formatSafeEstimatedDelivery(value?: string): string {
  if (!value || !value.trim()) return "Pending dispatch";
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toLocaleDateString();
    }
  }
  return trimmed;
}

function formatSafeDate(value?: string): string {
  if (!value) return "—";
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString();
}

function ShopDashboardInner({
  isOpen = true,
  onClose,
  embedded = false,
  initialTab = "overview",
}: ShopDashboardProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user: beeyieldUser, profile: beeyieldProfile } = useAuth();
  const {
    shopUser,
    shopSession,
    isShopAuthenticated,
    signOut: shopSignOut,
    isDedicatedBackend,
  } = useShopAuth();
  const {
    items: cart,
    addToCart: cartAddToCart,
    removeFromCart: cartRemoveFromCart,
    updateQuantity: cartUpdateQuantity,
    clearCart: cartClearCart,
    getTotalPrice,
  } = useCart();
  const {
    items: wishlist,
    toggleWishlist: contextToggleWishlist,
    isInWishlist,
  } = useWishlist();

  const hasStripePublishableKey = Boolean(
    (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "").trim().startsWith("pk_")
  );

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"signin" | "signup">("signin");
  const [viewsSearchQuery, setViewsSearchQuery] = useState("");
  const [isCebaDrawerOpen, setIsCebaDrawerOpen] = useState(false);
  const [cebaInitialPrompt, setCebaInitialPrompt] = useState<string | null>(null);

  const openCebaDrawer = useCallback((prompt?: string) => {
    if (prompt) {
      setCebaInitialPrompt(prompt);
    }
    setIsCebaDrawerOpen(true);
  }, []);

  // Clean out legacy demo account or fake cards from localStorage on mount
  useEffect(() => {
    try {
      const userStored = localStorage.getItem("shop_local_user");
      if (
        userStored &&
        (userStored.includes("timothy_store") ||
          userStored.includes("grace_wanjiku") ||
          userStored.includes("kenya_organics"))
      ) {
        localStorage.removeItem("shop_local_user");
      }
      const cardsStored = localStorage.getItem("shop_vaulted_cards");
      if (
        cardsStored &&
        (cardsStored.includes("honey_gold_01") ||
          cardsStored.includes("visa_retail_02"))
      ) {
        localStorage.removeItem("shop_vaulted_cards");
      }
      const ticketsStored = localStorage.getItem("beeyield_support_tickets");
      if (ticketsStored && ticketsStored.includes("tkt_welcome_01")) {
        localStorage.removeItem("beeyield_support_tickets");
      }
      // Sanitize any local orders that lacked actual M-Pesa confirmation
      const storedOrdersRaw = localStorage.getItem("beeyield_customer_orders");
      if (storedOrdersRaw) {
        try {
          const parsed = JSON.parse(storedOrdersRaw);
          if (Array.isArray(parsed)) {
            let changed = false;
            const sanitized = parsed.map((ord: any) => {
              const paySt = String(ord?.payment_status || "").toLowerCase().trim();
              const hasRef = ord?.mpesa_code && String(ord.mpesa_code).trim().length >= 8;
              const payMethod = String(ord?.payment_method || "mpesa").toLowerCase().trim();
              // If an M-Pesa order does not have an authentic confirmation reference (>= 8 chars), it cannot be considered paid or confirmed
              if ((payMethod === "mpesa" || !payMethod) && !hasRef && (paySt === "paid" || paySt === "completed" || ord.status === "confirmed" || ord.status === "completed")) {
                changed = true;
                return { ...ord, status: "pending", payment_status: "pending" };
              }
              if (!hasRef && (paySt === "" || paySt === "pending" || paySt === "unpaid") && ord.status === "confirmed") {
                changed = true;
                return { ...ord, status: "pending", payment_status: "pending" };
              }
              return ord;
            });
            if (changed) {
              localStorage.setItem("beeyield_customer_orders", JSON.stringify(sanitized));
            }
          }
        } catch (_) {}
      }
    } catch {}
  }, []);

  // Active customer & user references for shop operations
  const user = useMemo(() => {
    return shopUser
      ? ({ id: shopUser.id, email: shopUser.email, user_metadata: { full_name: shopUser.full_name, phone: shopUser.phone } } as any)
      : beeyieldUser;
  }, [shopUser, beeyieldUser]);

  const profile = useMemo(() => {
    return shopUser
      ? ({ id: shopUser.id, full_name: shopUser.full_name, phone: shopUser.phone, email: shopUser.email } as any)
      : beeyieldProfile;
  }, [shopUser, beeyieldProfile]);

  const urlTabParam = searchParams.get("tab") as TabType | null;
  const urlTrackParam = searchParams.get("track");
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    if (urlTrackParam) return "orders";
    if (urlTabParam && VALID_TABS.has(urlTabParam)) return urlTabParam;
    if (VALID_TABS.has(initialTab as TabType)) return initialTab as TabType;
    return "overview";
  });
  const [isViewDropdownOpen, setIsViewDropdownOpen] = useState(false);

  // Data State
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);

  // Customer Profile Backend State
  const [customerProfile, setCustomerProfile] = useState<CustomerProfileData | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState<CustomerProfileData>({
    full_name: shopUser?.full_name || beeyieldProfile?.full_name || "",
    phone: shopUser?.phone || beeyieldProfile?.phone || "",
    country: "Kenya",
    delivery_town: shopUser?.shipping_address?.city || "",
    county: shopUser?.shipping_address?.county || "",
    apiary_affiliation: shopUser?.company_name || "",
    bio: "",
  });

  // Sync profile draft and address draft when shopUser changes
  useEffect(() => {
    if (shopUser) {
      setProfileDraft((prev) => ({
        ...prev,
        full_name: shopUser.full_name || prev.full_name,
        phone: shopUser.phone || prev.phone,
        delivery_town: shopUser.shipping_address?.city || prev.delivery_town,
        county: shopUser.shipping_address?.county || prev.county,
        apiary_affiliation: shopUser.company_name || prev.apiary_affiliation,
      }));
      setAddressDraft((prev) => ({
        ...prev,
        name: shopUser.full_name || prev.name,
        phone: shopUser.phone || prev.phone,
        street: shopUser.shipping_address?.street || prev.street,
        city: shopUser.shipping_address?.city || prev.city,
        county: shopUser.shipping_address?.county || prev.county,
      }));
      if (shopUser.phone) setMpesaPhone(shopUser.phone);
    }
  }, [shopUser]);

  // Support Desk Backend State
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const [ticketDraft, setTicketDraft] = useState<{
    subject: string;
    category: SupportTicket["category"];
    order_id: string;
    message: string;
  }>({
    subject: "",
    category: "general",
    order_id: "",
    message: "",
  });

  // Live Carrier Cold-Chain Telemetry Modal
  const [liveTrackingModalOrder, setLiveTrackingModalOrder] = useState<Order | null>(null);
  const [liveTrackingInfo, setLiveTrackingInfo] = useState<TrackingInfo | null>(null);
  const [isLoadingTracking, setIsLoadingTracking] = useState(false);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [productCategory, setProductCategory] = useState<string>("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");

  // Expanded Order & Tracking Accordion
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [quickTrackQuery, setQuickTrackQuery] = useState("");
  const [quickTrackError, setQuickTrackError] = useState<string | null>(null);
  const [trackingResult, setTrackingResult] = useState<Order | null>(null);
  const handledUrlTrackRef = useRef<string | null>(null);

  // Checkout State
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState<{ code: string; percent: number } | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [deliveryMethod, setDeliveryMethod] = useState<"delivery" | "pickup">("delivery");
  const [paymentMethodType, setPaymentMethodType] = useState<"mpesa" | "card">("mpesa");
  const [mpesaPhone, setMpesaPhone] = useState(profile?.phone || "");
  const [showMpesaModal, setShowMpesaModal] = useState(false);
  const [mpesaModalData, setMpesaModalData] = useState<{
    orderId: string;
    orderNumber: string;
    amount: number;
    phone: string;
    checkoutRequestId?: string;
    idempotencyKey?: string;
  } | null>(null);
  const [stripeCheckoutOrder, setStripeCheckoutOrder] = useState<{
    orderId: string;
    orderNumber: string;
    amount: number;
    email?: string;
    items: { name: string; unit_amount: number; quantity: number }[];
  } | null>(null);

  // Custom Address draft for checkout or Address tab
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState({
    name: profile?.full_name || "",
    phone: profile?.phone || "",
    street: "",
    apartment: "",
    building: "",
    floor: "",
    city: "",
    county: "",
    postal_code: "",
    is_default: true,
  });
  const [showAddressForm, setShowAddressForm] = useState(false);

  // Payment Method draft state
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<string>("");
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentFormType, setPaymentFormType] = useState<"card" | "mpesa">("card");
  const [paymentDraft, setPaymentDraft] = useState({
    type: "mpesa" as "mpesa" | "card",
    phone: profile?.phone || "",
    brand: "M-Pesa",
    last4: "",
    card_holder_name: profile?.full_name || "",
    expiry: "",
    is_default: true,
  });

  // Delete Alert Dialog State
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "order" | "address" | "payment";
    id: string;
    title: string;
  } | null>(null);

  // Load All Shop Backend Data
  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodsData, ordersData, addrData, payData, profData, ticketsData] = await Promise.all([
        getProducts().catch(() => []),
        getUserOrders(user?.email || undefined).catch(() => []),
        getAddresses().catch(() => []),
        getPaymentMethods().catch(() => []),
        getCustomerProfile().catch(() => null),
        getSupportTickets().catch(() => []),
      ]);

      setProducts(prodsData || []);
      setOrders(ordersData || []);
      setAddresses(addrData || []);
      setPaymentMethods(payData || []);
      if (profData) {
        setCustomerProfile(profData);
        setProfileDraft(profData);
      }
      setSupportTickets(ticketsData || []);

      if (addrData && addrData.length > 0 && !selectedAddressId) {
        const def = addrData.find((a) => a.is_default) || addrData[0];
        setSelectedAddressId(def.id);
      }

      if (payData && payData.length > 0 && !selectedPaymentMethodId) {
        const defCard = payData.find((p) => p.is_default) || payData.find((p) => p.type === "card") || payData[0];
        setSelectedPaymentMethodId(defCard.id);
      }
    } catch (e) {
      console.warn("Error loading shop data:", e);
    } finally {
      setLoading(false);
    }
  }, [user, selectedAddressId, selectedPaymentMethodId]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  // Sync URL ?tab= and ?track= parameters
  useEffect(() => {
    const tabParam = searchParams.get("tab") as TabType | null;
    const trackParam = searchParams.get("track");

    if (trackParam) {
      setActiveTab("orders");
      setQuickTrackQuery(trackParam);
      if (!loading && handledUrlTrackRef.current !== trackParam) {
        handledUrlTrackRef.current = trackParam;
        const q = trackParam.trim().toLowerCase();
        const found = orders.find(
          (o) =>
            o.id.toLowerCase() === q ||
            (o.order_number && o.order_number.toLowerCase() === q)
        );
        if (found) {
          setQuickTrackError(null);
          setTrackingResult(found);
          setExpandedOrderId(found.id);
        } else {
          void getOrder(trackParam.trim())
            .then((fetched) => {
              setQuickTrackError(null);
              setTrackingResult(fetched);
              setExpandedOrderId(fetched.id);
              setOrders((prev) => (prev.some((o) => o.id === fetched.id) ? prev : [fetched, ...prev]));
            })
            .catch(() => {
              setQuickTrackError(`Order "${trackParam.trim()}" not found.`);
              toast.error(`Order "${trackParam.trim()}" not found.`);
            });
        }
      }
    } else if (tabParam && VALID_TABS.has(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams, orders, loading]);

  // Derived Stats — Strictly based on confirmed paid orders
  const paidOrders = useMemo(() => {
    return orders.filter(isOrderPaid);
  }, [orders]);

  const activeOrdersCount = useMemo(() => {
    return paidOrders.filter((o) =>
      ["processing", "shipped", "in_transit", "dispatched", "confirmed"].includes((o.status || "").toLowerCase())
    ).length;
  }, [paidOrders]);

  const totalSpentKes = useMemo(() => {
    return paidOrders.reduce((sum, o) => sum + (o.total_kes || o.total_amount || 0), 0);
  }, [paidOrders]);

  // Cart Calculations (aligned with /checkout)
  const cartSubtotal = getTotalPrice();

  const discountAmount = useMemo(() => {
    if (!couponDiscount) return 0;
    return Math.round((cartSubtotal * couponDiscount.percent) / 100);
  }, [cartSubtotal, couponDiscount]);

  const shippingCost = useMemo(() => {
    if (deliveryMethod === "pickup") return 0;
    if (cartSubtotal >= 5000) return 0;
    return cart.length > 0 ? 350 : 0;
  }, [cartSubtotal, deliveryMethod, cart.length]);

  const serviceFee = useMemo(() => Math.round(cartSubtotal * 0.025), [cartSubtotal]);
  const taxAmount = useMemo(() => Math.round(cartSubtotal * 0.16), [cartSubtotal]);

  const cartTotal = useMemo(() => {
    return Math.max(0, cartSubtotal + shippingCost + serviceFee + taxAmount - discountAmount);
  }, [cartSubtotal, shippingCost, serviceFee, taxAmount, discountAmount]);

  // Cart Actions (delegating to canonical CartContext)
  const addToCart = (product: Product, variantIndex = 0) => {
    const variant = product.variants?.[variantIndex] || {
      id: "std",
      size: "500g",
      price_kes: 500,
    };
    cartAddToCart({
      productId: product.id,
      variantId: variant.id,
      name: product.name,
      description: product.description || "",
      size: variant.size,
      price: variant.price_kes,
      quantity: 1,
      image: product.images?.[0],
      badge: product.badge ?? null,
      category: product.category,
    });
  };

  const updateCartQuantity = (cartItemId: string, currentQty: number, delta: number) => {
    cartUpdateQuantity(cartItemId, currentQty + delta);
  };

  const removeFromCart = (cartItemId: string) => {
    cartRemoveFromCart(cartItemId);
  };

  const clearCart = () => {
    cartClearCart();
  };

  // Coupon handling
  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    const code = couponCode.trim().toUpperCase();
    const res = await validateCoupon(code, cartSubtotal);
    if (res.valid) {
      setCouponDiscount({ code, percent: res.discount_percent });
      toast.success(`Coupon ${code} applied (${res.discount_percent}% off)`);
    } else {
      setCouponDiscount(null);
      toast.error(res.message || "Invalid coupon code");
    }
  };

  // Checkout Execution
  const handleExecuteCheckout = async () => {
    if (cart.length === 0) {
      toast.error("Your cart is empty. Add products before checking out.");
      return;
    }
    setCheckoutSubmitting(true);
    try {
      const fallbackAddr = {
        name: addressDraft.name,
        phone: addressDraft.phone,
        street: addressDraft.street,
        city: addressDraft.city,
        county: addressDraft.county,
        postal_code: addressDraft.postal_code,
      };
      const chosenAddr = addresses.find((a) => a.id === selectedAddressId) || fallbackAddr;

      const payload: CheckoutOrder = {
        shipping_address: {
          first_name: chosenAddr.name ? chosenAddr.name.split(" ")[0] : "",
          last_name: chosenAddr.name ? chosenAddr.name.split(" ").slice(1).join(" ") : "",
          email: user?.email || "",
          phone: chosenAddr.phone || mpesaPhone,
          address: chosenAddr.street || "",
          city: chosenAddr.city || "",
          county: chosenAddr.county || "",
          postal_code: chosenAddr.postal_code || "",
        },
        payment_method: paymentMethodType,
        payment_method_id: paymentMethodType === "card" ? selectedPaymentMethodId || undefined : undefined,
        delivery_method: deliveryMethod,
        items: cart.map((c) => ({
          product_id: c.productId,
          variant_id: c.variantId,
          quantity: c.quantity,
        })),
        total_kes: cartTotal,
        coupon_code: couponDiscount?.code,
        notes: "Direct order via BeeYield Shop Dashboard",
        idempotency_key: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      };

      const res = await initializeCheckout(payload);

      if (paymentMethodType === "mpesa") {
        setMpesaModalData({
          orderId: res.order_id,
          orderNumber: res.order_number,
          amount: cartTotal,
          phone: mpesaPhone || chosenAddr.phone || "",
          checkoutRequestId: res.checkout_request_id || (res.payment_info as any)?.CheckoutRequestID,
          idempotencyKey: payload.idempotency_key,
        });
        setShowMpesaModal(true);
        setShowCheckoutForm(false);
        return;
      }

      // Card flow: NEVER mark paid or toast "Order confirmed!" without real Stripe settlement
      if (hasStripePublishableKey) {
        const lineItems = couponDiscount
          ? []
          : [
              ...cart.map((item) => ({
                name: `${item.name} (${item.size})`,
                unit_amount: Math.max(50, Math.round(item.price * 100)),
                quantity: item.quantity,
              })),
              ...(shippingCost > 0 ? [{ name: "Shipping", unit_amount: Math.round(shippingCost * 100), quantity: 1 }] : []),
              ...(serviceFee > 0 ? [{ name: "Service Fee (2.5%)", unit_amount: Math.round(serviceFee * 100), quantity: 1 }] : []),
              ...(taxAmount > 0 ? [{ name: "VAT (16%)", unit_amount: Math.round(taxAmount * 100), quantity: 1 }] : []),
            ];

        setStripeCheckoutOrder({
          orderId: res.order_id,
          orderNumber: res.order_number,
          amount: cartTotal,
          email: user?.email || undefined,
          items: lineItems,
        });
        setShowCheckoutForm(false);
        return;
      }

      toast.info(
        `Order #${res.order_number} saved as Payment Pending. Complete card payment at Checkout or pay via M-Pesa.`
      );
      setShowCheckoutForm(false);
      void loadAllData();
      setActiveTab("orders");
    } catch (e: any) {
      toast.error(e?.message || "Failed to process checkout. Please retry.");
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleMpesaDashboardSuccess = (result: MpesaPaymentStatusResponse) => {
    setShowMpesaModal(false);
    void autoSyncRecord({
      deviceId: "shop-client",
      kind: "shop_order" as any,
      recordId: result.order_id || result.order_number || "order",
      hiveLabel: "Kibwezi Apiary Stand",
      title: `Shop Order #${result.order_number}`,
      summary: `M-Pesa payment confirmed (Ref: ${result.mpesa_code})`,
      status: "completed",
      occurredAt: new Date().toISOString(),
      metrics: {
        total: result.amount || cartTotal,
        items_count: cart.length,
      },
    });

    toast.success(`⚡ Payment confirmed! Order #${result.order_number} marked as Paid.`);
    clearCart();
    void loadAllData();
    setActiveTab("orders");
  };

  // Download PDF Invoice / Receipt (strictly from real order data)
  const handleDownloadInvoice = (order: Order) => {
    try {
      const itemsList = (order.items && order.items.length > 0)
        ? order.items.map((i) => `${i.quantity}x ${i.product_name} (${i.variant_size || "Standard"}) — KES ${(i.total_price || i.unit_price * i.quantity).toLocaleString()}`)
        : ["No item details available"];

      const recipientName =
        order.shipping_address?.name ||
        [order.shipping_address?.first_name, order.shipping_address?.last_name].filter(Boolean).join(" ") ||
        user?.email ||
        "Customer";

      const deliveryAddressParts = [
        order.shipping_address?.address || order.shipping_address?.street,
        order.shipping_address?.city,
        order.shipping_address?.county,
      ].filter(Boolean);

      downloadReportPdf({
        title: `BeeYield Invoice #${order.order_number || order.id.slice(-8).toUpperCase()}`,
        subtitle: "BeeYield Shop Sales Receipt",
        badge: `Status: ${(order.status || "Pending").toUpperCase()}`,
        fileName: `BeeYield-Invoice-${order.order_number || order.id}.pdf`,
        meta: [
          { label: "Order Number", value: order.order_number || order.id },
          { label: "Date Placed", value: order.created_at?.slice(0, 10) || "—" },
          { label: "Customer", value: recipientName },
          { label: "Payment Method", value: (order.payment_method || "M-Pesa").toUpperCase() },
          { label: "Payment Status", value: isOrderPaid(order) ? "PAID" : "PENDING" },
          { label: "Total Amount", value: `KES ${(order.total_kes || order.total_amount).toLocaleString()}` },
        ],
        sections: [
          {
            type: "list",
            heading: "Purchased Line Items",
            items: itemsList,
          },
          {
            type: "kv",
            heading: "Payment & Fulfillment Summary",
            rows: [
              ["Order Reference", order.order_number || order.id],
              ["Payment Status", isOrderPaid(order) ? "Settled" : "Awaiting Payment"],
              ...(order.mpesa_code ? [["M-Pesa Reference", order.mpesa_code] as [string, string]] : []),
              ["Order Status", (order.status || "pending").toUpperCase()],
            ],
          },
          {
            type: "text",
            heading: "Delivery Details",
            body: `Destination: ${deliveryAddressParts.length > 0 ? deliveryAddressParts.join(", ") : "Not specified"}. Contact: ${order.shipping_address?.phone || "—"}.`,
          },
        ],
        footer: "BeeYield Shop · Official Order Receipt",
      });
      toast.success("Downloaded official PDF receipt");
    } catch {
      toast.error("Failed to generate PDF");
    }
  };

  // Live Telemetry Modal Handler
  const handleOpenTrackingModal = async (order: Order) => {
    setLiveTrackingModalOrder(order);
    setLiveTrackingInfo(null);
    setIsLoadingTracking(true);
    try {
      const info = await getOrderTracking(order.order_number || order.id);
      setLiveTrackingInfo(info);
    } catch {
      setLiveTrackingInfo(null);
    } finally {
      setIsLoadingTracking(false);
    }
  };

  // Tracking Quick Search (no fake placeholder orders on miss)
  const handleQuickTrack = async () => {
    const trimmed = quickTrackQuery.trim();
    if (!trimmed) {
      setQuickTrackError("Please enter an order number or order ID.");
      return;
    }
    setQuickTrackError(null);
    const q = trimmed.toLowerCase();
    const found = orders.find(
      (o) =>
        o.id.toLowerCase() === q ||
        (o.order_number && o.order_number.toLowerCase() === q) ||
        o.id.toLowerCase().includes(q) ||
        (o.order_number && o.order_number.toLowerCase().includes(q))
    );
    if (found) {
      setTrackingResult(found);
      setExpandedOrderId(found.id);
      setActiveTab("orders");
      await handleOpenTrackingModal(found);
      toast.success(`Found order #${found.order_number || found.id}`);
      return;
    }

    setIsLoadingTracking(true);
    try {
      const fetchedOrder = await getOrder(trimmed);
      setOrders((prev) => (prev.some((o) => o.id === fetchedOrder.id) ? prev : [fetchedOrder, ...prev]));
      setTrackingResult(fetchedOrder);
      setExpandedOrderId(fetchedOrder.id);
      setActiveTab("orders");
      await handleOpenTrackingModal(fetchedOrder);
      toast.success(`Found order #${fetchedOrder.order_number || fetchedOrder.id}`);
    } catch {
      setTrackingResult(null);
      setQuickTrackError(`Order not found matching "${trimmed}".`);
      toast.error("Order not found matching that order number or ID.");
    } finally {
      setIsLoadingTracking(false);
    }
  };

  // Wishlist Sync Handlers (delegating to canonical WishlistContext)
  const handleToggleWishlist = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const existing = wishlist.find((w) => w.id === productId);
    contextToggleWishlist({
      id: productId,
      name: prod?.name || existing?.name || "BeeYield Product",
      description: prod?.description || existing?.description || "",
      price: prod?.variants?.[0]?.price_kes ?? existing?.price ?? 0,
      image: prod?.images?.[0] || existing?.image,
      category: prod?.category || existing?.category || "honey",
      badge: prod?.badge ?? existing?.badge ?? null,
      inStock: prod ? prod.is_active : true,
      added_at: existing?.added_at || new Date().toISOString(),
    });
  };

  const handleMoveWishlistToCart = (item: WishlistItem) => {
    const prod = products.find((p) => p.id === item.id);
    if (prod) {
      addToCart(prod, 0);
    } else {
      cartAddToCart({
        productId: item.id,
        variantId: "default",
        name: item.name,
        description: item.description || "",
        size: "Standard",
        price: item.price,
        quantity: 1,
        image: item.image,
        badge: item.badge ?? null,
        category: item.category || "honey",
      });
    }
  };

  // Customer Profile Database Save Handler
  const handleSaveProfile = async () => {
    if (!profileDraft.full_name.trim()) {
      toast.error("Please enter your full name");
      return;
    }
    if (!profileDraft.phone.trim()) {
      toast.error("Please enter your phone number");
      return;
    }
    setIsSavingProfile(true);
    try {
      const updated = await updateCustomerProfile(profileDraft);
      setCustomerProfile(updated);
      setShowProfileModal(false);
      toast.success("Profile saved successfully! 👤");
    } catch (e: any) {
      toast.error(e?.message || "Failed to save profile");
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Support Ticket Database Submission Handler
  const handleSubmitTicket = async () => {
    if (!ticketDraft.subject.trim()) {
      toast.error("Please enter an inquiry subject");
      return;
    }
    if (!ticketDraft.message.trim()) {
      toast.error("Please describe your question or issue");
      return;
    }
    setIsSubmittingTicket(true);
    try {
      const newTkt = await submitSupportTicket(ticketDraft);
      setSupportTickets((prev) => [newTkt, ...prev]);
      setShowTicketModal(false);
      setTicketDraft({
        subject: "",
        category: "general",
        order_id: "",
        message: "",
      });
      toast.success(`Support ticket #${newTkt.ticket_number} submitted and synced with database! 🎫`);
    } catch (e: any) {
      toast.error(e?.message || "Failed to submit support ticket");
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  // Delete Confirmation Handler
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, id } = deleteTarget;
    setDeleteTarget(null);

    if (type === "order") {
      try {
        await cancelOrder(id);
        setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status: "cancelled" } : o)));
        toast.success("Order cancelled");
      } catch {
        toast.error("Failed to cancel order");
      }
    } else if (type === "address") {
      try {
        await deleteAddress(id);
        setAddresses((prev) => prev.filter((a) => a.id !== id));
        toast.success("Address deleted");
      } catch {
        toast.error("Failed to delete address");
      }
    } else if (type === "payment") {
      try {
        await deletePaymentMethod(id);
        setPaymentMethods((prev) => prev.filter((p) => p.id !== id));
        toast.success("Payment method removed");
      } catch {
        toast.error("Failed to delete payment method");
      }
    }
  };

  // Filtered Lists
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = productCategory === "all" || p.category.toLowerCase() === productCategory.toLowerCase();
      const matchQuery =
        !searchQuery ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.category.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [products, productCategory, searchQuery]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchStatus =
        orderStatusFilter === "all" || o.status.toLowerCase() === orderStatusFilter.toLowerCase();
      const matchQuery =
        !searchQuery ||
        o.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.order_number && o.order_number.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.shipping_address?.city && o.shipping_address.city.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchStatus && matchQuery;
    });
  }, [orders, orderStatusFilter, searchQuery]);

  // Status Badge Tone
  const getStatusBadge = (status: string) => {
    const s = status.toLowerCase();
    switch (s) {
      case "delivered":
      case "completed":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "processing":
      case "shipped":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
      case "pending":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      case "cancelled":
        return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  const TABS: { id: TabType; label: string; badge?: number; icon: any; description: string }[] = useMemo(() => [
    { id: "overview", label: "Store Overview", icon: ShoppingBag, description: "Metrics, quick tracking & featured catalog" },
    { id: "orders", label: "Orders & Tracking", badge: orders.length, icon: Truck, description: "Consignment ledger & live cold-chain data" },
    { id: "products", label: "Products Catalog", badge: products.length, icon: Package, description: "Honey, equipment, hardware & merch" },
    { id: "checkout", label: "Cart & Checkout", badge: cart.length, icon: ShoppingBag, description: "Review items, promo vouchers & M-Pesa push" },
    { id: "addresses", label: "Saved Addresses", badge: addresses.length, icon: MapPin, description: "Delivery locations & dispatch points" },
    { id: "payments", label: "Payment Methods", badge: paymentMethods.length, icon: CreditCard, description: "Vaulted EMV cards & M-Pesa records" },
    { id: "wishlist", label: "Wishlist", badge: wishlist.length, icon: Heart, description: "Saved apiary products & quick move to cart" },
    { id: "profile", label: "Customer Profile", icon: User, description: "Account info & customer statistics" },
    { id: "support", label: "Help & Support", badge: supportTickets.length, icon: HelpCircle, description: "Inquiries & support tickets" },
    { id: "assistant", label: "CEBA AI Assistant", icon: Sparkles, description: "Orders, delivery tracking & payment help" },
  ], [orders.length, products.length, cart.length, addresses.length, paymentMethods.length, wishlist.length, supportTickets.length]);

  const shopCategories = useMemo(
    () => [
      {
        title: "COMMERCE & CATALOG",
        items: [
          { id: "overview" as TabType, label: "Store Overview", icon: ShoppingBag, description: "Metrics, quick tracking & featured honey" },
          { id: "products" as TabType, label: "Products Catalog", badge: products.length, icon: Package, description: "Honey, equipment, hardware & merch" },
          { id: "checkout" as TabType, label: "Cart & Checkout", badge: cart.length, icon: ShoppingBag, description: "Review items, promo vouchers & M-Pesa push" },
          { id: "wishlist" as TabType, label: "Saved Wishlist", badge: wishlist.length, icon: Heart, description: "Saved apiary products & quick move to cart" },
        ],
      },
      {
        title: "ORDERS & LOGISTICS",
        items: [
          { id: "orders" as TabType, label: "Orders & Tracking", badge: orders.length, icon: Truck, description: "Consignment ledger & live cold-chain data" },
          { id: "addresses" as TabType, label: "Delivery Addresses", badge: addresses.length, icon: MapPin, description: "Delivery locations & dispatch points" },
          { id: "payments" as TabType, label: "Payment Methods", badge: paymentMethods.length, icon: CreditCard, description: "Vaulted EMV cards & M-Pesa records" },
        ],
      },
      {
        title: "ACCOUNT & SUPPORT",
        items: [
          { id: "profile" as TabType, label: "Customer Profile", icon: User, description: "Account info & customer statistics" },
          { id: "assistant" as TabType, label: "CEBA AI Assistant", icon: Sparkles, description: "Orders, delivery tracking & payment help" },
          { id: "support" as TabType, label: "Help & Support", badge: supportTickets.length, icon: HelpCircle, description: "Inquiries & support tickets" },
        ],
      },
    ],
    [products.length, cart.length, wishlist.length, orders.length, addresses.length, paymentMethods.length, supportTickets.length]
  );

  const filteredShopCategories = useMemo(() => {
    const q = viewsSearchQuery.trim().toLowerCase();
    if (!q) return shopCategories;
    return shopCategories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (it) =>
            it.label.toLowerCase().includes(q) ||
            it.description.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [shopCategories, viewsSearchQuery]);

  const currentTabItem = useMemo(() => {
    return TABS.find((t) => t.id === activeTab) || TABS[0];
  }, [TABS, activeTab]);

  const CurrentTabIcon = currentTabItem?.icon || ShoppingBag;

  if (!isOpen && !embedded) return null;

  const mainContent = (
    <div className="space-y-6">
      {/* 1. Top Header Matching BeeYield Dashboard Header with dropdown on the left */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        {/* Left: Views Directory Dropdown & Store Branding */}
        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap sm:flex-nowrap">
          {/* Shop Views Directory Dropdown - Matching BeeYield Dashboard Dropdown 1:1 */}
          <DropdownMenu open={isViewDropdownOpen} onOpenChange={setIsViewDropdownOpen}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 sm:gap-2.5 h-10 px-3 sm:px-3.5 bg-card border border-border hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/20 dark:hover:bg-stone-800/80 rounded-2xl transition-all group outline-none shrink-0 shadow-xs text-foreground active:scale-95 touch-manipulation cursor-pointer"
                title="Shop Views Directory"
                aria-label="Shop Views Directory"
              >
                <div className="w-6 h-6 rounded-lg bg-amber-500/10 dark:bg-amber-500/20 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <CurrentTabIcon className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs sm:text-sm font-bold tracking-tight text-foreground flex items-center gap-1.5 leading-none">
                  <span className="truncate max-w-[120px] sm:max-w-[180px] pointer-events-none select-none">
                    {currentTabItem?.label || "Store Overview"}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground group-hover:text-amber-500 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={8}
              className="w-[min(calc(100vw-24px),340px)] sm:w-84 max-h-[75vh] overflow-y-auto rounded-3xl border border-border p-3 shadow-2xl bg-card/98 backdrop-blur-2xl text-foreground z-50 custom-scrollbar ring-1 ring-black/5 dark:ring-white/5 animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 touch-pan-y"
            >
              {/* Search views input */}
              <div className="p-1 mb-2.5 border-b border-border/50">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={viewsSearchQuery}
                    onChange={(e) => setViewsSearchQuery(e.target.value)}
                    placeholder="Search shop views..."
                    aria-label="Search shop views"
                    className="w-full bg-muted/70 border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/30 transition-all"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
              </div>

              {filteredShopCategories.length === 0 ? (
                <p className="px-3 py-4 text-xs text-muted-foreground text-center">
                  No view matches “{viewsSearchQuery}”.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredShopCategories.map((category) => (
                    <div key={category.title} className="space-y-1">
                      <p className="px-2.5 mb-1 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
                        {category.title}
                      </p>
                      <div className="space-y-0.5">
                        {category.items.map((item) => {
                          const ItemIcon = item.icon;
                          const isActive = activeTab === item.id;
                          return (
                            <DropdownMenuItem
                              key={item.id}
                              onSelect={() => {
                                setIsViewDropdownOpen(false);
                                startTransition(() => {
                                  setActiveTab(item.id);
                                });
                              }}
                              className={cn(
                                "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs cursor-pointer transition-all touch-manipulation",
                                isActive
                                  ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold border border-amber-500/30 shadow-xs"
                                  : "text-foreground hover:bg-muted/70 hover:text-amber-600 dark:hover:text-amber-400 active:bg-amber-500/10",
                              )}
                            >
                              <ItemIcon className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400 pointer-events-none" />
                              <div className="truncate flex-1 pointer-events-none select-none">
                                <span className="font-medium">{item.label}</span>
                                <p className="text-xs text-muted-foreground line-clamp-1">{item.description}</p>
                              </div>
                              {item.badge !== undefined && item.badge > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
                                  {item.badge}
                                </span>
                              )}
                              {isActive && (
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 pointer-events-none" />
                              )}
                            </DropdownMenuItem>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-foreground">
                Shop <span className="text-honey">Storefront</span>
              </h1>
              <Badge
                variant="outline"
                className="hidden sm:inline-flex text-xs uppercase font-mono tracking-wider bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
              >
                {isDedicatedBackend ? "Dedicated Shop DB" : "Shop Partition"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <span>Direct apiculture orders & verified dispatch</span>
              {shopUser ? (
                <span className="font-mono text-emerald-400 font-medium">· {shopUser.email}</span>
              ) : (
                <span className="font-mono text-amber-500/90">· Guest Session</span>
              )}
            </p>
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/shop"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold shadow-xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-honey" />
            <span>Back to Shop</span>
          </Link>
          <Link
            to="/"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold shadow-xs transition-colors"
            title="Home"
          >
            <Home className="w-3.5 h-3.5 text-emerald-500" />
            <span className="hidden sm:inline">Home</span>
          </Link>

          {/* Cart Shortcut Button with Badge */}
          <button
            type="button"
            onClick={() => setActiveTab("checkout")}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            title="Cart & Checkout"
          >
            <ShoppingBag className="w-4 h-4 text-honey" />
            <span className="hidden sm:inline">Cart</span>
            {cart.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-xs font-bold bg-honey text-primary-foreground">
                {cart.length}
              </span>
            )}
          </button>

          {/* Compact Ask CEBA AI Slide-Over Trigger */}
          <button
            type="button"
            onClick={() => openCebaDrawer()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold shadow-xs transition-colors cursor-pointer"
            title="Ask CEBA AI about your orders, tracking & payments"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Ask CEBA</span>
          </button>

          {/* Shop Customer Account Bar (Separate from BeeYield Beekeeper Session) */}
          {isShopAuthenticated && shopUser ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-honey/40 bg-honey/10 hover:bg-honey/20 transition-all text-left shadow-xs cursor-pointer"
                  title="Shop Customer Profile & Settings"
                >
                  {shopUser.avatar_url ? (
                    <img
                      src={shopUser.avatar_url}
                      alt={shopUser.full_name}
                      className="w-7 h-7 rounded-lg object-cover border border-honey/30"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-honey/20 text-honey flex items-center justify-center font-bold text-xs">
                      {shopUser.full_name?.slice(0, 2).toUpperCase() || "SC"}
                    </div>
                  )}
                  <div className="hidden md:block text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-foreground truncate max-w-[120px]">{shopUser.full_name}</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Store Account Active" />
                    </div>
                    <p className="text-xs text-muted-foreground truncate max-w-[130px] font-mono">{shopUser.email || "Shop Customer"}</p>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground ml-0.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 p-2 bg-card/95 backdrop-blur-xl border border-border shadow-xl rounded-xl z-50">
                <DropdownMenuLabel className="p-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-foreground truncate">{shopUser.full_name}</p>
                    <Badge variant="outline" className="text-[11px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30 uppercase">
                      {shopUser.role || "Customer"}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate font-mono mt-0.5">{shopUser.email}</p>
                  <div className="flex items-center gap-1 mt-1.5 text-xs text-emerald-400 font-mono">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Shop Account · Active</span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setActiveTab("orders")} className="cursor-pointer text-xs flex items-center gap-2">
                  <Truck className="w-3.5 h-3.5 text-honey" />
                  <span>My Orders ({orders.length})</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab("addresses")} className="cursor-pointer text-xs flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-blue-400" />
                  <span>Delivery Addresses ({addresses.length})</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab("payments")} className="cursor-pointer text-xs flex items-center gap-2">
                  <CreditCard className="w-3.5 h-3.5 text-purple-400" />
                  <span>Payment Methods ({paymentMethods.length})</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab("wishlist")} className="cursor-pointer text-xs flex items-center gap-2">
                  <Heart className="w-3.5 h-3.5 text-rose-400" />
                  <span>Saved Wishlist ({wishlist.length})</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab("profile")} className="cursor-pointer text-xs flex items-center gap-2">
                  <User className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Customer Profile Settings</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await shopSignOut();
                    void loadAllData();
                    toast.success("Signed out successfully");
                  }}
                  className="cursor-pointer text-xs flex items-center gap-2 text-rose-500 hover:text-rose-400 focus:text-rose-400 focus:bg-rose-500/10 font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" />
                  <span>Sign Out (Shop Account)</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthModalTab("signin");
                setIsAuthModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-card border border-border hover:border-honey/60 hover:bg-honey/10 text-foreground text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-honey" />
              <span>Customer Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadAllData()}
            disabled={loading}
            className="p-2 rounded-xl border border-border hover:bg-card text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Refresh Shop Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-honey" : ""}`} />
          </button>
          <button
            onClick={() => {
              setActiveTab("checkout");
              setShowCheckoutForm(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-500/40 cursor-pointer"
            title="Create Order"
          >
            <Plus className="w-4 h-4 text-white stroke-[2.5]" />
            <span className="text-white">Create Order</span>
          </button>
          {!embedded && onClose && (
            <button
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-lg border border-border hover:bg-card cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Prominent Store Banner Matching InspectionsPage */}
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <ShoppingBag className="w-5 h-5 text-white stroke-[2.5]" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-white">
              Direct Apiary Storefront & Supplies
            </h3>
            <p className="text-xs text-emerald-200/90 mt-0.5">
              Order verified Kibwezi Acacia Honey, BeeHUB IoT devices, or track your live dispatches.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab("products")}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-400/50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-white stroke-[2.5]" />
            <span className="text-white">Browse Products Catalog</span>
          </button>
        </div>
      </div>


      {/* 3. Stats Grid Matching InspectionsPage */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total orders", value: paidOrders.length, icon: Package, tone: "text-honey" },
          { label: "Active shipments", value: activeOrdersCount, icon: Truck, tone: "text-emerald-400" },
          { label: "Products catalog", value: products.length, icon: ShoppingBag, tone: "text-blue-400" },
          { label: "Lifetime spent", value: `KES ${totalSpentKes.toLocaleString()}`, icon: CreditCard, tone: "text-purple-400" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{s.label}</span>
              <s.icon className={`w-4 h-4 ${s.tone}`} />
            </div>
            <p className={`mt-2 font-display text-2xl sm:text-3xl font-bold ${s.tone}`}>{s.value}</p>
          </div>
        ))}
      </div>


      {/* 6. TAB CONTENT RENDERING */}

      {/* ========== TAB: OVERVIEW ========== */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Quick Track Bar */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
              <Truck className="w-4 h-4 text-emerald-500" /> Quick Package & Order Tracking
            </h3>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  value={quickTrackQuery}
                  onChange={(e) => {
                    setQuickTrackQuery(e.target.value);
                    if (quickTrackError) setQuickTrackError(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && handleQuickTrack()}
                  placeholder="Enter order number or order ID..."
                  className="w-full bg-background border border-border rounded-lg pl-9 pr-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={handleQuickTrack}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                Track Now
              </button>
            </div>
            {quickTrackError && (
              <p className="text-xs text-rose-500 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{quickTrackError}</span>
              </p>
            )}
          </div>

          {/* Buyer Account & Wallet Overview */}
          <ShopCardWidget
            onCardSelect={(card) => {
              setSelectedPaymentMethodId(card.id);
            }}
            onAddCardClick={() => {
              setActiveTab("payments");
              setPaymentFormType("card");
              setShowPaymentForm(true);
            }}
          />

          {/* Featured Honey Varieties */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-honey" /> Pure Acacia Honey Varieties (Kibwezi Origin)
              </h3>
              <button
                onClick={() => setActiveTab("products")}
                className="text-xs text-honey hover:underline flex items-center gap-1 font-semibold"
              >
                View Full Catalog <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {products.slice(0, 4).map((p) => {
                const firstVar = p.variants?.[0] || { size: "500g", price_kes: 500 };
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between hover:border-honey/40 transition-all shadow-sm"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-full border border-honey/30 bg-honey/10 text-xs font-bold text-honey">
                          {p.badge || "Acacia Honey"}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleWishlist(p.id)}
                          className={`transition-colors ${
                            wishlist.some((w) => w.id === p.id)
                              ? "text-rose-500 fill-rose-500"
                              : "text-muted-foreground hover:text-rose-500"
                          }`}
                          title={wishlist.some((w) => w.id === p.id) ? "Remove from Wishlist" : "Save to Wishlist"}
                        >
                          <Heart className={`w-4 h-4 ${wishlist.some((w) => w.id === p.id) ? "fill-rose-500" : ""}`} />
                        </button>
                      </div>
                      <h4 className="font-bold text-sm text-foreground">{p.name}</h4>
                      <p className="text-xs text-muted-foreground line-clamp-2">{p.description}</p>
                    </div>

                    <div className="pt-3 border-t border-border/50 mt-3 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-muted-foreground">{firstVar.size}</span>
                        <p className="font-display font-bold text-base text-foreground">
                          KES {firstVar.price_kes.toLocaleString()}
                        </p>
                      </div>
                      <button
                        onClick={() => addToCart(p, 0)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Orders Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <Package className="w-4 h-4 text-emerald-500" /> Recent Order Ledger
              </h3>
              <button
                onClick={() => setActiveTab("orders")}
                className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
              >
                All Orders ({orders.length}) <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {orders.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-border bg-card/40">
                <Package className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                <p className="text-xs font-semibold text-foreground">No orders placed yet</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Browse our pure acacia honey or IoT sensor hardware to place your first order.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {orders.slice(0, 3).map((o) => (
                  <div
                    key={o.id}
                    className="p-3.5 rounded-xl border border-border bg-card flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`px-2 py-0.5 rounded-full border text-xs font-bold ${isOrderPaid(o) ? getStatusBadge(o.status) : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"}`}>
                        {isOrderPaid(o) ? `PAID · ${o.status.toUpperCase()}` : "PAYMENT PENDING"}
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        {o.order_number || o.id}
                      </span>
                      <span className="text-muted-foreground">
                        {o.created_at?.slice(0, 10)}
                      </span>
                      <span className="text-muted-foreground font-medium">
                        {o.shipping_address?.city || o.shipping_address?.address || "—"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-foreground">
                        KES {(o.total_kes || o.total_amount).toLocaleString()}
                      </span>
                      {!isOrderPaid(o) && o.status !== "cancelled" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMpesaModalData({
                              orderId: o.id,
                              orderNumber: o.order_number || o.id,
                              amount: o.total_kes || o.total_amount,
                              phone: o.shipping_address?.phone || mpesaPhone,
                              idempotencyKey: o.idempotency_key,
                            });
                            setShowMpesaModal(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs transition-colors"
                        >
                          Pay Now
                        </button>
                      )}
                      <button
                        onClick={() => handleDownloadInvoice(o)}
                        className="p-1.5 rounded-lg border border-border hover:bg-card text-honey"
                        title="Download Receipt PDF"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== TAB: ORDERS & TRACKING ========== */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          {/* Status Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {["all", "pending", "processing", "shipped", "delivered", "cancelled"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border ${
                    orderStatusFilter === st
                      ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                      : "bg-card border-border text-muted-foreground hover:border-honey/40"
                  }`}
                >
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search orders..."
                className="w-full bg-card border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Orders Accordion List */}
          {loading ? (
            <div className="py-16 text-center text-muted-foreground text-sm flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-honey" /> Loading orders...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="py-16 text-center rounded-2xl border border-dashed border-border/80 bg-card/40 p-8">
              <Package className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-60" />
              <h3 className="font-display text-base font-bold text-foreground">No Orders Found</h3>
              <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
                No orders match your filter criteria. Create your first direct honey order below.
              </p>
              <button
                onClick={() => setActiveTab("products")}
                className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-md hover:bg-emerald-500"
              >
                Browse Catalog
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOrders.map((o) => {
                const isExpanded = expandedOrderId === o.id;
                return (
                  <div
                    key={o.id}
                    className="rounded-xl border border-border bg-card overflow-hidden transition-all hover:border-honey/30"
                  >
                    <div className="w-full p-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isExpanded ? null : o.id)}
                        className="flex flex-wrap items-center gap-3 text-left flex-1 min-w-0"
                      >
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${isOrderPaid(o) ? getStatusBadge(o.status) : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"}`}>
                          {isOrderPaid(o) ? `PAID · ${o.status.toUpperCase()}` : "PAYMENT PENDING"}
                        </span>
                        <span className="font-mono font-bold text-sm text-foreground">
                          {o.order_number || o.id}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {o.created_at?.slice(0, 10)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {o.shipping_address?.city ? `Ship to: ${o.shipping_address.city}` : o.shipping_address?.address || "—"}
                        </span>
                        <span className="text-xs text-honey font-bold">
                          KES {(o.total_kes || o.total_amount).toLocaleString()}
                        </span>
                        <span className="text-[11px] text-muted-foreground font-mono">
                          {(o.payment_method || "mpesa").toUpperCase()}
                        </span>
                      </button>

                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => handleDownloadInvoice(o)}
                          className="p-1.5 rounded-lg border border-border hover:border-honey/50 hover:bg-honey/10 text-muted-foreground hover:text-honey transition-colors text-xs flex items-center gap-1"
                          title="Download Receipt PDF"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline text-[11px]">PDF Receipt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedOrderId(isExpanded ? null : o.id)}
                          className="text-[11px] text-muted-foreground hover:text-foreground px-2 py-1"
                        >
                          {isExpanded ? "Hide" : "Details"}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Order Details */}
                    {isExpanded && (() => {
                      const orderStatus = (o.status || "pending").toLowerCase();
                      const paid = isOrderPaid(o);
                      const isCancelled = orderStatus === "cancelled";
                      const isPacked = !isCancelled && ["processing", "shipped", "in_transit", "dispatched", "delivered", "completed"].includes(orderStatus);
                      const isInTransit = !isCancelled && ["shipped", "in_transit", "dispatched", "delivered", "completed"].includes(orderStatus);
                      const isDelivered = !isCancelled && ["delivered", "completed"].includes(orderStatus);

                      return (
                      <div className="border-t border-border p-4 space-y-4 text-xs bg-background/50">
                        {/* Tracking Timeline */}
                        <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 space-y-3">
                          <h4 className="font-bold text-xs text-foreground flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-emerald-500" /> Order Fulfillment Timeline
                          </h4>
                          {isCancelled ? (
                            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>This order was cancelled on {o.created_at?.slice(0, 10) || "—"}.</span>
                            </div>
                          ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                            <div className="p-2 rounded-lg bg-card border border-border">
                              {paid ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                              ) : (
                                <Clock className="w-4 h-4 text-amber-500 mx-auto mb-1" />
                              )}
                              <p className="font-bold">{paid ? "Payment Confirmed" : "Order Placed"}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {paid ? (o.created_at?.slice(0, 10) || "Settled") : "Awaiting payment"}
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-card border border-border">
                              {isPacked ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                              ) : (
                                <Clock className="w-4 h-4 text-muted-foreground mx-auto mb-1" />
                              )}
                              <p className="font-bold">Order Packed</p>
                              <p className="text-[11px] text-muted-foreground">
                                {isPacked ? "Prepared for dispatch" : "Pending"}
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-card border border-border">
                              {isInTransit ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                              ) : (
                                <Clock className="w-4 h-4 text-muted-foreground mx-auto mb-1" />
                              )}
                              <p className="font-bold">In Transit</p>
                              <p className="text-[11px] text-muted-foreground">
                                {isInTransit ? "With carrier" : "Awaiting dispatch"}
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-card border border-border">
                              {isDelivered ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                              ) : (
                                <Package className="w-4 h-4 text-muted-foreground mx-auto mb-1" />
                              )}
                              <p className="font-bold">Delivered</p>
                              <p className="text-[11px] text-muted-foreground">
                                {isDelivered ? "Completed" : "Pending"}
                              </p>
                            </div>
                          </div>
                          )}
                        </div>

                        {/* Order Line Items */}
                        <div className="space-y-2">
                          <h5 className="font-semibold text-muted-foreground uppercase text-xs tracking-wider">
                            Purchased Honey & Hardware Line Items
                          </h5>
                          <div className="rounded-lg border border-border bg-card divide-y divide-border">
                            {(o.items && o.items.length > 0) ? (
                              o.items.map((it, idx) => (
                                <div key={idx} className="p-2.5 flex items-center justify-between text-xs">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-md bg-honey/10 flex items-center justify-center text-honey font-bold text-xs">
                                      {it.quantity}x
                                    </div>
                                    <div>
                                      <p className="font-bold text-foreground">{it.product_name}</p>
                                      <p className="text-xs text-muted-foreground">{it.variant_size || "Standard"}</p>
                                    </div>
                                  </div>
                                  <p className="font-bold text-foreground">
                                    KES {(it.total_price || it.unit_price * it.quantity).toLocaleString()}
                                  </p>
                                </div>
                              ))
                            ) : (
                              <div className="p-2.5 flex items-center justify-between text-xs">
                                <span className="font-medium text-muted-foreground italic">No item details</span>
                                <span className="font-bold text-foreground">KES {(o.total_kes || o.total_amount).toLocaleString()}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Shipping & Payment Meta */}
                        <div className="grid md:grid-cols-2 gap-3 pt-2">
                          <div className="p-3 rounded-lg border border-border bg-card space-y-1">
                            <span className="text-xs uppercase font-bold text-muted-foreground flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-rose-500" /> Delivery Address
                            </span>
                            <p className="font-bold text-foreground">{o.shipping_address?.name || "—"}</p>
                            <p className="text-muted-foreground">{o.shipping_address?.address || "—"}</p>
                            <p className="text-muted-foreground">{o.shipping_address?.city || "—"}{o.shipping_address?.county ? `, ${o.shipping_address.county}` : ""}</p>
                            <p className="text-muted-foreground font-mono text-[11px]">{o.shipping_address?.phone || "—"}</p>
                          </div>

                          <div className="p-3 rounded-lg border border-border bg-card space-y-1">
                            <span className="text-xs uppercase font-bold text-muted-foreground flex items-center gap-1">
                              <CreditCard className="w-3 h-3 text-honey" /> Payment & Billing
                            </span>
                            <p className="font-bold text-foreground">Method: {(o.payment_method || "mpesa").toUpperCase()}</p>
                            <p className="text-muted-foreground">Order Total: KES {(o.total_kes || o.total_amount).toLocaleString()}</p>
                            <p className={`text-xs font-bold ${isOrderPaid(o) ? "text-emerald-500" : "text-amber-500"}`}>
                              Status: {isOrderPaid(o) ? `Paid${o.mpesa_code ? ` (Ref: ${o.mpesa_code})` : ""}` : "Awaiting Payment Confirmation"}
                            </p>
                          </div>
                        </div>

                        {/* Order Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                          {!isOrderPaid(o) && o.status.toLowerCase() !== "cancelled" && (
                            <button
                              type="button"
                              onClick={() => {
                                setMpesaModalData({
                                  orderId: o.id,
                                  orderNumber: o.order_number || o.id,
                                  amount: o.total_kes || o.total_amount,
                                  phone: o.shipping_address?.phone || mpesaPhone,
                                  idempotencyKey: o.idempotency_key,
                                });
                                setShowMpesaModal(true);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-amber-600 transition-colors shadow-xs"
                            >
                              <CreditCard className="w-3.5 h-3.5" /> Complete Payment (M-Pesa)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoice(o)}
                            className="px-3 py-1.5 rounded-lg border border-honey/50 text-honey flex items-center gap-1.5 hover:bg-honey/10 transition-colors"
                          >
                            <FileDown className="w-3.5 h-3.5" /> Download PDF Receipt
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenTrackingModal(o)}
                            className="px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 hover:bg-emerald-500/20 transition-colors"
                          >
                            <Truck className="w-3.5 h-3.5" /> Track Live Consignment
                          </button>
                          {["pending", "confirmed"].includes(o.status.toLowerCase()) && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  type: "order",
                                  id: o.id,
                                  title: `Cancel Order #${o.order_number || o.id}?`,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 transition-colors ml-auto"
                            >
                              Cancel Order
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========== TAB: PRODUCTS & CATALOG ========== */}
      {activeTab === "products" && (
        <div className="space-y-4">
          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {["all", "honey", "hardware", "merch", "education"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setProductCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all border ${
                    productCategory === cat
                      ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                      : "bg-card border-border text-muted-foreground hover:border-honey/40"
                  }`}
                >
                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products & sensors..."
                className="w-full bg-card border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Product Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProducts.map((p) => {
              const selectedVarIndex = selectedVariants[p.id] ?? 0;
              const variant = p.variants?.[selectedVarIndex] || {
                id: "default",
                size: "Standard",
                price_kes: 500,
                stock_quantity: 50,
              };

              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between hover:border-honey/40 transition-all shadow-sm space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full border border-honey/30 bg-honey/10 text-xs font-bold text-honey">
                        {p.category.toUpperCase()} {p.badge ? `· ${p.badge}` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleWishlist(p.id)}
                        className={`transition-colors ${
                          wishlist.some((w) => w.id === p.id)
                            ? "text-rose-500 fill-rose-500"
                            : "text-muted-foreground hover:text-rose-500"
                        }`}
                        title={wishlist.some((w) => w.id === p.id) ? "Remove from Wishlist" : "Save to Wishlist"}
                      >
                        <Heart className={`w-4 h-4 ${wishlist.some((w) => w.id === p.id) ? "fill-rose-500" : ""}`} />
                      </button>
                    </div>

                    <h4 className="font-bold text-sm text-foreground line-clamp-1">{p.name}</h4>
                    <p className="text-xs text-muted-foreground line-clamp-2">{p.description}</p>


                    {/* Variant Selector */}
                    {p.variants && p.variants.length > 1 && (
                      <div className="pt-1">
                        <label className="text-xs text-muted-foreground font-semibold">Select Size / Model:</label>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {p.variants.map((v, idx) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setSelectedVariants((prev) => ({ ...prev, [p.id]: idx }))}
                              className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                selectedVarIndex === idx
                                  ? "bg-honey text-white border-honey"
                                  : "bg-background border-border text-muted-foreground"
                              }`}
                            >
                              {v.size}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-border/50 flex items-center justify-between">
                    <div>
                      <span className="text-xs text-muted-foreground">{variant.size}</span>
                      <p className="font-display font-bold text-base text-foreground">
                        KES {variant.price_kes.toLocaleString()}
                      </p>
                    </div>
                    <button
                      onClick={() => addToCart(p, selectedVarIndex)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all border border-emerald-500/40"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add to Cart
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========== TAB: CART & PROGRESSIVE CHECKOUT ========== */}
      {activeTab === "checkout" && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-6">
            {/* Cart Items List */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-emerald-500" /> Active Cart ({cart.length} item{cart.length !== 1 ? "s" : ""})
                </h3>
                {cart.length > 0 && (
                  <button
                    onClick={clearCart}
                    className="text-xs text-rose-500 hover:underline flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Clear Cart
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="p-12 text-center rounded-xl border border-dashed border-border bg-card/40">
                  <ShoppingBag className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-50" />
                  <p className="font-bold text-foreground text-sm">Your cart is currently empty</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Add pure Kibwezi acacia honey or BeeHUB IoT hardware from our catalog.
                  </p>
                  <button
                    onClick={() => setActiveTab("products")}
                    className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                  >
                    Browse Catalog
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-border bg-card flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-honey/10 border border-honey/20 flex items-center justify-center text-honey font-bold text-xs shrink-0">
                          🍯
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.size} · KES {item.price.toLocaleString()} each
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        {/* Quantity Stepper */}
                        <div className="flex items-center border border-border rounded-lg bg-background overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.id, item.quantity, -1)}
                            className="px-2.5 py-1 text-xs hover:bg-card text-muted-foreground"
                          >
                            -
                          </button>
                          <span className="px-2.5 py-1 text-xs font-bold font-mono">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.id, item.quantity, 1)}
                            className="px-2.5 py-1 text-xs hover:bg-card text-muted-foreground"
                          >
                            +
                          </button>
                        </div>

                        <span className="font-display font-bold text-sm text-foreground w-20 text-right">
                          KES {(item.price * item.quantity).toLocaleString()}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          className="p-1.5 text-muted-foreground hover:text-rose-500 rounded-md"
                          title="Remove"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Checkout Form Card Matching InspectionsPage Form Design */}
              {cart.length > 0 && (
                <div className="rounded-xl border border-emerald-500/50 bg-card overflow-hidden shadow-lg transition-all mt-6">
                  <div className="bg-emerald-600 px-5 py-3.5 flex items-center justify-between text-white">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4 text-white stroke-[2.5]" />
                      </div>
                      <div>
                        <h2 className="font-display text-sm sm:text-base font-bold text-white tracking-wide">
                          Single-Page Progressive Checkout
                        </h2>
                        <p className="text-[11px] text-emerald-100">
                          Direct Settlement via M-Pesa or Card
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 space-y-4 text-xs">
                    {/* Delivery Method Toggle */}
                    <div className="p-3.5 rounded-xl border border-border bg-background space-y-2">
                      <span className="font-bold text-foreground">Select Delivery Preference:</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDeliveryMethod("delivery")}
                          className={`p-2.5 rounded-lg border text-left font-bold flex items-center justify-between ${
                            deliveryMethod === "delivery"
                              ? "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          <span>Direct Delivery (Kenya)</span>
                          <span className="text-xs font-normal">{cartSubtotal >= 5000 ? "FREE" : "KES 350"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeliveryMethod("pickup")}
                          className={`p-2.5 rounded-lg border text-left font-bold flex items-center justify-between ${
                            deliveryMethod === "pickup"
                              ? "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          <span>Kibwezi Apiary Pickup</span>
                          <span className="text-xs font-normal">FREE</span>
                        </button>
                      </div>
                    </div>

                    {/* Address Selection */}
                    {deliveryMethod === "delivery" && (
                      <div className="p-3.5 rounded-xl border border-border bg-background space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-foreground flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-rose-500" /> Shipping Destination Address:
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAddressForm(!showAddressForm)}
                            className="text-honey hover:underline text-[11px] font-semibold"
                          >
                            {showAddressForm ? "Use Saved Address" : "+ Custom Address"}
                          </button>
                        </div>

                        {!showAddressForm && addresses.length > 0 ? (
                          <select
                            value={selectedAddressId}
                            onChange={(e) => setSelectedAddressId(e.target.value)}
                            className="w-full bg-card border border-border rounded-lg px-2.5 py-2 text-foreground font-semibold"
                          >
                            {addresses.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} — {a.street}, {a.city} ({a.county}) · {a.phone}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="grid sm:grid-cols-2 gap-2.5">
                            <label className="space-y-1">
                              <span className="text-muted-foreground">Recipient Name</span>
                              <input
                                value={addressDraft.name}
                                onChange={(e) => setAddressDraft({ ...addressDraft, name: e.target.value })}
                                className="w-full bg-card border border-border rounded-lg px-2 py-1.5"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-muted-foreground">Phone Number (M-Pesa)</span>
                              <input
                                value={addressDraft.phone}
                                onChange={(e) => setAddressDraft({ ...addressDraft, phone: e.target.value })}
                                className="w-full bg-card border border-border rounded-lg px-2 py-1.5 font-mono"
                              />
                            </label>
                            <label className="space-y-1 sm:col-span-2">
                              <span className="text-muted-foreground">Street & Building / Stand</span>
                              <input
                                value={addressDraft.street}
                                onChange={(e) => setAddressDraft({ ...addressDraft, street: e.target.value })}
                                className="w-full bg-card border border-border rounded-lg px-2 py-1.5"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-muted-foreground">Town / City</span>
                              <input
                                value={addressDraft.city}
                                onChange={(e) => setAddressDraft({ ...addressDraft, city: e.target.value })}
                                className="w-full bg-card border border-border rounded-lg px-2 py-1.5"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-muted-foreground">County</span>
                              <input
                                value={addressDraft.county}
                                onChange={(e) => setAddressDraft({ ...addressDraft, county: e.target.value })}
                                className="w-full bg-card border border-border rounded-lg px-2 py-1.5"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Payment Method Selector */}
                    <div className="p-3.5 rounded-xl border border-border bg-background space-y-3">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-honey" /> Payment Method:
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethodType("mpesa")}
                          className={`p-2.5 rounded-lg border text-left font-bold flex items-center justify-between ${
                            paymentMethodType === "mpesa"
                              ? "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          <span>M-Pesa STK Push</span>
                          <span className="text-xs">Instant</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethodType("card")}
                          className={`p-2.5 rounded-lg border text-left font-bold flex items-center justify-between ${
                            paymentMethodType === "card"
                              ? "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          <span>Credit / Debit Card</span>
                          <span className="text-xs">Card</span>
                        </button>
                      </div>

                      {paymentMethodType === "mpesa" && (
                        <label className="block space-y-1 pt-1">
                          <span className="text-muted-foreground font-semibold">
                            Enter M-Pesa Phone Number for Instant STK Prompt:
                          </span>
                          <input
                            value={mpesaPhone}
                            onChange={(e) => setMpesaPhone(e.target.value)}
                            placeholder="254712345678"
                            className="w-full bg-card border border-border rounded-lg px-2.5 py-2 font-mono text-foreground font-bold"
                          />
                        </label>
                      )}

                      {paymentMethodType === "card" && (
                        <div className="pt-2 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground font-semibold text-[11px]">
                              Select Saved Card:
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab("payments");
                                setPaymentFormType("card");
                                setShowPaymentForm(true);
                              }}
                              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> Add New Card
                            </button>
                          </div>

                          {paymentMethods.filter((p) => p.type === "card").length > 0 ? (
                            <div className="space-y-2">
                              {paymentMethods
                                .filter((p) => p.type === "card")
                                .map((card) => (
                                  <label
                                    key={card.id}
                                    className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                                      selectedPaymentMethodId === card.id
                                        ? "bg-emerald-500/10 border-emerald-500 text-foreground shadow-sm"
                                        : "bg-card border-border text-muted-foreground hover:border-emerald-500/30"
                                    }`}
                                  >
                                    <div className="flex items-center gap-3">
                                      <input
                                        type="radio"
                                        name="selectedCheckoutCard"
                                        checked={selectedPaymentMethodId === card.id}
                                        onChange={() => setSelectedPaymentMethodId(card.id)}
                                        className="text-emerald-600 focus:ring-emerald-500"
                                      />
                                      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 font-bold text-xs">
                                        💳
                                      </div>
                                      <div>
                                        <p className="font-bold text-foreground text-xs">
                                          {card.brand || "Card"} •••• {card.last4}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          {card.card_holder_name || "Cardholder"}
                                          {card.expiry ? ` · Exp ${card.expiry}` : ""}
                                        </p>
                                      </div>
                                    </div>
                                    {card.is_default && (
                                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-honey/10 text-honey border border-honey/20">
                                        Default
                                      </span>
                                    )}
                                  </label>
                                ))}
                            </div>
                          ) : (
                            <div className="p-3.5 rounded-xl border border-dashed border-border bg-card/60 text-center space-y-2">
                              <p className="text-muted-foreground text-[11px]">
                                No credit or debit cards saved in your account yet.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab("payments");
                                  setPaymentFormType("card");
                                  setShowPaymentForm(true);
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1 shadow-sm"
                              >
                                <Plus className="w-3.5 h-3.5" /> Add Card to Account
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Dynamic Order Summary Sidebar */}
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4 sticky top-4 shadow-sm">
                <h3 className="font-display text-base font-bold text-foreground border-b border-border pb-3 flex items-center justify-between">
                  <span>Order Summary</span>
                  <ShoppingBag className="w-4 h-4 text-honey" />
                </h3>

                {/* Promo Coupon Input */}
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1 font-semibold">
                    <Tag className="w-3.5 h-3.5 text-honey" /> Discount Promo Code
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="e.g. HONEY20, WELCOME10..."
                      className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-3 py-1.5 rounded-lg bg-honey text-white text-xs font-bold hover:bg-honey/90"
                    >
                      Apply
                    </button>
                  </div>
                  {couponDiscount && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Code {couponDiscount.code} applied ({couponDiscount.percent}% discount)
                    </p>
                  )}
                </div>

                <div className="space-y-2 text-xs border-t border-border/50 pt-3">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal:</span>
                    <span className="font-mono text-foreground">KES {cartSubtotal.toLocaleString()}</span>
                  </div>

                  {couponDiscount && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>Discount ({couponDiscount.percent}%):</span>
                      <span className="font-mono">-KES {discountAmount.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-muted-foreground">
                    <span>Shipping:</span>
                    <span className="font-mono text-foreground">
                      {shippingCost === 0 ? "FREE" : `KES ${shippingCost.toLocaleString()}`}
                    </span>
                  </div>

                  <div className="flex justify-between text-muted-foreground">
                    <span>Service Fee (2.5%):</span>
                    <span className="font-mono text-foreground">KES {serviceFee.toLocaleString()}</span>
                  </div>

                  <div className="flex justify-between text-muted-foreground">
                    <span>VAT (16%):</span>
                    <span className="font-mono text-foreground">KES {taxAmount.toLocaleString()}</span>
                  </div>

                  <div className="flex justify-between font-display text-base font-bold text-foreground border-t border-border pt-3">
                    <span>Total Due:</span>
                    <span className="text-honey font-mono text-lg">KES {cartTotal.toLocaleString()}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExecuteCheckout}
                  disabled={checkoutSubmitting || cart.length === 0}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-400/50 disabled:opacity-50"
                >
                  {checkoutSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-white stroke-[2.5]" />
                  )}
                  <span>
                    {checkoutSubmitting
                      ? "Processing Payment..."
                      : `Place Order · KES ${cartTotal.toLocaleString()}`}
                  </span>
                </button>

                <p className="text-xs text-center text-muted-foreground">
                  🔒 Secure SSL 256-bit encryption · Official Kibwezi Honey Guarantee
                </p>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* ========== TAB: SAVED ADDRESSES ========== */}
      {activeTab === "addresses" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-500" /> Saved Delivery Addresses
            </h3>
            <button
              onClick={() => {
                setEditingAddressId(null);
                setShowAddressForm(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Add Address
            </button>
          </div>

          {showAddressForm && (
            <div className="rounded-xl border border-emerald-500/50 bg-card p-5 space-y-4 text-xs shadow-md">
              <h4 className="font-bold text-sm text-foreground">
                {editingAddressId ? "Edit Address" : "Add New Delivery Address"}
              </h4>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-muted-foreground">Full Name</span>
                  <input
                    value={addressDraft.name}
                    onChange={(e) => setAddressDraft({ ...addressDraft, name: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Contact Phone</span>
                  <input
                    value={addressDraft.phone}
                    onChange={(e) => setAddressDraft({ ...addressDraft, phone: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-muted-foreground">Street & Number</span>
                  <input
                    value={addressDraft.street}
                    onChange={(e) => setAddressDraft({ ...addressDraft, street: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">City / Town</span>
                  <input
                    value={addressDraft.city}
                    onChange={(e) => setAddressDraft({ ...addressDraft, city: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">County</span>
                  <input
                    value={addressDraft.county}
                    onChange={(e) => setAddressDraft({ ...addressDraft, county: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowAddressForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-border hover:bg-background"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (editingAddressId) {
                        await updateAddress(editingAddressId, addressDraft);
                        toast.success("Address updated");
                      } else {
                        await addAddress(addressDraft);
                        toast.success("Address saved");
                      }
                      setShowAddressForm(false);
                      void loadAllData();
                    } catch {
                      toast.error("Failed to save address");
                    }
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  Save Address
                </button>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-3 text-xs">
            {addresses.map((a) => (
              <div
                key={a.id}
                className="p-4 rounded-xl border border-border bg-card space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground text-sm">{a.name}</span>
                    {a.is_default && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">{a.street}</p>
                  <p className="text-muted-foreground">{a.city}, {a.county} {a.postal_code}</p>
                  <p className="font-mono text-muted-foreground text-[11px]">{a.phone}</p>
                </div>

                <div className="pt-3 border-t border-border/50 flex items-center justify-end gap-2">
                  <button
                    onClick={() => {
                      setEditingAddressId(a.id);
                      setAddressDraft({
                        name: a.name,
                        phone: a.phone,
                        street: a.street,
                        apartment: a.apartment || "",
                        building: a.building || "",
                        floor: a.floor || "",
                        city: a.city,
                        county: a.county,
                        postal_code: a.postal_code || "",
                        is_default: a.is_default,
                      });
                      setShowAddressForm(true);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border hover:bg-background text-muted-foreground"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() =>
                      setDeleteTarget({
                        type: "address",
                        id: a.id,
                        title: `Delete address "${a.name} — ${a.street}"?`,
                      })
                    }
                    className="p-1.5 text-muted-foreground hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========== TAB: PAYMENT METHODS ========== */}
      {activeTab === "payments" && (
        <div className="space-y-4">
          {/* Hero Buyer Account & Wallet Widget */}
          <ShopCardWidget
            className="mb-2"
            onCardSelect={(card) => setSelectedPaymentMethodId(card.id)}
            onAddCardClick={() => {
              setPaymentFormType("card");
              setShowPaymentForm(true);
            }}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-honey" /> Vaulted Payment Methods & Cards
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Saved cards and payment credentials synced directly with your dedicated shop account.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setPaymentFormType("card");
                  setShowPaymentForm(true);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Plus className="w-3.5 h-3.5" /> Add Card
              </button>
              <button
                onClick={() => {
                  setPaymentFormType("mpesa");
                  setShowPaymentForm(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add M-Pesa
              </button>
            </div>
          </div>

          {/* ADD PAYMENT METHOD / CARD FORM */}
          {showPaymentForm && (
            <div className="rounded-2xl border border-emerald-500/40 bg-card p-5 sm:p-6 space-y-5 text-xs shadow-xl">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-foreground">
                      {paymentFormType === "card" ? "Add Credit / Debit Card" : "Add M-Pesa Mobile Number"}
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Securely vaulted with end-to-end encryption
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 bg-background rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setPaymentFormType("card")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      paymentFormType === "card"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Card
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentFormType("mpesa")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      paymentFormType === "mpesa"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    M-Pesa
                  </button>
                </div>
              </div>

              {paymentFormType === "card" ? (
                hasStripePublishableKey ? (
                  <div className="space-y-4">
                    <StripeCardForm
                      mode="save"
                      buttonText="Save Tokenized Card via Stripe"
                      onSuccess={async (pm) => {
                        try {
                          const added = await addPaymentMethod({
                            type: "card",
                            stripe_payment_method_id: pm.paymentMethodId || pm.id,
                            last4: pm.last4,
                            brand: pm.brand || "Card",
                            expiry_month: pm.exp_month,
                            expiry_year: pm.exp_year,
                            is_default: true,
                          });
                          setSelectedPaymentMethodId(added.id);
                          setShowPaymentForm(false);
                          void loadAllData();
                        } catch {
                          toast.error("Card verified with Stripe, but failed to sync to your saved list.");
                        }
                      }}
                    />
                    <div className="flex justify-end pt-2 border-t border-border">
                      <button
                        type="button"
                        onClick={() => setShowPaymentForm(false)}
                        className="px-4 py-2 rounded-xl border border-border hover:bg-muted text-foreground transition-colors font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-3">
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-foreground text-xs">
                          Stripe Card Tokenization Not Configured
                        </p>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          For PCI-DSS compliance, BeeYield never collects or stores raw card numbers or CVV codes directly. Set <code className="font-mono">VITE_STRIPE_PUBLISHABLE_KEY</code> to enable Stripe Elements card saving, or use M-Pesa STK Push below.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentFormType("mpesa")}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
                      >
                        Use M-Pesa Instead
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPaymentForm(false)}
                        className="px-3.5 py-1.5 rounded-lg border border-border hover:bg-muted text-foreground font-semibold text-xs"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )
              ) : (
                /* M-Pesa Phone Form */
                <div className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-muted-foreground font-semibold">Account Holder Name</span>
                      <input
                        value={paymentDraft.card_holder_name}
                        onChange={(e) => setPaymentDraft({ ...paymentDraft, card_holder_name: e.target.value })}
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-foreground"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted-foreground font-semibold">M-Pesa Registered Mobile</span>
                      <input
                        value={paymentDraft.phone}
                        onChange={(e) => setPaymentDraft({ ...paymentDraft, phone: e.target.value })}
                        placeholder="254712345678"
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 font-mono text-sm text-foreground"
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentDraft.is_default}
                      onChange={(e) => setPaymentDraft({ ...paymentDraft, is_default: e.target.checked })}
                      className="rounded border-border text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-muted-foreground font-semibold text-[11px]">
                      Set as default payment method for this account
                    </span>
                  </label>

                  <div className="flex justify-end gap-2 pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() => setShowPaymentForm(false)}
                      className="px-4 py-2 rounded-xl border border-border hover:bg-muted text-foreground transition-colors font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await addPaymentMethod({
                            ...paymentDraft,
                            type: "mpesa",
                          });
                          toast.success("M-Pesa method saved and synced! 📱");
                          setShowPaymentForm(false);
                          void loadAllData();
                        } catch {
                          toast.error("Failed to add payment method");
                        }
                      }}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-all shadow-md"
                    >
                      Save M-Pesa
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VAULTED PAYMENT METHODS LIST */}
          <div className="grid md:grid-cols-2 gap-3 text-xs">
            {paymentMethods.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-xl border border-border bg-card flex items-center justify-between shadow-sm hover:border-emerald-500/30 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 font-bold text-sm">
                    {p.type === "mpesa" ? "📱" : "💳"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-foreground text-sm">
                        {p.type === "mpesa"
                          ? `M-Pesa (${p.last4 ? `••${p.last4}` : "Active"})`
                          : `${p.brand || "Card"} •••• ${p.last4}`}
                      </p>
                      {p.is_default && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-honey/10 text-honey border border-honey/20">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {p.card_holder_name || profile?.full_name || "—"}
                      {p.expiry && ` · Exp ${p.expiry}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!p.is_default && (
                    <button
                      onClick={async () => {
                        try {
                          await updatePaymentMethod(p.id, { ...p, is_default: true });
                          toast.success("Updated default payment method");
                          void loadAllData();
                        } catch {
                          toast.error("Failed to update default payment method");
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-border text-xs text-muted-foreground hover:text-emerald-500 hover:border-emerald-500/30 font-semibold transition-colors"
                      title="Set as default"
                    >
                      Make Default
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setDeleteTarget({
                        type: "payment",
                        id: p.id,
                        title: `Remove payment method ${p.type === "card" ? p.brand || "Card" : "M-Pesa"} •••• ${p.last4}?`,
                      })
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                    title="Delete payment method"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========== TAB: WISHLIST ========== */}
      {activeTab === "wishlist" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
            <div>
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <Heart className="w-5 h-5 text-rose-500 fill-rose-500" /> Saved Products & Wishlist ({wishlist.length})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Curate your apiculture equipment, raw honey batches, and hardware items. Saved directly to your account.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Saved to Account
              </span>
              <button
                onClick={() => setActiveTab("products")}
                className="px-3 py-1 rounded-lg bg-honey/10 hover:bg-honey/20 text-honey font-bold text-xs border border-honey/20 transition-colors"
              >
                Browse Catalog
              </button>
            </div>
          </div>

          {wishlist.length === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-border bg-card/40 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 mx-auto">
                <Heart className="w-7 h-7" />
              </div>
              <div>
                <p className="font-bold text-foreground text-sm">Your wishlist is currently empty</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Click the heart icon on any raw honey variant, BeeHUB sensor, or beekeeping equipment in our catalog to save it here for quick access later.
                </p>
              </div>
              <button
                onClick={() => setActiveTab("products")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-honey hover:bg-honey-dark text-black font-bold text-xs shadow-md transition-colors"
              >
                Explore Product Catalog
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {wishlist.map((w) => {
                const prod = products.find((p) => p.id === w.id);
                return (
                  <div
                    key={w.id}
                    className="p-4 rounded-xl border border-border bg-card hover:border-honey/40 transition-all flex flex-col justify-between space-y-3 shadow-sm group"
                  >
                    <div className="space-y-3">
                      <div className="relative aspect-video rounded-lg overflow-hidden bg-muted/20 border border-border/50">
                        {w.image ? (
                          <img
                            src={w.image}
                            alt={w.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            <Package className="w-8 h-8 opacity-40" />
                          </div>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-xs font-bold bg-background/90 backdrop-blur-sm text-foreground border border-border/60 uppercase">
                          {w.category || "Apiculture"}
                        </span>
                        <button
                          onClick={() => void handleToggleWishlist(w.id)}
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-background/90 backdrop-blur-sm border border-border/60 flex items-center justify-center text-rose-500 hover:text-rose-600 hover:scale-110 transition-transform shadow-sm"
                          title="Remove from Wishlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-honey transition-colors">
                            {w.name}
                          </h4>
                          <span className="font-display font-bold text-sm text-honey whitespace-nowrap">
                            KES {w.price.toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {w.description || "Authentic sustainably harvested apiary product guaranteed for purity."}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ready in Stock
                      </span>
                      <button
                        onClick={() => handleMoveWishlistToCart(w)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        Move to Cart
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========== TAB: CUSTOMER PROFILE ========== */}
      {activeTab === "profile" && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-honey/15 border-2 border-honey/30 flex items-center justify-center text-honey font-bold text-xl shadow-inner">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="Profile" className="w-full h-full rounded-2xl object-cover" />
                  ) : (
                    customerProfile?.full_name?.slice(0, 2).toUpperCase() || user?.email?.slice(0, 2).toUpperCase() || "??"
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-foreground">
                      {customerProfile?.full_name || profile?.full_name || "Guest Customer"}
                    </h3>
                    {shopUser?.role && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-honey/15 text-honey border border-honey/30 capitalize">
                        {shopUser.role === "wholesale" ? "Wholesale Partner" : "Retail Customer"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    {user?.email || "Not signed in"}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {customerProfile?.bio || ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <span className={`w-1.5 h-1.5 rounded-full ${user?.id ? "bg-emerald-500" : "bg-amber-500"}`} />
                  {user?.id ? "Authenticated Account" : "Guest Session"}
                </span>
                <button
                  onClick={() => {
                    setProfileDraft({
                      full_name: customerProfile?.full_name || profile?.full_name || "",
                      phone: customerProfile?.phone || profile?.phone || "",
                      country: customerProfile?.country || "Kenya",
                      delivery_town: customerProfile?.delivery_town || "",
                      county: customerProfile?.county || "",
                      apiary_affiliation: customerProfile?.apiary_affiliation || "",
                      bio: customerProfile?.bio || "",
                    });
                    setShowProfileModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-honey hover:bg-honey-dark text-black font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Profile
                </button>
              </div>
            </div>

            {/* Profile Grid Details */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Default Mobile (M-Pesa)</span>
                <p className="font-mono font-bold text-foreground text-sm">
                  {customerProfile?.phone || profile?.phone || "Not provided"}
                </p>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  {customerProfile?.phone || profile?.phone ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      <span className="text-emerald-600 dark:text-emerald-400">Saved for M-Pesa STK</span>
                    </>
                  ) : (
                    <span>Add phone in profile settings</span>
                  )}
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">County / Region</span>
                <p className="font-bold text-foreground text-sm">
                  {customerProfile?.county || "Not set"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Town: {customerProfile?.delivery_town || "Not set"}
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Affiliation / Organization</span>
                <p className="font-bold text-foreground text-sm line-clamp-1">
                  {customerProfile?.apiary_affiliation || "Not specified"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {customerProfile?.country || "Kenya"}
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Account ID</span>
                <p className="font-mono font-bold text-foreground text-xs truncate">
                  {user?.id ? `${user.id.slice(0, 18)}...` : "Guest (Not signed in)"}
                </p>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  {user?.id ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      <span className="text-emerald-600 dark:text-emerald-400">Account Active</span>
                    </>
                  ) : (
                    <span>Sign in to sync orders</span>
                  )}
                </p>
              </div>
            </div>

            {/* Lifetime Store Performance Summary */}
            <div className="pt-4 border-t border-border">
              <h4 className="text-xs font-bold text-foreground mb-3 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-honey" /> Lifetime Account & Shop Statistics
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl border border-border bg-card text-center space-y-1">
                  <span className="text-xl font-display font-bold text-honey">{paidOrders.length}</span>
                  <p className="text-[11px] text-muted-foreground">Paid Orders Processed</p>
                </div>
                <div className="p-3 rounded-xl border border-border bg-card text-center space-y-1">
                  <span className="text-xl font-display font-bold text-emerald-500">
                    KES {totalSpentKes.toLocaleString()}
                  </span>
                  <p className="text-[11px] text-muted-foreground">Total Shop Volume</p>
                </div>
                <div className="p-3 rounded-xl border border-border bg-card text-center space-y-1">
                  <span className="text-xl font-display font-bold text-foreground">{addresses.length}</span>
                  <p className="text-[11px] text-muted-foreground">Saved Addresses</p>
                </div>
                <div className="p-3 rounded-xl border border-border bg-card text-center space-y-1">
                  <span className="text-xl font-display font-bold text-rose-500">{wishlist.length}</span>
                  <p className="text-[11px] text-muted-foreground">Saved Wishlist Items</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== TAB: HELP & SUPPORT ========== */}
      {activeTab === "support" && (
        <div className="space-y-6">
          {/* Header Action Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
              <div>
                <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-honey" /> BeeYield Apiary Support Desk & Technical Ledger
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Direct line to our apiculture logistics managers, M-Pesa billing engineers, and BeeHUB IoT data specialists.
                </p>
              </div>
              <button
                onClick={() => {
                  setTicketDraft({
                    subject: "",
                    category: "general",
                    order_id: orders[0]?.order_number || "",
                    message: "",
                  });
                  setShowTicketModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-honey hover:bg-honey-dark text-black font-bold text-xs flex items-center gap-2 shadow-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                Submit New Inquiry
              </button>
            </div>

            {/* Direct Official Channels */}
            <div className="grid sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs">
                  <Truck className="w-4 h-4 text-emerald-500" />
                  <span>Direct Apiary Dispatch</span>
                </div>
                <p className="text-[11px] text-muted-foreground">Kibwezi Drylands Depot, Makueni County</p>
                <p className="font-mono text-xs text-honey">dispatch@beeyield.com</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs">
                  <CreditCard className="w-4 h-4 text-honey" />
                  <span>M-Pesa Billing Ledger</span>
                </div>
                <p className="text-[11px] text-muted-foreground">24/7 Automated Reconciliation Engine</p>
                <p className="font-mono text-xs text-honey">billing@beeyield.com</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs">
                  <Layers className="w-4 h-4 text-blue-500" />
                  <span>BeeHUB IoT Hardware</span>
                </div>
                <p className="text-[11px] text-muted-foreground">LoRaWAN Gateway & Acoustic Sensors</p>
                <p className="font-mono text-xs text-honey">iot@beeyield.com</p>
              </div>
            </div>
          </div>

          {/* Active Support Tickets */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-honey" />
                Your Support Tickets & Responses ({supportTickets.length})
              </h4>
              <span className="text-[11px] text-muted-foreground font-medium">
                Live Support
              </span>
            </div>

            {supportTickets.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-border bg-muted/10 space-y-2">
                <HelpCircle className="w-8 h-8 text-muted-foreground mx-auto opacity-50" />
                <p className="text-xs font-bold text-foreground">No active support inquiries</p>
                <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                  Have questions regarding your honey shipment, M-Pesa transaction settlement, or BeeHUB sensor configuration?
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {supportTickets.map((tkt) => (
                  <div
                    key={tkt.id}
                    className="p-4 rounded-xl border border-border bg-background space-y-3 shadow-sm hover:border-honey/40 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-honey">
                          #{tkt.ticket_number}
                        </span>
                        <h5 className="font-bold text-sm text-foreground">{tkt.subject}</h5>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-muted text-muted-foreground uppercase">
                          {tkt.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            tkt.status === "resolved"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                              : (tkt.status as string) === "investigating" || tkt.status === "in_review"
                              ? "bg-blue-500/10 text-blue-500 border border-blue-500/20"
                              : "bg-amber-500/10 text-amber-500 border border-amber-500/20"
                          }`}
                        >
                          {tkt.status.toUpperCase()}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {formatSafeDate(tkt.created_at)}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed bg-muted/30 p-2.5 rounded-lg border border-border/50">
                      {tkt.message}
                    </p>

                    {tkt.replies && tkt.replies.length > 0 && (
                      <div className="space-y-2">
                        {tkt.replies.map((reply, rIdx) => (
                          <div key={rIdx} className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {reply.from || "BeeYield Support"}
                              <span className="text-xs font-mono text-muted-foreground font-normal">
                                — {formatSafeDate(reply.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-foreground leading-relaxed">{reply.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Apiculture FAQs */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <h4 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-honey" /> Frequently Asked Questions & Dispatch Policies
            </h4>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1.5">
                <h5 className="font-bold text-foreground">How is raw honey cold-chain protected during transit?</h5>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  All batches are shipped in temperature-regulated insulated cartons maintaining 18°C–24°C to preserve natural bioactive enzymes and prevent thermal caramelization.
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1.5">
                <h5 className="font-bold text-foreground">How does M-Pesa automatic STK Push checkout work?</h5>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  Selecting M-Pesa sends an instant prompt to your phone. Enter your M-Pesa PIN to complete your payment safely and place your order immediately.
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1.5">
                <h5 className="font-bold text-foreground">What warranty applies to BeeHUB LoRa IoT gateways?</h5>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  Every BeeHUB station includes a 24-month manufacturer warranty, IP67 weatherized enclosure replacement guarantee, and free firmware updates through BeeYield Cloud.
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-1.5">
                <h5 className="font-bold text-foreground">How do promo vouchers (e.g., HONEY20) calculate discounts?</h5>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  Valid vouchers deduct up to 20% off your cart subtotal. Free countrywide shipping automatically activates on all orders exceeding KES 5,000.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== TAB: CEBA AI ASSISTANT ========== */}
      {activeTab === "assistant" && (
        <ShopCebaAssistant
          accessToken={shopSession?.access_token ?? null}
          isAuthenticated={isShopAuthenticated && Boolean(shopSession?.access_token)}
          customerName={shopUser?.full_name ?? customerProfile?.full_name ?? null}
          onRequireSignIn={() => {
            setAuthModalTab("signin");
            setIsAuthModalOpen(true);
          }}
        />
      )}

      {/* ========== MODAL: EDIT CUSTOMER PROFILE ========== */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-honey" /> Edit Customer Profile & Database Sync
              </h3>
              <button
                onClick={() => setShowProfileModal(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-muted-foreground font-semibold mb-1">Full Legal / Apiary Name</label>
                <input
                  type="text"
                  value={profileDraft.full_name}
                  onChange={(e) => setProfileDraft({ ...profileDraft, full_name: e.target.value })}
                  placeholder="e.g. Timothy Nduva"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">Phone Number (M-Pesa)</label>
                  <input
                    type="text"
                    value={profileDraft.phone}
                    onChange={(e) => setProfileDraft({ ...profileDraft, phone: e.target.value })}
                    placeholder="254712345678"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground font-mono focus:ring-1 focus:ring-honey outline-none"
                  />
                </div>
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">Country</label>
                  <input
                    type="text"
                    value={profileDraft.country || "Kenya"}
                    onChange={(e) => setProfileDraft({ ...profileDraft, country: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">Delivery Town / Market</label>
                  <input
                    type="text"
                    value={profileDraft.delivery_town || ""}
                    onChange={(e) => setProfileDraft({ ...profileDraft, delivery_town: e.target.value })}
                    placeholder="e.g. Kibwezi"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                  />
                </div>
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">County</label>
                  <input
                    type="text"
                    value={profileDraft.county || ""}
                    onChange={(e) => setProfileDraft({ ...profileDraft, county: e.target.value })}
                    placeholder="e.g. Makueni"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-muted-foreground font-semibold mb-1">Associated Apiary or Farm Station</label>
                <input
                  type="text"
                  value={profileDraft.apiary_affiliation || ""}
                  onChange={(e) => setProfileDraft({ ...profileDraft, apiary_affiliation: e.target.value })}
                  placeholder="e.g. Kibwezi Forest Apiary (140+ Active Hives)"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                />
              </div>

              <div>
                <label className="block text-muted-foreground font-semibold mb-1">Apiculture Notes / Bio</label>
                <textarea
                  rows={2}
                  value={profileDraft.bio || ""}
                  onChange={(e) => setProfileDraft({ ...profileDraft, bio: e.target.value })}
                  placeholder="Describe your beekeeping focus or preferred flora products..."
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="px-4 py-2 rounded-lg border border-border text-muted-foreground hover:text-foreground text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingProfile}
                onClick={handleSaveProfile}
                className="px-5 py-2 rounded-lg bg-honey hover:bg-honey-dark text-black font-bold text-xs flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {isSavingProfile ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save Profile
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========== MODAL: SUBMIT SUPPORT TICKET ========== */}
      {showTicketModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-honey" /> Submit Official Support Inquiry
              </h3>
              <button
                onClick={() => setShowTicketModal(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">Inquiry Category</label>
                  <select
                    value={ticketDraft.category}
                    onChange={(e) => setTicketDraft({ ...ticketDraft, category: e.target.value as SupportTicket["category"] })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                  >
                    <option value="general">General Support</option>
                    <option value="order_status">Order Status &amp; Logistics</option>
                    <option value="honey_quality">Honey Quality &amp; Purity</option>
                    <option value="iot_hardware">BeeHUB IoT Hardware</option>
                    <option value="billing">M-Pesa / Billing &amp; Payments</option>
                  </select>
                </div>
                <div>
                  <label className="block text-muted-foreground font-semibold mb-1">Related Order # (Optional)</label>
                  <input
                    type="text"
                    value={ticketDraft.order_id}
                    onChange={(e) => setTicketDraft({ ...ticketDraft, order_id: e.target.value })}
                    placeholder="e.g. ORD-9842"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground font-mono focus:ring-1 focus:ring-honey outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-muted-foreground font-semibold mb-1">Inquiry Subject</label>
                <input
                  type="text"
                  value={ticketDraft.subject}
                  onChange={(e) => setTicketDraft({ ...ticketDraft, subject: e.target.value })}
                  placeholder="e.g. Temperature verification for Acacia honey consignment"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none"
                />
              </div>

              <div>
                <label className="block text-muted-foreground font-semibold mb-1">Detailed Inquiry Message</label>
                <textarea
                  rows={4}
                  value={ticketDraft.message}
                  onChange={(e) => setTicketDraft({ ...ticketDraft, message: e.target.value })}
                  placeholder="Please specify any consignment tracking codes, hardware sensor serial numbers, or payment M-Pesa transaction IDs..."
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:ring-1 focus:ring-honey outline-none leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setShowTicketModal(false)}
                className="px-4 py-2 rounded-lg border border-border text-muted-foreground hover:text-foreground text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingTicket}
                onClick={handleSubmitTicket}
                className="px-5 py-2 rounded-lg bg-honey hover:bg-honey-dark text-black font-bold text-xs flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {isSubmittingTicket ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Submitting Ticket...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Dispatch Ticket
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========== MODAL: LIVE CARRIER COLD-CHAIN TELEMETRY ========== */}
      {liveTrackingModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-emerald-500" />
                <div>
                  <h3 className="font-display text-base font-bold text-foreground">
                    Live Consignment Data
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    Consignment #{liveTrackingModalOrder.order_number || liveTrackingModalOrder.id}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setLiveTrackingModalOrder(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isLoadingTracking ? (
              <div className="p-12 text-center space-y-3">
                <Loader2 className="w-8 h-8 text-honey animate-spin mx-auto" />
                <p className="text-xs text-muted-foreground">Loading order tracking status...</p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                {/* Order Status Summary Banner */}
                <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      Status: {(liveTrackingInfo?.current_status || liveTrackingModalOrder.status || "pending").toUpperCase()}
                    </span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      {isOrderPaid(liveTrackingModalOrder) ? "PAID" : "PAYMENT PENDING"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-500/20 text-[11px]">
                    <div>
                      <span className="text-muted-foreground">Estimated Delivery:</span>{" "}
                      <span className="font-semibold text-foreground">
                        {formatSafeEstimatedDelivery(liveTrackingInfo?.estimated_delivery)}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Destination:</span>{" "}
                      <span className="font-semibold text-foreground">
                        {liveTrackingModalOrder.shipping_address?.city || liveTrackingModalOrder.shipping_address?.address || "—"}
                      </span>
                    </div>
                    {(liveTrackingInfo as any)?.carrier && (
                      <div>
                        <span className="text-muted-foreground">Carrier:</span>{" "}
                        <span className="font-semibold text-foreground">{(liveTrackingInfo as any).carrier}</span>
                      </div>
                    )}
                    {(liveTrackingInfo as any)?.telemetry?.temperature && (
                      <div>
                        <span className="text-muted-foreground">Temperature:</span>{" "}
                        <span className="font-semibold text-foreground">{(liveTrackingInfo as any).telemetry.temperature}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Tracking Events or Honest Order Status Milestones */}
                <div className="space-y-3">
                  <h4 className="font-bold text-foreground text-xs">Order Milestones &amp; Tracking Events</h4>
                  {liveTrackingInfo?.events && liveTrackingInfo.events.length > 0 ? (
                    <div className="space-y-3 relative pl-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
                      {liveTrackingInfo.events.map((ev, idx) => (
                        <div key={idx} className="relative">
                          <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs">
                            ✓
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-foreground">{ev.status}</p>
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {formatSafeDate(ev.created_at)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">{ev.description}</p>
                          {ev.location && (
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">{ev.location}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-3 relative pl-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
                      {[
                        {
                          label: isOrderPaid(liveTrackingModalOrder) ? "Payment Confirmed" : "Order Created (Awaiting Payment)",
                          done: isOrderPaid(liveTrackingModalOrder),
                          detail: `Placed on ${formatSafeDate(liveTrackingModalOrder.created_at)}`,
                        },
                        {
                          label: "Preparing & Packing",
                          done: ["processing", "shipped", "in_transit", "dispatched", "delivered", "completed"].includes((liveTrackingModalOrder.status || "").toLowerCase()),
                          detail: "Fulfillment preparation",
                        },
                        {
                          label: "Dispatched / In Transit",
                          done: ["shipped", "in_transit", "dispatched", "delivered", "completed"].includes((liveTrackingModalOrder.status || "").toLowerCase()),
                          detail: liveTrackingModalOrder.shipping_address?.city
                            ? `En route to ${liveTrackingModalOrder.shipping_address.city}`
                            : "Awaiting carrier handoff",
                        },
                        {
                          label: "Delivered",
                          done: ["delivered", "completed"].includes((liveTrackingModalOrder.status || "").toLowerCase()),
                          detail: formatSafeEstimatedDelivery(liveTrackingInfo?.estimated_delivery),
                        },
                      ].map((step) => (
                        <div key={step.label} className="relative">
                          <div
                            className={`absolute -left-6 top-0.5 w-4 h-4 rounded-full flex items-center justify-center text-xs ${
                              step.done
                                ? "bg-emerald-500 text-white"
                                : "bg-muted border border-border text-muted-foreground"
                            }`}
                          >
                            {step.done ? "✓" : "○"}
                          </div>
                          <p className={`font-bold ${step.done ? "text-foreground" : "text-muted-foreground"}`}>
                            {step.label}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{step.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => {
                  const ref = liveTrackingModalOrder.order_number || liveTrackingModalOrder.id;
                  setLiveTrackingModalOrder(null);
                  openCebaDrawer(
                    `Where is my order ${ref} and what is its payment & delivery status?`
                  );
                }}
                className="px-3.5 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Ask CEBA about this order</span>
              </button>
              <button
                type="button"
                onClick={() => setLiveTrackingModalOrder(null)}
                className="px-4 py-2 rounded-lg bg-honey hover:bg-honey-dark text-black font-bold text-xs shadow-sm cursor-pointer"
              >
                Close Tracking
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Render Alert Dialog for Confirmations
  const alertDialog = (
    <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{deleteTarget?.title}</AlertDialogTitle>
          <AlertDialogDescription>
            This action cannot be undone. It will remove this item from your account.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirmDelete} className="bg-rose-600 hover:bg-rose-700 text-white">
            Confirm & Proceed
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const authModal = (
    <ShopAuthModal
      isOpen={isAuthModalOpen}
      onClose={() => setIsAuthModalOpen(false)}
      defaultTab={authModalTab}
    />
  );

  const mpesaModal = mpesaModalData && (
    <MpesaPaymentModal
      isOpen={showMpesaModal}
      onClose={() => setShowMpesaModal(false)}
      orderId={mpesaModalData.orderId}
      orderNumber={mpesaModalData.orderNumber}
      amount={mpesaModalData.amount}
      phone={mpesaModalData.phone}
      checkoutRequestId={mpesaModalData.checkoutRequestId}
      idempotencyKey={mpesaModalData.idempotencyKey}
      onPaymentSuccess={handleMpesaDashboardSuccess}
    />
  );

  const stripeModal = stripeCheckoutOrder && (
    <Dialog open={Boolean(stripeCheckoutOrder)} onOpenChange={(open) => !open && setStripeCheckoutOrder(null)}>
      <DialogContent className="max-w-lg w-full bg-card border border-border rounded-2xl p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-base font-bold">
            Complete Card Payment · Order #{stripeCheckoutOrder.orderNumber}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Total due: KES {stripeCheckoutOrder.amount.toLocaleString()}
          </DialogDescription>
        </DialogHeader>
        <StripeEmbeddedCheckoutForm
          items={stripeCheckoutOrder.items}
          totalAmountMajor={stripeCheckoutOrder.amount}
          currency="kes"
          customerEmail={stripeCheckoutOrder.email}
          orderId={stripeCheckoutOrder.orderId}
          orderNumber={stripeCheckoutOrder.orderNumber}
          onSuccess={() => {
            toast.success(`Card payment settled for Order #${stripeCheckoutOrder.orderNumber}!`);
            setStripeCheckoutOrder(null);
            clearCart();
            void loadAllData();
            setActiveTab("orders");
          }}
          onUnavailable={() => {
            toast.error(
              `Stripe checkout unavailable. Order #${stripeCheckoutOrder.orderNumber} remains Payment Pending — complete payment via M-Pesa in Orders.`
            );
            setStripeCheckoutOrder(null);
            void loadAllData();
            setActiveTab("orders");
          }}
        />
      </DialogContent>
    </Dialog>
  );

  const cebaDrawer = (
    <Sheet open={isCebaDrawerOpen} onOpenChange={setIsCebaDrawerOpen}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md p-0 flex flex-col gap-0 border-l border-border bg-card"
      >
        <SheetTitle className="sr-only">CEBA AI Shop Assistant</SheetTitle>
        <SheetDescription className="sr-only">
          Private shop assistant for your orders, delivery tracking, and payments.
        </SheetDescription>
        <ShopCebaAssistant
          compact
          accessToken={shopSession?.access_token ?? null}
          isAuthenticated={isShopAuthenticated && Boolean(shopSession?.access_token)}
          customerName={shopUser?.full_name ?? customerProfile?.full_name ?? null}
          initialPrompt={cebaInitialPrompt}
          onInitialPromptConsumed={() => setCebaInitialPrompt(null)}
          onRequireSignIn={() => {
            setIsCebaDrawerOpen(false);
            setAuthModalTab("signin");
            setIsAuthModalOpen(true);
          }}
        />
      </SheetContent>
    </Sheet>
  );

  if (embedded) {
    return (
      <div className="w-full space-y-6">
        {mainContent}
        {alertDialog}
        {authModal}
        {mpesaModal}
        {stripeModal}
        {cebaDrawer}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {mainContent}
        {alertDialog}
        {authModal}
        {mpesaModal}
        {stripeModal}
        {cebaDrawer}
      </div>
    </div>
  );
}

export default function ShopDashboard(props: ShopDashboardProps) {
  const ctx = useContext(ShopAuthContext);
  if (!ctx || ctx === defaultShopAuthContext) {
    return (
      <ShopAuthProvider>
        <ShopDashboardInner {...props} />
      </ShopAuthProvider>
    );
  }
  return <ShopDashboardInner {...props} />;
}
