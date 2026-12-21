import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
} from "react";
import { useSearchParams } from "react-router-dom";
import {
  CreditCard,
  Heart,
  HelpCircle,
  MapPin,
  Package,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
} from "lucide-react";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/hooks/use-auth";
import {
  useShopAuth,
  ShopAuthProvider,
  ShopAuthContext,
  defaultShopAuthContext,
} from "@/hooks/use-shop-auth";
import { useCart } from "@/contexts/CartContext";
import { useWishlist, type WishlistItem } from "@/contexts/WishlistContext";
import ShopAuthModal from "@/components/ShopAuthModal";
import { StripeEmbeddedCheckoutForm } from "@/components/payments/StripeEmbeddedCheckoutForm";
import { MpesaPaymentModal } from "@/components/payments/MpesaPaymentModal";
import ShopCebaAssistant from "@/components/shop/ShopCebaAssistant";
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
  normalizeKenyanMpesaPhone,
  initializeCheckout,
  cancelOrder,
  deleteOrder,
  validateCoupon,
  getOrder,
  getOrderTracking,
  getCustomerProfile,
  updateCustomerProfile,
  getSupportTickets,
  submitSupportTicket,
  isOrderPaid,
  type Product,
  type Order,
  type Address,
  type PaymentMethod,
  type CheckoutOrder,
  type CustomerProfileData,
  type SupportTicket,
  type TrackingInfo,
  type MpesaPaymentStatusResponse,
} from "@/services/shopService";

import { deferAfterPaint } from "@/lib/yieldToMain";
import ShopDashboardHeader from "@/components/shop-dashboard/ShopDashboardHeader";
import ShopDashboardSidebar from "@/components/shop-dashboard/ShopDashboardSidebar";
import OverviewView from "@/components/shop-dashboard/OverviewView";
import OrdersView from "@/components/shop-dashboard/OrdersView";
import {
  CatalogView,
  WishlistView,
} from "@/components/shop-dashboard/CatalogWishlistView";
import CheckoutView from "@/components/shop-dashboard/CheckoutView";
import {
  AddressesView,
  PaymentsView,
} from "@/components/shop-dashboard/AddressesPaymentsView";
import {
  ProfileView,
  SupportView,
} from "@/components/shop-dashboard/AccountSupportView";
import LiveTrackingModal from "@/components/shop-dashboard/LiveTrackingModal";
import {
  VALID_SHOP_TABS,
  type AddressDraft,
  type DeleteTarget,
  type PaymentDraft,
  type ShopNavGroup,
  type ShopNavItem,
  type ShopTabType,
  type TicketDraft,
} from "@/components/shop-dashboard/types";

export interface ShopDashboardProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  initialTab?: string;
}

function ShopDashboardInner({
  isOpen = true,
  onClose,
  embedded = false,
  initialTab = "overview",
}: ShopDashboardProps) {
  const [searchParams] = useSearchParams();
  const { user: beeyieldUser, profile: beeyieldProfile } = useAuth();
  const {
    shopUser,
    shopSession,
    isShopAuthenticated,
    signOut: shopSignOut,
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

  // Auth & CEBA drawer state
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"signin" | "signup">("signin");
  const [isCebaDrawerOpen, setIsCebaDrawerOpen] = useState(false);
  const [cebaInitialPrompt, setCebaInitialPrompt] = useState<string | null>(null);

  const openCebaDrawer = useCallback((prompt?: string) => {
    if (prompt) setCebaInitialPrompt(prompt);
    setIsCebaDrawerOpen(true);
  }, []);

  // Sanitize legacy local demo data on mount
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
      const storedOrdersRaw = localStorage.getItem("beeyield_customer_orders");
      if (storedOrdersRaw) {
        try {
          const parsed = JSON.parse(storedOrdersRaw);
          if (Array.isArray(parsed)) {
            let changed = false;
            const sanitized = parsed.map((ord: Record<string, unknown>) => {
              const paySt = String(ord?.payment_status || "").toLowerCase().trim();
              const hasRef =
                ord?.mpesa_code && String(ord.mpesa_code).trim().length >= 8;
              const payMethod = String(ord?.payment_method || "mpesa")
                .toLowerCase()
                .trim();
              if (
                (payMethod === "mpesa" || !payMethod) &&
                !hasRef &&
                (paySt === "paid" ||
                  paySt === "completed" ||
                  ord.status === "confirmed" ||
                  ord.status === "completed")
              ) {
                changed = true;
                return { ...ord, status: "pending", payment_status: "pending" };
              }
              if (
                !hasRef &&
                (paySt === "" || paySt === "pending" || paySt === "unpaid") &&
                ord.status === "confirmed"
              ) {
                changed = true;
                return { ...ord, status: "pending", payment_status: "pending" };
              }
              return ord;
            });
            if (changed) {
              localStorage.setItem(
                "beeyield_customer_orders",
                JSON.stringify(sanitized)
              );
            }
          }
        } catch {
          // Ignore malformed local storage
        }
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const user = useMemo(() => {
    return shopUser
      ? {
          id: shopUser.id,
          email: shopUser.email,
          user_metadata: { full_name: shopUser.full_name, phone: shopUser.phone },
        }
      : beeyieldUser;
  }, [shopUser, beeyieldUser]);

  const profile = useMemo(() => {
    return shopUser
      ? {
          id: shopUser.id,
          full_name: shopUser.full_name,
          phone: shopUser.phone,
          email: shopUser.email,
        }
      : beeyieldProfile;
  }, [shopUser, beeyieldProfile]);

  const urlTabParam = searchParams.get("tab") as ShopTabType | null;
  const urlTrackParam = searchParams.get("track");
  const [activeTab, setActiveTab] = useState<ShopTabType>(() => {
    if (urlTrackParam) return "orders";
    if (urlTabParam && VALID_SHOP_TABS.has(urlTabParam)) return urlTabParam;
    if (VALID_SHOP_TABS.has(initialTab as ShopTabType)) {
      return initialTab as ShopTabType;
    }
    return "overview";
  });

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const openMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  const handleSelectTab = useCallback((tab: ShopTabType) => {
    deferAfterPaint(() => {
      startTransition(() => {
        setActiveTab(tab);
      });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    });
  }, []);

  // Backend Data State
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [customerProfile, setCustomerProfile] =
    useState<CustomerProfileData | null>(null);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);

  // Profile State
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

  // Address Form State
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState<AddressDraft>({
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

  // Payment Form State
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<string>("");
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentFormType, setPaymentFormType] = useState<"card" | "mpesa">("card");
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft>({
    type: "mpesa",
    phone: profile?.phone || "",
    brand: "M-Pesa",
    last4: "",
    card_holder_name: profile?.full_name || "",
    expiry: "",
    is_default: true,
  });

  // Support Ticket Form State
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const [ticketDraft, setTicketDraft] = useState<TicketDraft>({
    subject: "",
    category: "general",
    order_id: "",
    message: "",
  });

  // Live Tracking Modal State
  const [liveTrackingModalOrder, setLiveTrackingModalOrder] =
    useState<Order | null>(null);
  const [liveTrackingInfo, setLiveTrackingInfo] =
    useState<TrackingInfo | null>(null);
  const [isLoadingTracking, setIsLoadingTracking] = useState(false);

  // Filters & Search State
  const [orderSearchQuery, setOrderSearchQuery] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");
  const [productCategory, setProductCategory] = useState<string>("all");
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [quickTrackQuery, setQuickTrackQuery] = useState("");
  const [quickTrackError, setQuickTrackError] = useState<string | null>(null);
  const [trackingResult, setTrackingResult] = useState<Order | null>(null);
  const handledUrlTrackRef = useRef<string | null>(null);

  // Checkout State
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState<{
    code: string;
    percent: number;
  } | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [deliveryMethod, setDeliveryMethod] = useState<"delivery" | "pickup">(
    "delivery"
  );
  const [paymentMethodType, setPaymentMethodType] = useState<"mpesa" | "card">(
    "mpesa"
  );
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

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // Sync drafts when shopUser changes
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

  // Load Shop Backend Data
  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodsData, ordersData, addrData, payData, profData, ticketsData] =
        await Promise.all([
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
        const defCard =
          payData.find((p) => p.is_default) ||
          payData.find((p) => p.type === "card") ||
          payData[0];
        setSelectedPaymentMethodId(defCard.id);
      }

      if (payData && payData.length > 0) {
        const savedMpesa =
          payData.find((p) => p.type === "mpesa" && p.is_default && p.phone) ||
          payData.find((p) => p.type === "mpesa" && p.phone);
        if (savedMpesa?.phone) {
          setMpesaPhone((prev) => prev || savedMpesa.phone || "");
        }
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

  // Sync URL ?tab= and ?track=
  useEffect(() => {
    const tabParam = searchParams.get("tab") as ShopTabType | null;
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
              setOrders((prev) =>
                prev.some((o) => o.id === fetched.id) ? prev : [fetched, ...prev]
              );
            })
            .catch(() => {
              setQuickTrackError(`Order "${trackParam.trim()}" not found.`);
              toast.error(`Order "${trackParam.trim()}" not found.`);
            });
        }
      }
    } else if (tabParam && VALID_SHOP_TABS.has(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams, orders, loading]);

  // Derived Stats
  const paidOrders = useMemo(() => orders.filter(isOrderPaid), [orders]);
  const activeOrdersCount = useMemo(
    () =>
      paidOrders.filter((o) =>
        [
          "processing",
          "shipped",
          "in_transit",
          "dispatched",
          "confirmed",
        ].includes((o.status || "").toLowerCase())
      ).length,
    [paidOrders]
  );
  const totalSpentKes = useMemo(
    () =>
      paidOrders.reduce(
        (sum, o) => sum + (o.total_kes || o.total_amount || 0),
        0
      ),
    [paidOrders]
  );

  // Cart Calculations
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
  const cartTotal = useMemo(
    () =>
      Math.max(
        0,
        cartSubtotal + shippingCost + serviceFee + taxAmount - discountAmount
      ),
    [cartSubtotal, shippingCost, serviceFee, taxAmount, discountAmount]
  );

  // Cart Actions
  const addToCart = useCallback(
    (product: Product, variantIndex = 0) => {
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
    },
    [cartAddToCart]
  );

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
    const chosenAddr = addresses.find((a) => a.id === selectedAddressId) || {
      name: addressDraft.name,
      phone: addressDraft.phone,
      street: addressDraft.street,
      city: addressDraft.city,
      county: addressDraft.county,
      postal_code: addressDraft.postal_code,
    };
    const resolvedMpesaPhone = mpesaPhone.trim() || chosenAddr.phone?.trim() || "";
    if (paymentMethodType === "mpesa" && !resolvedMpesaPhone) {
      toast.error("Please enter your M-Pesa phone number to complete your order.");
      return;
    }
    setCheckoutSubmitting(true);
    try {
      const payload: CheckoutOrder = {
        shipping_address: {
          first_name: chosenAddr.name ? chosenAddr.name.split(" ")[0] : "",
          last_name: chosenAddr.name
            ? chosenAddr.name.split(" ").slice(1).join(" ")
            : "",
          email: user?.email || "",
          phone: chosenAddr.phone || resolvedMpesaPhone,
          address: chosenAddr.street || "",
          city: chosenAddr.city || "",
          county: chosenAddr.county || "",
          postal_code: chosenAddr.postal_code || "",
        },
        payment_method: paymentMethodType,
        payment_method_id:
          paymentMethodType === "card"
            ? selectedPaymentMethodId || undefined
            : undefined,
        mpesa_phone:
          paymentMethodType === "mpesa" ? resolvedMpesaPhone : undefined,
        delivery_method: deliveryMethod,
        items: cart.map((c) => ({
          product_id: c.productId,
          variant_id: c.variantId,
          quantity: c.quantity,
          unit_price: c.price,
          product_name: c.name,
          product_image: c.image,
          variant_size: c.size,
        })),
        total_kes: cartTotal,
        coupon_code: couponDiscount?.code,
        notes: "Direct order via BeeYield My Account",
        idempotency_key: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      };

      const res = await initializeCheckout(payload);

      if (paymentMethodType === "mpesa") {
        setMpesaModalData({
          orderId: res.order_id,
          orderNumber: res.order_number,
          amount: cartTotal,
          phone: mpesaPhone || chosenAddr.phone || "",
          checkoutRequestId:
            res.checkout_request_id ||
            (res.payment_info as { CheckoutRequestID?: string } | undefined)
              ?.CheckoutRequestID,
          idempotencyKey: payload.idempotency_key,
        });
        setShowMpesaModal(true);
        return;
      }

      if (hasStripePublishableKey) {
        const lineItems = couponDiscount
          ? []
          : [
              ...cart.map((item) => ({
                name: `${item.name} (${item.size})`,
                unit_amount: Math.max(50, Math.round(item.price * 100)),
                quantity: item.quantity,
              })),
              ...(shippingCost > 0
                ? [
                    {
                      name: "Shipping",
                      unit_amount: Math.round(shippingCost * 100),
                      quantity: 1,
                    },
                  ]
                : []),
              ...(serviceFee > 0
                ? [
                    {
                      name: "Service Fee (2.5%)",
                      unit_amount: Math.round(serviceFee * 100),
                      quantity: 1,
                    },
                  ]
                : []),
              ...(taxAmount > 0
                ? [
                    {
                      name: "VAT (16%)",
                      unit_amount: Math.round(taxAmount * 100),
                      quantity: 1,
                    },
                  ]
                : []),
            ];

        setStripeCheckoutOrder({
          orderId: res.order_id,
          orderNumber: res.order_number,
          amount: cartTotal,
          email: user?.email || undefined,
          items: lineItems,
        });
        return;
      }

      toast.info(
        `Order #${res.order_number} saved as Payment Pending. Complete card payment at Checkout or pay via M-Pesa.`
      );
      void loadAllData();
      handleSelectTab("orders");
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Failed to process checkout. Please retry.";
      toast.error(msg);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleMpesaDashboardSuccess = (result: MpesaPaymentStatusResponse) => {
    setShowMpesaModal(false);
    void autoSyncRecord({
      deviceId: "shop-client",
      kind: "shop_order" as never,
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
    toast.success(
      `Payment confirmed! Order #${result.order_number} marked as Paid.`
    );
    cartClearCart();
    void loadAllData();
    handleSelectTab("orders");
  };

  // PDF Invoice Download
  const handleDownloadInvoice = (order: Order) => {
    try {
      const itemsList =
        order.items && order.items.length > 0
          ? order.items.map(
              (i) =>
                `${i.quantity}x ${i.product_name} (${i.variant_size || "Standard"}) — KES ${(
                  i.total_price || i.unit_price * i.quantity
                ).toLocaleString()}`
            )
          : ["No item details available"];

      const recipientName =
        order.shipping_address?.name ||
        [order.shipping_address?.first_name, order.shipping_address?.last_name]
          .filter(Boolean)
          .join(" ") ||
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
          {
            label: "Payment Method",
            value: (order.payment_method || "M-Pesa").toUpperCase(),
          },
          { label: "Payment Status", value: isOrderPaid(order) ? "PAID" : "PENDING" },
          {
            label: "Total Amount",
            value: `KES ${(order.total_kes || order.total_amount).toLocaleString()}`,
          },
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
              ...(order.mpesa_code
                ? ([["M-Pesa Reference", order.mpesa_code]] as [string, string][])
                : []),
              ["Order Status", (order.status || "pending").toUpperCase()],
            ],
          },
          {
            type: "text",
            heading: "Delivery Details",
            body: `Destination: ${
              deliveryAddressParts.length > 0
                ? deliveryAddressParts.join(", ")
                : "Not specified"
            }. Contact: ${order.shipping_address?.phone || "—"}.`,
          },
        ],
        footer: "BeeYield Shop · Official Order Receipt",
      });
      toast.success("Downloaded official PDF receipt");
    } catch {
      toast.error("Failed to generate PDF");
    }
  };

  // Live Tracking Modal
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
      handleSelectTab("orders");
      await handleOpenTrackingModal(found);
      toast.success(`Found order #${found.order_number || found.id}`);
      return;
    }

    setIsLoadingTracking(true);
    try {
      const fetchedOrder = await getOrder(trimmed);
      setOrders((prev) =>
        prev.some((o) => o.id === fetchedOrder.id)
          ? prev
          : [fetchedOrder, ...prev]
      );
      setTrackingResult(fetchedOrder);
      setExpandedOrderId(fetchedOrder.id);
      handleSelectTab("orders");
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

  // Wishlist Actions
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

  // Address CRUD
  const handleSaveAddress = async () => {
    if (!addressDraft.name.trim() || !addressDraft.street.trim() || !addressDraft.city.trim()) {
      toast.error("Please fill in recipient name, street address, and city.");
      return;
    }
    setSavingAddress(true);
    try {
      if (editingAddressId) {
        await updateAddress(editingAddressId, addressDraft);
        toast.success("Delivery address updated");
      } else {
        await addAddress(addressDraft);
        toast.success("Delivery address saved");
      }
      setShowAddressForm(false);
      setEditingAddressId(null);
      const updated = await getAddresses().catch(() => addresses);
      setAddresses(updated || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save address");
    } finally {
      setSavingAddress(false);
    }
  };

  // Payment CRUD
  const handleSaveMpesaPayment = async () => {
    if (!paymentDraft.phone.trim()) {
      toast.error("Please enter an M-Pesa phone number.");
      return;
    }
    try {
      const normalizedPhone = normalizeKenyanMpesaPhone(paymentDraft.phone);
      const added = await addPaymentMethod({
        type: "mpesa",
        phone: normalizedPhone,
        brand: "M-Pesa",
        is_default: paymentDraft.is_default,
      });
      const fresh = await getPaymentMethods().catch(() => null);
      if (fresh && fresh.length > 0) {
        setPaymentMethods(fresh);
      } else {
        setPaymentMethods((prev) => [
          added,
          ...prev
            .map((p) => (added.is_default ? { ...p, is_default: false } : p))
            .filter((p) => p.id !== added.id),
        ]);
      }
      if (added.is_default || !mpesaPhone) {
        setMpesaPhone(normalizedPhone);
      }
      setPaymentDraft((prev) => ({ ...prev, phone: "", is_default: false }));
      setShowPaymentForm(false);
      toast.success(`M-Pesa number ${normalizedPhone} saved`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save M-Pesa number");
    }
  };

  const handleStripeCardSaved = async (pm: {
    id: string;
    paymentMethodId?: string;
    last4?: string;
    brand?: string;
    exp_month?: number;
    exp_year?: number;
    cardholderName?: string;
  }) => {
    try {
      const tokenId = pm.paymentMethodId || pm.id;
      if (!tokenId) {
        throw new Error("Stripe did not return a valid payment method token.");
      }
      const added = await addPaymentMethod({
        type: "card",
        brand: pm.brand ? pm.brand.charAt(0).toUpperCase() + pm.brand.slice(1) : undefined,
        last4: pm.last4,
        expiry_month: pm.exp_month,
        expiry_year: pm.exp_year,
        expiry:
          pm.exp_month && pm.exp_year
            ? `${String(pm.exp_month).padStart(2, "0")}/${String(pm.exp_year).slice(-2)}`
            : undefined,
        card_holder_name: pm.cardholderName || paymentDraft.card_holder_name || profile?.full_name || "",
        stripe_payment_method_id: tokenId,
        is_default: paymentMethods.length === 0,
      });
      const fresh = await getPaymentMethods().catch(() => null);
      if (fresh && fresh.length > 0) {
        setPaymentMethods(fresh);
      } else {
        setPaymentMethods((prev) => [
          added,
          ...prev
            .map((p) => (added.is_default ? { ...p, is_default: false } : p))
            .filter((p) => p.id !== added.id),
        ]);
      }
      setSelectedPaymentMethodId(added.id);
      setShowPaymentForm(false);
      toast.success(
        added.last4
          ? `${added.brand || "Card"} •••• ${added.last4} saved securely`
          : "Card saved securely"
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save card");
    }
  };

  const handleSetDefaultPayment = async (pm: PaymentMethod) => {
    try {
      await updatePaymentMethod(pm.id, { ...pm, is_default: true });
      setPaymentMethods((prev) =>
        prev.map((item) => ({ ...item, is_default: item.id === pm.id }))
      );
      setSelectedPaymentMethodId(pm.id);
      toast.success("Default payment method updated");
    } catch {
      toast.error("Failed to update default payment method");
    }
  };

  // Profile Save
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
      toast.success("Profile saved successfully");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save profile");
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Support Ticket Submit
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
      toast.success(`Support ticket #${newTkt.ticket_number} submitted`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to submit ticket");
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  // Delete Confirmation
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, id } = deleteTarget;
    setDeleteTarget(null);

    if (type === "order") {
      try {
        await cancelOrder(id);
        setOrders((prev) =>
          prev.map((o) => (o.id === id ? { ...o, status: "cancelled" } : o))
        );
        toast.success("Order cancelled");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to cancel order");
      }
    } else if (type === "delete_order") {
      try {
        await deleteOrder(id);
        setOrders((prev) => prev.filter((o) => o.id !== id && o.order_number !== id));
        setExpandedOrderId((prev) => (prev === id ? null : prev));
        setTrackingResult((prev) => (prev && prev.id === id ? null : prev));
        setLiveTrackingModalOrder((prev) => (prev && prev.id === id ? null : prev));
        toast.success("Order deleted");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to delete order");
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

  // Navigation Groups for Fixed Left All-Pages Dropdown
  const navGroups: ShopNavGroup[] = useMemo(
    () => [
      {
        title: "Shop & Orders",
        items: [
          {
            id: "overview",
            label: "Overview",
            icon: ShoppingBag,
            description: "Quick tracking, stats & recent orders",
          },
          {
            id: "orders",
            label: "Orders & Tracking",
            badge: orders.length,
            icon: Truck,
            description: "Order history, receipts & live tracking",
          },
          {
            id: "products",
            label: "Shop Catalog",
            badge: products.length,
            icon: Package,
            description: "Raw honey, smart hive gear & academy",
          },
          {
            id: "checkout",
            label: "Cart & Checkout",
            badge: cart.length,
            icon: ShoppingBag,
            description: "Review cart, promo codes & checkout",
          },
          {
            id: "wishlist",
            label: "Saved Wishlist",
            badge: wishlist.length,
            icon: Heart,
            description: "Your favorite items ready to order",
          },
        ],
      },
      {
        title: "Account & Billing",
        items: [
          {
            id: "addresses",
            label: "Delivery Addresses",
            badge: addresses.length,
            icon: MapPin,
            description: "Saved delivery drop-off points",
          },
          {
            id: "payments",
            label: "Payment Methods",
            badge: paymentMethods.length,
            icon: CreditCard,
            description: "M-Pesa numbers, cards & BeeYield Card",
          },
          {
            id: "profile",
            label: "My Profile",
            icon: User,
            description: "Personal details & account summary",
          },
        ],
      },
      {
        title: "Help & AI",
        items: [
          {
            id: "assistant",
            label: "CEBA AI Assistant",
            icon: Sparkles,
            description: "Instant help with orders & delivery",
          },
          {
            id: "support",
            label: "Help & Support",
            badge: supportTickets.length,
            icon: HelpCircle,
            description: "Open and track support tickets",
          },
        ],
      },
    ],
    [
      orders.length,
      products.length,
      cart.length,
      wishlist.length,
      addresses.length,
      paymentMethods.length,
      supportTickets.length,
    ]
  );

  const allNavItems: ShopNavItem[] = useMemo(
    () => navGroups.flatMap((g) => g.items),
    [navGroups]
  );

  const currentTabItem = useMemo(
    () => allNavItems.find((t) => t.id === activeTab) || allNavItems[0],
    [allNavItems, activeTab]
  );

  const customerName =
    customerProfile?.full_name ||
    shopUser?.full_name ||
    beeyieldProfile?.full_name ||
    shopUser?.email?.split("@")[0] ||
    "Guest";

  if (!isOpen && !embedded) return null;

  const dashboardShell = (
    <div className="min-h-screen bg-[#F9F7F2] text-neutral-900 flex flex-col">
      {/* Sticky Full-Width Header */}
      <ShopDashboardHeader
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        currentTabItem={currentTabItem}
        cartCount={cart.length}
        ordersCount={orders.length}
        addressesCount={addresses.length}
        paymentsCount={paymentMethods.length}
        wishlistCount={wishlist.length}
        isAuthenticated={isShopAuthenticated && Boolean(shopUser)}
        shopUser={shopUser}
        loading={loading}
        embedded={embedded}
        onOpenMobileSidebar={openMobileSidebar}
        onClose={onClose}
        onRefresh={() => void loadAllData()}
        onOpenCeba={() => openCebaDrawer()}
        onOpenSignIn={() => {
          setAuthModalTab("signin");
          setIsAuthModalOpen(true);
        }}
        onSignOut={async () => {
          await shopSignOut();
          void loadAllData();
          toast.success("Signed out successfully");
        }}
      />

      {/* Left Sidebar + Main Content */}
      <div className="flex-1 flex w-full max-w-[1440px] mx-auto">
        <ShopDashboardSidebar
          navGroups={navGroups}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={closeMobileSidebar}
        />

        {/* Main Content Container */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === "overview" && (
          <OverviewView
            customerName={customerName}
            isAuthenticated={isShopAuthenticated && Boolean(shopUser)}
            orders={orders}
            paidOrdersCount={paidOrders.length}
            activeOrdersCount={activeOrdersCount}
            totalSpentKes={totalSpentKes}
            wishlistCount={wishlist.length}
            products={products}
            quickTrackQuery={quickTrackQuery}
            quickTrackError={quickTrackError}
            isLoadingTracking={isLoadingTracking}
            onQuickTrackQueryChange={setQuickTrackQuery}
            onQuickTrackSubmit={() => void handleQuickTrack()}
            onNavigateTab={handleSelectTab}
            onOpenCeba={openCebaDrawer}
            onOpenTracking={(order) => void handleOpenTrackingModal(order)}
            onAddToCart={addToCart}
            onOpenSignIn={() => {
              setAuthModalTab("signin");
              setIsAuthModalOpen(true);
            }}
          />
        )}

        {activeTab === "orders" && (
          <OrdersView
            orders={orders}
            loading={loading}
            searchQuery={orderSearchQuery}
            onSearchQueryChange={setOrderSearchQuery}
            statusFilter={orderStatusFilter}
            onStatusFilterChange={setOrderStatusFilter}
            expandedOrderId={expandedOrderId}
            onToggleExpand={(id) =>
              setExpandedOrderId((prev) => (prev === id ? null : id))
            }
            trackingResult={trackingResult}
            onClearTrackingResult={() => setTrackingResult(null)}
            onOpenTrackingModal={(order) => void handleOpenTrackingModal(order)}
            onDownloadInvoice={handleDownloadInvoice}
            onRequestCancelOrder={(order) =>
              setDeleteTarget({
                type: "order",
                id: order.id,
                title: `Cancel Order #${order.order_number || order.id.slice(-8).toUpperCase()}?`,
              })
            }
            onRequestDeleteOrder={(order) =>
              setDeleteTarget({
                type: "delete_order",
                id: order.id,
                title: `Delete Order #${order.order_number || order.id.slice(-8).toUpperCase()}?`,
              })
            }
            onOpenCebaForOrder={(order) =>
              openCebaDrawer(
                `Help me check status and delivery details for order #${
                  order.order_number || order.id
                }.`
              )
            }
            onBrowseProducts={() => handleSelectTab("products")}
          />
        )}

        {activeTab === "products" && (
          <CatalogView
            products={products}
            loading={loading}
            searchQuery={catalogSearchQuery}
            onSearchQueryChange={setCatalogSearchQuery}
            category={productCategory}
            onCategoryChange={setProductCategory}
            selectedVariants={selectedVariants}
            onSelectVariant={(productId, idx) =>
              setSelectedVariants((prev) => ({ ...prev, [productId]: idx }))
            }
            onAddToCart={addToCart}
            onToggleWishlist={handleToggleWishlist}
            isInWishlist={isInWishlist}
            onGoToCheckout={() => handleSelectTab("checkout")}
            cartCount={cart.length}
          />
        )}

        {activeTab === "wishlist" && (
          <WishlistView
            wishlist={wishlist}
            onMoveToCart={handleMoveWishlistToCart}
            onRemoveWishlist={handleToggleWishlist}
            onBrowseProducts={() => handleSelectTab("products")}
          />
        )}

        {activeTab === "checkout" && (
          <CheckoutView
            cart={cart}
            addresses={addresses}
            paymentMethods={paymentMethods}
            selectedAddressId={selectedAddressId}
            onSelectAddressId={setSelectedAddressId}
            addressDraft={addressDraft}
            onAddressDraftChange={setAddressDraft}
            deliveryMethod={deliveryMethod}
            onDeliveryMethodChange={setDeliveryMethod}
            paymentMethodType={paymentMethodType}
            onPaymentMethodTypeChange={setPaymentMethodType}
            selectedPaymentMethodId={selectedPaymentMethodId}
            onSelectPaymentMethodId={setSelectedPaymentMethodId}
            mpesaPhone={mpesaPhone}
            onMpesaPhoneChange={setMpesaPhone}
            couponCode={couponCode}
            onCouponCodeChange={setCouponCode}
            couponDiscount={couponDiscount}
            onApplyCoupon={() => void handleApplyCoupon()}
            onRemoveCoupon={() => {
              setCouponDiscount(null);
              setCouponCode("");
            }}
            cartSubtotal={cartSubtotal}
            discountAmount={discountAmount}
            shippingCost={shippingCost}
            serviceFee={serviceFee}
            taxAmount={taxAmount}
            cartTotal={cartTotal}
            submitting={checkoutSubmitting}
            onUpdateQuantity={(cartItemId, currentQty, delta) =>
              cartUpdateQuantity(cartItemId, currentQty + delta)
            }
            onRemoveItem={cartRemoveFromCart}
            onClearCart={cartClearCart}
            onSubmitCheckout={() => void handleExecuteCheckout()}
            onBrowseProducts={() => handleSelectTab("products")}
            onManageAddresses={() => handleSelectTab("addresses")}
            onManagePayments={() => handleSelectTab("payments")}
          />
        )}

        {activeTab === "addresses" && (
          <AddressesView
            addresses={addresses}
            showForm={showAddressForm}
            editingAddressId={editingAddressId}
            draft={addressDraft}
            onDraftChange={setAddressDraft}
            onStartAdd={() => {
              setEditingAddressId(null);
              setAddressDraft({
                name: profile?.full_name || "",
                phone: profile?.phone || "",
                street: "",
                apartment: "",
                building: "",
                floor: "",
                city: "",
                county: "",
                postal_code: "",
                is_default: addresses.length === 0,
              });
              setShowAddressForm(true);
            }}
            onStartEdit={(addr) => {
              setEditingAddressId(addr.id);
              setAddressDraft({
                name: addr.name || "",
                phone: addr.phone || "",
                street: addr.street || "",
                apartment: addr.apartment || "",
                building: addr.building || "",
                floor: addr.floor || "",
                city: addr.city || "",
                county: addr.county || "",
                postal_code: addr.postal_code || "",
                is_default: Boolean(addr.is_default),
              });
              setShowAddressForm(true);
            }}
            onCancelForm={() => {
              setShowAddressForm(false);
              setEditingAddressId(null);
            }}
            onSaveAddress={handleSaveAddress}
            onDeleteAddress={(addr) =>
              setDeleteTarget({
                type: "address",
                id: addr.id,
                title: `Remove delivery address "${addr.street || addr.city}"?`,
              })
            }
            saving={savingAddress}
          />
        )}

        {activeTab === "payments" && (
          <PaymentsView
            paymentMethods={paymentMethods}
            showForm={showPaymentForm}
            formType={paymentFormType}
            draft={paymentDraft}
            onFormTypeChange={setPaymentFormType}
            onDraftChange={setPaymentDraft}
            onToggleForm={setShowPaymentForm}
            onSaveMpesa={handleSaveMpesaPayment}
            onStripeCardSaved={handleStripeCardSaved}
            onSetDefault={handleSetDefaultPayment}
            onDeletePayment={(pm) =>
              setDeleteTarget({
                type: "payment",
                id: pm.id,
                title: `Remove ${pm.brand || pm.type.toUpperCase()} payment method?`,
              })
            }
          />
        )}

        {activeTab === "profile" && (
          <ProfileView
            shopUser={shopUser}
            customerProfile={customerProfile}
            profileDraft={profileDraft}
            onProfileDraftChange={setProfileDraft}
            showEditModal={showProfileModal}
            onToggleEditModal={setShowProfileModal}
            isSavingProfile={isSavingProfile}
            onSaveProfile={handleSaveProfile}
            paidOrdersCount={paidOrders.length}
            totalSpentKes={totalSpentKes}
            addressesCount={addresses.length}
            wishlistCount={wishlist.length}
            isAuthenticated={isShopAuthenticated && Boolean(shopUser)}
            onOpenSignIn={() => {
              setAuthModalTab("signin");
              setIsAuthModalOpen(true);
            }}
          />
        )}

        {activeTab === "support" && (
          <SupportView
            tickets={supportTickets}
            orders={orders}
            showTicketModal={showTicketModal}
            onToggleTicketModal={setShowTicketModal}
            ticketDraft={ticketDraft}
            onTicketDraftChange={setTicketDraft}
            isSubmittingTicket={isSubmittingTicket}
            onSubmitTicket={handleSubmitTicket}
            onOpenCeba={openCebaDrawer}
          />
        )}

        {activeTab === "assistant" && (
          <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-xs overflow-hidden min-h-[600px]">
            <ShopCebaAssistant
              accessToken={shopSession?.access_token ?? null}
              isAuthenticated={
                isShopAuthenticated && Boolean(shopSession?.access_token)
              }
              customerName={
                shopUser?.full_name ?? customerProfile?.full_name ?? null
              }
              initialPrompt={cebaInitialPrompt}
              onInitialPromptConsumed={() => setCebaInitialPrompt(null)}
              onRequireSignIn={() => {
                setAuthModalTab("signin");
                setIsAuthModalOpen(true);
              }}
            />
          </div>
        )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <LiveTrackingModal
        order={liveTrackingModalOrder}
        trackingInfo={liveTrackingInfo}
        loading={isLoadingTracking}
        onClose={() => setLiveTrackingModalOrder(null)}
        onDownloadInvoice={handleDownloadInvoice}
        onOpenCeba={(prompt) => {
          setLiveTrackingModalOrder(null);
          openCebaDrawer(prompt);
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent className="bg-white border-neutral-200 rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-neutral-900">
              {deleteTarget?.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-neutral-600">
              This action cannot be undone. It will remove this item from your
              account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl"
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShopAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        defaultTab={authModalTab}
      />

      {mpesaModalData && (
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
      )}

      {stripeCheckoutOrder && (
        <Dialog
          open={Boolean(stripeCheckoutOrder)}
          onOpenChange={(open) => !open && setStripeCheckoutOrder(null)}
        >
          <DialogContent className="max-w-lg w-full bg-white border border-neutral-200 rounded-2xl p-6">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-neutral-900">
                Complete Card Payment · Order #{stripeCheckoutOrder.orderNumber}
              </DialogTitle>
              <DialogDescription className="text-xs text-neutral-600">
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
                toast.success(
                  `Card payment settled for Order #${stripeCheckoutOrder.orderNumber}!`
                );
                setStripeCheckoutOrder(null);
                cartClearCart();
                void loadAllData();
                handleSelectTab("orders");
              }}
              onUnavailable={() => {
                toast.error(
                  `Stripe checkout unavailable. Order #${stripeCheckoutOrder.orderNumber} remains Payment Pending — complete payment via M-Pesa in Orders.`
                );
                setStripeCheckoutOrder(null);
                void loadAllData();
                handleSelectTab("orders");
              }}
            />
          </DialogContent>
        </Dialog>
      )}

      <Sheet open={isCebaDrawerOpen} onOpenChange={setIsCebaDrawerOpen}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-md p-0 flex flex-col gap-0 border-l border-neutral-200 bg-white"
        >
          <SheetTitle className="sr-only">CEBA AI Shop Assistant</SheetTitle>
          <SheetDescription className="sr-only">
            Private shop assistant for your orders, delivery tracking, and
            payments.
          </SheetDescription>
          <ShopCebaAssistant
            compact
            accessToken={shopSession?.access_token ?? null}
            isAuthenticated={
              isShopAuthenticated && Boolean(shopSession?.access_token)
            }
            customerName={
              shopUser?.full_name ?? customerProfile?.full_name ?? null
            }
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
    </div>
  );

  if (embedded) {
    return dashboardShell;
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#F9F7F2] overflow-y-auto">
      {dashboardShell}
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
