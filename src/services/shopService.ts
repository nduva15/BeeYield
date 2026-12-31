import { supabaseBeeYield, supabaseCEBA, supabaseShop as _supabaseShop } from "@/lib/supabase";
import { supabase as supabaseMain } from "@/integrations/supabase/client";
import { API_BASE_URL, apiDelete, apiGet, apiPost, apiPut, getAuthHeaders } from "./api";

export const getShopClient = () => {
    if (typeof window !== "undefined") {
        const path = window.location.pathname.toLowerCase();

        if ((path.includes("/ceba") || path.startsWith("/admin")) && supabaseCEBA) {
            return supabaseCEBA as any;
        }

        if (path.includes("/beeyield") && supabaseBeeYield) {
            return supabaseBeeYield as any;
        }
    }

    return (_supabaseShop || supabaseMain) as any;
};

const supabaseShop = (_supabaseShop || supabaseMain) as any;
const getPaymentsClient = getShopClient;

const FALLBACK_ORDER_STATUSES = ["pending", "processing", "shipped", "completed"] as const;

const toNumber = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const toString = (value: unknown, fallback = "") => {
    if (typeof value === "string") return value;
    if (value === null || value === undefined) return fallback;
    return String(value);
};

const toArray = <T>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);

const sortOrders = <T extends { created_at?: string }>(orders: T[]) => (
    [...orders].sort((a, b) => (
        new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    ))
);

export interface ProductVariant {
    id: string;
    size: string;
    price_kes: number;
    stock_quantity: number;
    is_available: boolean;
    batch_code?: string;
}

export interface Product {
    id: string;
    name: string;
    description: string;
    category: string;
    badge: string | null;
    images: string[];
    rating: number;
    review_count: number;
    is_active: boolean;
    variants: ProductVariant[];
    floral_source?: string;
    origin_region?: string;
    batch_code?: string;
    hive_code?: string;
    traceability_features?: string[];
    purity_guarantee?: string;
}

export interface CheckoutOrderItem {
    product_id: string;
    variant_id: string;
    quantity: number;
    unit_price?: number;
    product_name?: string;
    variant_size?: string;
    product_image?: string;
}

export interface CheckoutOrder {
    shipping_address: {
        first_name: string;
        last_name: string;
        email: string;
        phone: string;
        address: string;
        city: string;
        county: string;
        postal_code?: string;
    };
    payment_method: "mpesa" | "card";
    payment_method_id?: string;
    mpesa_phone?: string;
    delivery_method?: "delivery" | "pickup";
    items: CheckoutOrderItem[];
    total_kes: number;
    coupon_code?: string;
    ref_batch_code?: string;
    whatsapp_opt_in?: boolean;
    notes?: string;
    idempotency_key?: string;
}

export interface CheckoutResponse {
    order_id: string;
    order_number: string;
    status: string;
    message: string;
    guest_token?: string;
    payment_info?: any;
    checkout_request_id?: string;
    mpesa_phone?: string;
    batches?: string[];
}

export interface MpesaPaymentStatusResponse {
    status: string;
    paid: boolean;
    order_id?: string;
    order_number?: string;
    amount?: number;
    transaction_id?: string;
    mpesa_code?: string;
    message?: string;
}

export interface Address {
    id: string;
    name: string;
    email?: string;
    phone: string;
    street: string;
    apartment?: string;
    building?: string;
    floor?: string;
    city: string;
    county: string;
    postal_code?: string;
    is_default: boolean;
    user_id?: string;
}

export interface PaymentMethod {
    id: string;
    type: "card" | "mpesa";
    provider?: string;
    brand?: string;
    last4?: string;
    phone?: string;
    expiry_month?: number;
    expiry_year?: number;
    expiry?: string;
    card_holder_name?: string;
    is_default?: boolean;
    status?: string;
    created_at?: string;
    stripe_payment_method_id?: string;
}

export interface OrderItem {
    id: string;
    product_id: string;
    variant_id: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    price_at_purchase: number;
    product_name: string;
    product_image?: string;
    product?: Product;
    variant_size: string;
}

export interface Order {
    id: string;
    order_id?: string;
    order_number: string;
    status: string;
    total_kes: number;
    total_amount: number;
    payment_method: string;
    created_at: string;
    payment_status?: string;
    mpesa_code?: string;
    idempotency_key?: string;
    notes?: string;
    shipping_address: {
        first_name?: string;
        last_name?: string;
        name?: string;
        email?: string;
        phone?: string;
        address?: string;
        street?: string;
        city?: string;
        county?: string;
        postal_code?: string;
    };
    items: OrderItem[];
}

export interface WishlistItem {
    id: string;
    name: string;
    description: string;
    price: number;
    image?: string;
    category: string;
    badge: string | null;
    inStock: boolean;
    added_at?: string;
}

export interface TrackingEvent {
    status: string;
    description: string;
    created_at: string;
    location?: string;
}

export interface TrackingInfo {
    order_id: string;
    current_status: string;
    estimated_delivery: string;
    events: TrackingEvent[];
}

export interface ShopDashboardStats {
    total_orders: number;
    active_orders: number;
    completed_orders: number;
    total_spent_kes: number;
    wishlist_items: number;
    saved_addresses: number;
    saved_payment_methods: number;
}

export interface ShopDashboardSummary {
    stats: ShopDashboardStats;
    recent_orders: Order[];
    addresses: Address[];
    payment_methods: PaymentMethod[];
    wishlist: WishlistItem[];
    recommendations: Product[];
}

export interface CouponValidationResult {
    valid: boolean;
    code: string;
    discount_percent: number;
    discount_amount: number;
    message: string;
}

const normalizeVariant = (variant: any): ProductVariant => ({
    id: toString(variant?.id || variant?.variant_id || variant?.size || "variant"),
    size: toString(variant?.size, "Standard"),
    price_kes: toNumber(variant?.price_kes),
    stock_quantity: toNumber(variant?.stock_quantity),
    is_available: Boolean(
        variant?.is_available ?? (toNumber(variant?.stock_quantity) > 0)
    ),
    batch_code: variant?.batch_code ? toString(variant.batch_code) : undefined,
});

const sanitizeProductImagePath = (src: string, productName?: string): string => {
    if (src === "/images/products/beehub_v2.png") {
        return productName?.toLowerCase().includes("scale")
            ? "/images/products/beehub_hive_scale.png"
            : "/images/products/beeyield_sensor.png";
    }
    return src;
};

const normalizeProduct = (product: any): Product => {
    const productName = toString(product?.name, "BeeYield Product");
    let images = toArray<string>(product?.images)
        .filter(Boolean)
        .map((img) => sanitizeProductImagePath(img, productName));

    // Add default images for honey products if they are missing (Supabase fallback)
    if (images.length === 0 && toString(product?.category) === 'honey') {
        images = [
            "/images/products/beeyield_honey_500g.png",
            "/images/products/beeyield_honey_250g.png",
            "/images/products/beeyield_honey_500g.png",
            "/images/products/beeyield_honey_1kg.png"
        ];
    }

    const variants = toArray<any>(product?.variants || product?.product_variants).map(normalizeVariant);

    return {
        id: toString(product?.id),
        name: productName,
        description: toString(product?.description),
        category: toString(product?.category, "honey"),
        badge: product?.badge ? toString(product.badge) : null,
        images,
        rating: toNumber(product?.rating),
        review_count: toNumber(product?.review_count),
        is_active: Boolean(product?.is_active ?? true),
        variants,
        floral_source: product?.floral_source ? toString(product.floral_source) : undefined,
        origin_region: product?.origin_region ? toString(product.origin_region) : undefined,
        batch_code: product?.batch_code ? toString(product.batch_code) : undefined,
        hive_code: product?.hive_code ? toString(product.hive_code) : undefined,
        traceability_features: Array.isArray(product?.traceability_features)
            ? product.traceability_features.map((f: unknown) => toString(f)).filter(Boolean)
            : undefined,
        purity_guarantee: product?.purity_guarantee ? toString(product.purity_guarantee) : undefined,
    };
};


const normalizeAddress = (address: any): Address => ({
    id: toString(address?.id || address?.address_id || "address"),
    name: toString(address?.name, "Address"),
    email: address?.email ? toString(address.email) : undefined,
    phone: toString(address?.phone),
    street: toString(address?.street || address?.address),
    apartment: address?.apartment ? toString(address.apartment) : undefined,
    building: address?.building ? toString(address.building) : undefined,
    floor: address?.floor ? toString(address.floor) : undefined,
    city: toString(address?.city),
    county: toString(address?.county),
    postal_code: address?.postal_code ? toString(address.postal_code) : undefined,
    is_default: Boolean(address?.is_default),
    user_id: address?.user_id ? toString(address.user_id) : undefined,
});

const buildAddressPayload = (address: any) => ({
    name: toString(address?.name, "Address"),
    email: address?.email ? toString(address.email) : null,
    phone: toString(address?.phone),
    street: toString(address?.street || address?.address),
    apartment: address?.apartment ? toString(address.apartment) : null,
    building: address?.building ? toString(address.building) : null,
    floor: address?.floor ? toString(address.floor) : null,
    city: toString(address?.city),
    county: toString(address?.county),
    postal_code: address?.postal_code
        ? toString(address.postal_code)
        : address?.postalCode
            ? toString(address.postalCode)
            : null,
    is_default: Boolean(address?.is_default ?? address?.isDefault),
});

export const normalizeKenyanMpesaPhone = (raw: string): string => {
    const digits = toString(raw).replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10 && (digits[1] === "7" || digits[1] === "1")) {
        return `254${digits.slice(1)}`;
    }
    if (digits.startsWith("254") && digits.length === 12 && (digits[3] === "7" || digits[3] === "1")) {
        return digits;
    }
    if (digits.length === 9 && (digits[0] === "7" || digits[0] === "1")) {
        return `254${digits}`;
    }
    throw new Error("Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 254712345678).");
};

const emitPaymentMethodsChanged = () => {
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("beeyield:payment-methods-changed"));
    }
};

const resolveAuthenticatedPaymentClient = async (): Promise<{ client: any; user: any } | null> => {
    const candidates = [getShopClient(), supabaseShop, supabaseMain, supabaseBeeYield].filter(Boolean);
    const seen = new Set<any>();
    for (const candidate of candidates) {
        if (seen.has(candidate)) continue;
        seen.add(candidate);
        try {
            const { data } = await candidate.auth.getUser();
            if (data?.user?.id) {
                return { client: candidate, user: data.user };
            }
        } catch {
            // Try next Supabase client
        }
    }
    return null;
};

const normalizePaymentMethod = (method: any): PaymentMethod => {
    const type = toString(method?.type, "card").toLowerCase() === "mpesa" ? "mpesa" : "card";
    const holder = method?.card_holder_name ? toString(method.card_holder_name) : undefined;
    const rawPhone = method?.phone ? toString(method.phone) : undefined;
    let resolvedPhone = rawPhone;
    if (!resolvedPhone && type === "mpesa" && holder) {
        const digits = holder.replace(/\D/g, "");
        if (digits.length === 12 && digits.startsWith("254")) {
            resolvedPhone = digits;
        }
    }

    return {
        id: toString(method?.id || method?.stripe_payment_method_id || `pm_${Date.now()}`),
        type,
        provider: method?.provider ? toString(method.provider) : type === "mpesa" ? "M-Pesa" : undefined,
        brand: method?.brand
            ? toString(method.brand)
            : method?.provider
                ? toString(method.provider)
                : type === "mpesa"
                    ? "M-Pesa"
                    : undefined,
        last4: method?.last4
            ? toString(method.last4)
            : resolvedPhone
                ? resolvedPhone.slice(-4)
                : undefined,
        phone: resolvedPhone,
        expiry_month: method?.expiry_month ? toNumber(method.expiry_month) : undefined,
        expiry_year: method?.expiry_year ? toNumber(method.expiry_year) : undefined,
        expiry: method?.expiry
            ? toString(method.expiry)
            : method?.expiry_month && method?.expiry_year
                ? `${String(method.expiry_month).padStart(2, "0")}/${String(method.expiry_year).slice(-2)}`
                : undefined,
        card_holder_name: holder,
        is_default: Boolean(method?.is_default ?? method?.isDefault),
        status: method?.status ? toString(method.status) : "active",
        created_at: method?.created_at ? toString(method.created_at) : undefined,
        stripe_payment_method_id: method?.stripe_payment_method_id
            ? toString(method.stripe_payment_method_id)
            : undefined,
    };
};

const buildPaymentMethodPayload = (method: any) => {
    const type = toString(method?.type, "card").toLowerCase() === "mpesa" ? ("mpesa" as const) : ("card" as const);
    let normalizedPhone: string | undefined;
    if (type === "mpesa" && (method?.phone || method?.card_holder_name)) {
        const rawCandidate = toString(method?.phone || method?.card_holder_name).trim();
        if (rawCandidate) {
            normalizedPhone = normalizeKenyanMpesaPhone(rawCandidate);
        }
    }

    const rawLast4 = toString(method?.last4).replace(/\D/g, "");
    const last4 = rawLast4.length >= 4
        ? rawLast4.slice(-4)
        : type === "mpesa" && normalizedPhone
            ? normalizedPhone.slice(-4)
            : undefined;

    const brand = toString(method?.brand || method?.provider) || (type === "mpesa" ? "M-Pesa" : undefined);

    const expiry = toString(method?.expiry);
    const [expiryMonthRaw, expiryYearRaw] = expiry.includes("/") ? expiry.split("/") : [undefined, undefined];
    const parsedMonth = method?.expiry_month
        ? toNumber(method.expiry_month)
        : expiryMonthRaw
            ? toNumber(expiryMonthRaw)
            : undefined;
    let parsedYear = method?.expiry_year
        ? toNumber(method.expiry_year)
        : expiryYearRaw
            ? toNumber(expiryYearRaw)
            : undefined;
    if (parsedYear && parsedYear < 100) {
        parsedYear += 2000;
    }

    return {
        id: method?.id || method?.stripe_payment_method_id || undefined,
        stripe_payment_method_id: method?.stripe_payment_method_id ? toString(method.stripe_payment_method_id) : undefined,
        type,
        provider: brand,
        brand,
        phone: normalizedPhone,
        last4,
        expiry: expiry || (parsedMonth && parsedYear ? `${String(parsedMonth).padStart(2, "0")}/${String(parsedYear).slice(-2)}` : undefined),
        expiry_month: parsedMonth && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : undefined,
        expiry_year: parsedYear && parsedYear >= 2000 ? parsedYear : undefined,
        card_holder_name: type === "mpesa"
            ? (normalizedPhone || toString(method?.card_holder_name))
            : (method?.card_holder_name ? toString(method.card_holder_name) : ""),
        is_default: Boolean(method?.is_default ?? method?.isDefault),
        status: "active",
        created_at: method?.created_at || new Date().toISOString(),
    };
};

const normalizeOrderItem = (item: any): OrderItem => {
    const productRaw = item?.product || {};
    const product = Object.keys(productRaw).length ? normalizeProduct(productRaw) : undefined;
    const quantity = toNumber(item?.quantity, 1);
    const unitPrice = toNumber(
        item?.unit_price ?? item?.price_at_purchase ?? item?.product_price ?? productRaw?.price_kes
    );

    return {
        id: toString(item?.id || `${item?.product_id || productRaw?.id || "item"}-${item?.variant_id || "default"}`),
        product_id: toString(item?.product_id || productRaw?.id),
        variant_id: toString(item?.variant_id || item?.variant?.id || "default"),
        quantity,
        unit_price: unitPrice,
        total_price: toNumber(item?.total_price, unitPrice * quantity),
        price_at_purchase: toNumber(item?.price_at_purchase, unitPrice),
        product_name: toString(item?.product_name || productRaw?.name, "BeeYield Product"),
        product_image: toArray<string>(productRaw?.images)[0] || item?.product_image || undefined,
        product,
        variant_size: toString(item?.variant_size || item?.size || item?.variant?.size, "Standard"),
    };
};

const normalizeOrder = (order: any): Order => {
    const total = toNumber(order?.total_kes ?? order?.total_amount);
    const shippingAddress = order?.shipping_address || {};

    return {
        id: toString(order?.id || order?.order_id),
        order_id: order?.order_id ? toString(order.order_id) : undefined,
        order_number: toString(order?.order_number || order?.id),
        status: toString(order?.status, "pending"),
        total_kes: total,
        total_amount: total,
        payment_method: toString(order?.payment_method, "mpesa"),
        created_at: toString(order?.created_at, new Date().toISOString()),
        payment_status: order?.payment_status ? toString(order.payment_status) : undefined,
        mpesa_code: order?.mpesa_code ? toString(order.mpesa_code) : undefined,
        idempotency_key: order?.idempotency_key ? toString(order.idempotency_key) : undefined,
        notes: order?.notes ? toString(order.notes) : undefined,
        shipping_address: {
            first_name: shippingAddress?.first_name ? toString(shippingAddress.first_name) : undefined,
            last_name: shippingAddress?.last_name ? toString(shippingAddress.last_name) : undefined,
            name: shippingAddress?.name ? toString(shippingAddress.name) : undefined,
            email: shippingAddress?.email ? toString(shippingAddress.email) : undefined,
            phone: shippingAddress?.phone ? toString(shippingAddress.phone) : undefined,
            address: shippingAddress?.address ? toString(shippingAddress.address) : undefined,
            street: shippingAddress?.street ? toString(shippingAddress.street) : undefined,
            city: shippingAddress?.city ? toString(shippingAddress.city) : undefined,
            county: shippingAddress?.county ? toString(shippingAddress.county) : undefined,
            postal_code: shippingAddress?.postal_code ? toString(shippingAddress.postal_code) : undefined,
        },
        items: toArray<any>(order?.items).map(normalizeOrderItem),
    };
};

const normalizeTrackingInfo = (tracking: any): TrackingInfo => {
    const events = toArray<any>(tracking?.events).map((event) => ({
        status: toString(event?.status, "pending"),
        description: toString(event?.description, "Awaiting next fulfillment step."),
        created_at: toString(event?.created_at, new Date().toISOString()),
        location: event?.location ? toString(event.location) : undefined,
    }));

    if (events.length === 0) {
        const steps = toArray<any>(tracking?.steps);
        steps.forEach((step, index) => {
            if (step?.completed || index === 0) {
                events.push({
                    status: toString(step?.status || step?.label, FALLBACK_ORDER_STATUSES[Math.min(index, FALLBACK_ORDER_STATUSES.length - 1)]),
                    description: toString(step?.description || step?.label, "Fulfillment step recorded."),
                    created_at: toString(step?.created_at, new Date().toISOString()),
                    location: step?.location ? toString(step.location) : undefined,
                });
            }
        });
    }

    const currentStatus = toString(
        tracking?.current_status || tracking?.status || events[events.length - 1]?.status,
        "pending"
    );

    return {
        order_id: toString(tracking?.order_id),
        current_status: currentStatus,
        estimated_delivery: toString(
            tracking?.estimated_delivery,
            currentStatus === "completed" ? "Delivered" : "Within 24 hours"
        ),
        events,
    };
};

const normalizeWishlistItem = (item: any): WishlistItem => {
    const product = item?.product || {};
    const variants = toArray<any>(product?.variants || product?.product_variants).map(normalizeVariant);
    const inStock = variants.length > 0
        ? variants.some((variant) => variant.is_available && variant.stock_quantity > 0)
        : Boolean(product?.is_active ?? item?.in_stock ?? true);

    return {
        id: toString(item?.product_id || product?.id || item?.id),
        name: toString(product?.name || item?.product_name, "BeeYield Product"),
        description: toString(product?.description || item?.description),
        price: toNumber(
            item?.product_price ??
            product?.price_kes ??
            product?.variants?.[0]?.price_kes ??
            product?.product_variants?.[0]?.price_kes ??
            item?.price
        ),
        image: toArray<string>(product?.images)[0] || item?.product_image || item?.image,
        category: toString(product?.category || item?.category, "honey"),
        badge: product?.badge ? toString(product.badge) : item?.badge ? toString(item.badge) : null,
        inStock,
        added_at: item?.created_at ? toString(item.created_at) : item?.added_at ? toString(item.added_at) : undefined,
    };
};

export const add_to_cart = async (item: any) => apiPost<any>("/shop/cart/add", item);

// Kept empty for type/export compatibility; live catalog is always fetched from API or Supabase.
export const DEFAULT_PRODUCTS: Product[] = [];

const isUuid = (val?: string | null): boolean =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val));

export const getProducts = async (category_name?: string): Promise<Product[]> => {
    let apiError: unknown = null;

    // 1. Try REST API
    try {
        const data = await apiGet<any[]>(
            "/shop/products",
            category_name && category_name !== "all" ? { category: category_name } : undefined
        );
        if (Array.isArray(data)) {
            return data.map(normalizeProduct);
        }
    } catch (err) {
        apiError = err;
    }

    // 2. Fallback to direct Supabase products + product_variants select
    try {
        let query = getShopClient()
            .from("products")
            .select("*, variants:product_variants(*)")
            .eq("is_active", true);

        if (category_name && category_name !== "all") {
            query = query.eq("category", category_name);
        }

        const { data, error: sbError } = await query;
        if (sbError) {
            throw new Error(sbError.message || "Failed to query products from Supabase");
        }
        return toArray<any>(data).map(normalizeProduct);
    } catch (sbErr: any) {
        if (apiError || sbErr) {
            throw new Error(
                sbErr?.message || (apiError as Error)?.message || "Unable to load store products. Please try again.",
                { cause: sbErr }
            );
        }
        return [];
    }
};

export const getProduct = async (productId: string): Promise<Product | null> => {
    let apiError: unknown = null;

    try {
        const data = await apiGet<any>(`/shop/products/${encodeURIComponent(productId)}`);
        if (data && data.id) return normalizeProduct(data);
    } catch (err) {
        apiError = err;
    }

    try {
        const { data, error: sbError } = await getShopClient()
            .from("products")
            .select("*, variants:product_variants(*)")
            .eq("id", productId)
            .maybeSingle();

        if (sbError) {
            throw new Error(sbError.message || "Failed to fetch product");
        }
        return data ? normalizeProduct(data) : null;
    } catch (sbErr: any) {
        if (apiError && (apiError as any)?.status !== 404) {
            throw new Error(
                sbErr?.message || (apiError as Error)?.message || "Unable to load product details.",
                { cause: sbErr }
            );
        }
        return null;
    }
};

export const validateCoupon = async (code: string, amount: number): Promise<CouponValidationResult> => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
        return {
            valid: false,
            code: "",
            discount_percent: 0,
            discount_amount: 0,
            message: "Please enter a coupon code.",
        };
    }

    // 1. Attempt API validation
    try {
        const response = await apiPost<any>("/shop/checkout/coupon/validate", { code: trimmed, amount });
        if (response && response.valid !== undefined) {
            return {
                valid: Boolean(response.valid),
                code: toString(response.code || trimmed).toUpperCase(),
                discount_percent: toNumber(response.discount_percent),
                discount_amount: toNumber(response.discount_amount),
                message: toString(response.message, response.valid ? "Coupon applied." : "Invalid or expired coupon."),
            };
        }
    } catch (_) {
        // Fallback to direct Supabase public.coupons query
    }

    // 2. Direct Supabase public.coupons query
    try {
        const { data: coupon, error } = await getShopClient()
            .from("coupons")
            .select("*")
            .eq("code", trimmed)
            .eq("is_active", true)
            .maybeSingle();

        if (error) {
            return {
                valid: false,
                code: trimmed,
                discount_percent: 0,
                discount_amount: 0,
                message: "Unable to validate coupon code right now.",
            };
        }

        if (!coupon) {
            return {
                valid: false,
                code: trimmed,
                discount_percent: 0,
                discount_amount: 0,
                message: "Invalid or expired coupon code.",
            };
        }

        if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
            return {
                valid: false,
                code: trimmed,
                discount_percent: 0,
                discount_amount: 0,
                message: "This coupon code has expired.",
            };
        }

        const minAmount = toNumber(coupon.min_amount ?? coupon.minimum_amount, 0);
        if (amount < minAmount) {
            return {
                valid: false,
                code: trimmed,
                discount_percent: 0,
                discount_amount: 0,
                message: `Minimum order of KES ${minAmount.toLocaleString()} required for this coupon.`,
            };
        }

        const discountPercent = toNumber(coupon.discount_percent, 0);
        const discountAmount = discountPercent > 0
            ? Math.round((amount * discountPercent) / 100)
            : toNumber(coupon.discount_amount, 0);

        return {
            valid: true,
            code: trimmed,
            discount_percent: discountPercent,
            discount_amount: discountAmount,
            message: toString(coupon.description, `Coupon ${trimmed} applied!`),
        };
    } catch {
        return {
            valid: false,
            code: trimmed,
            discount_percent: 0,
            discount_amount: 0,
            message: "Unable to validate coupon code right now.",
        };
    }
};

export const initializeCheckout = async (orderData: CheckoutOrder, _accessToken?: string): Promise<CheckoutResponse> => {
    const deliveryMethod = orderData.delivery_method || "delivery";
    const payload = {
        ...orderData,
        delivery_method: deliveryMethod,
    };

    const client = getShopClient();
    let authUser: any = null;
    try {
        const { data: authData } = await client.auth.getUser();
        authUser = authData?.user;
    } catch (_) {}

    let generatedId = "";
    let generatedNum = `BY-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    let paymentInfo: any = null;
    let batches: string[] | undefined = undefined;
    let guestToken: string | undefined = undefined;
    let persistedViaApi = false;
    let apiError: any = null;

    // 1. Try API Checkout
    try {
        const response = await apiPost<any>("/shop/checkout/init", payload);
        if (response?.status === "error") {
            throw new Error(response?.message || "Checkout rejected by server.");
        }
        if (response?.order_id) {
            generatedId = toString(response.order_id);
            generatedNum = toString(response.order_number || generatedNum);
            paymentInfo = response.payment_info;
            batches = Array.isArray(response.batches) ? response.batches : undefined;
            guestToken = typeof response.guest_token === "string" && response.guest_token.trim()
                ? response.guest_token.trim()
                : undefined;
            if (guestToken && typeof window !== "undefined") {
                try {
                    window.sessionStorage?.setItem(`beeyield_guest_order_token_${generatedId}`, guestToken);
                    window.sessionStorage?.setItem(`beeyield_guest_order_token_${generatedNum}`, guestToken);
                } catch {}
            }
            persistedViaApi = true;
        }
    } catch (err: any) {
        apiError = err;
        // Surface genuine 4xx business/auth validation errors immediately,
        // while letting 404/405 gateway/routing misses fall back to direct Supabase settlement.
        if (
            err?.status &&
            err.status >= 400 &&
            err.status < 500 &&
            err.status !== 404 &&
            err.status !== 405
        ) {
            throw new Error(err.message || "Checkout validation failed.", { cause: err });
        }
        console.warn("API checkout unavailable, falling back to direct Supabase settlement:", err);
    }

    // 2. Direct Supabase fallback ONLY if API did not already persist the order
    if (!persistedViaApi) {
        if (!authUser?.id) {
            throw new Error(apiError?.message || "Please sign in to complete your order.");
        }

        // Look up variant prices from Supabase if not provided on items
        const variantIds = orderData.items.map((i) => i.variant_id).filter(isUuid);
        const variantPriceMap = new Map<string, number>();
        if (variantIds.length > 0) {
            const { data: variants } = await (client as any)
                .from("product_variants")
                .select("id, price_kes")
                .in("id", variantIds);
            toArray<any>(variants).forEach((v) => {
                variantPriceMap.set(v.id, toNumber(v.price_kes));
            });
        }

        const shippingPayload = {
            ...orderData.shipping_address,
            delivery_method: deliveryMethod,
        };

        const { data: sbOrder, error: orderError } = await (client as any)
            .from("orders")
            .insert({
                user_id: authUser.id,
                order_number: generatedNum,
                total_kes: orderData.total_kes,
                status: "pending",
                payment_status: "pending",
                shipping_address: shippingPayload,
                payment_method: orderData.payment_method,
                notes: orderData.notes || null,
                idempotency_key: orderData.idempotency_key || null,
            })
            .select()
            .single();

        if (orderError || !sbOrder) {
            throw new Error(orderError?.message || apiError?.message || "Could not create order in database.");
        }

        generatedId = sbOrder.id;
        generatedNum = sbOrder.order_number || generatedNum;

        const orderItems = orderData.items.map((item) => {
            const priceAtPurchase = toNumber(
                item.unit_price ?? variantPriceMap.get(item.variant_id),
                0
            );
            return {
                order_id: sbOrder.id,
                product_id: isUuid(item.product_id) ? item.product_id : null,
                variant_id: isUuid(item.variant_id) ? item.variant_id : null,
                quantity: Math.max(1, toNumber(item.quantity, 1)),
                price_at_purchase: priceAtPurchase,
            };
        });

        const { error: itemsError } = await (client as any).from("order_items").insert(orderItems);
        if (itemsError) {
            throw new Error(itemsError.message || "Failed to record order items.");
        }
    }

    const newOrderRecord: Order = {
        id: generatedId,
        order_id: generatedId,
        order_number: generatedNum,
        status: "pending",
        total_kes: orderData.total_kes,
        total_amount: orderData.total_kes,
        payment_method: orderData.payment_method,
        payment_status: "pending",
        idempotency_key: orderData.idempotency_key,
        notes: orderData.notes,
        created_at: new Date().toISOString(),
        shipping_address: {
            name: `${orderData.shipping_address.first_name} ${orderData.shipping_address.last_name}`.trim(),
            first_name: orderData.shipping_address.first_name,
            last_name: orderData.shipping_address.last_name,
            email: orderData.shipping_address.email,
            phone: orderData.shipping_address.phone,
            address: orderData.shipping_address.address,
            street: orderData.shipping_address.address,
            city: orderData.shipping_address.city,
            county: orderData.shipping_address.county,
            postal_code: orderData.shipping_address.postal_code,
        },
        items: orderData.items.map((it) => {
            const unitPrice = toNumber(it.unit_price, 0);
            return {
                id: `${it.product_id}-${it.variant_id}`,
                product_id: it.product_id,
                variant_id: it.variant_id,
                quantity: it.quantity,
                unit_price: unitPrice,
                total_price: unitPrice * it.quantity,
                price_at_purchase: unitPrice,
                product_name: it.product_name || "BeeYield Product",
                product_image: it.product_image,
                variant_size: it.variant_size || "Standard",
            };
        }),
    };

    if (authUser) {
        try {
            const currentOrders = toArray<any>(authUser.user_metadata?.orders || []);
            const updatedOrders = [newOrderRecord, ...currentOrders.filter((o: any) => o.id !== generatedId)];
            await client.auth.updateUser({
                data: { orders: updatedOrders },
            });
        } catch (metaErr) {
            console.warn("Could not sync order to Supabase auth user_metadata:", metaErr);
        }
    }

    try {
        const localOrders = JSON.parse(localStorage.getItem('beeyield_customer_orders') || '[]');
        const updatedLocal = [newOrderRecord, ...toArray<any>(localOrders).filter((o: any) => o.id !== generatedId)];
        localStorage.setItem('beeyield_customer_orders', JSON.stringify(updatedLocal));
    } catch (_) {}

    const checkoutReqId = paymentInfo?.CheckoutRequestID || paymentInfo?.checkout_request_id || undefined;
    const phoneUsed = orderData.mpesa_phone || orderData.shipping_address?.phone;

    return {
        order_id: generatedId,
        order_number: generatedNum,
        status: "success",
        message: `Order #${generatedNum} placed successfully.`,
        guest_token: guestToken,
        payment_info: paymentInfo,
        checkout_request_id: checkoutReqId,
        mpesa_phone: phoneUsed,
        batches,
    };
};

export const checkMpesaPaymentStatus = async (
    idOrKey: string,
    opts?: { phone?: string; guestToken?: string }
): Promise<MpesaPaymentStatusResponse> => {
    try {
        const params: Record<string, string> = {};
        if (opts?.phone) params.phone = opts.phone;
        const headers: Record<string, string> = {};
        if (opts?.guestToken) headers["X-Guest-Order-Token"] = opts.guestToken;
        const res = await apiGet<MpesaPaymentStatusResponse>(
            `/shop/checkout/status/${encodeURIComponent(idOrKey)}`,
            Object.keys(params).length > 0 ? params : undefined,
            Object.keys(headers).length > 0 ? { headers } : undefined
        );
        if (res) return res;
    } catch (e) {
        console.warn("API checkMpesaPaymentStatus failed, checking Supabase order record:", e);
    }

    try {
        const client = getShopClient();
        const { data } = await (client as any)
            .from("orders")
            .select("id, order_number, total_kes, payment_status, status")
            .or(`id.eq.${idOrKey},order_number.eq.${idOrKey},idempotency_key.eq.${idOrKey}`)
            .maybeSingle();

        if (data && (data.payment_status === "paid" || data.payment_status === "completed")) {
            return {
                status: "completed",
                paid: true,
                order_id: data.id,
                order_number: data.order_number,
                amount: toNumber(data.total_kes),
            };
        }
    } catch (_) {}

    return { status: 'pending', paid: false };
};

export const initiateMpesaStkPush = async (
    orderId: string,
    phone: string,
    amount?: number,
    guestToken?: string
): Promise<any> => {
    try {
        const res = await apiPost<any>(
            "/shop/checkout/mpesa-push",
            {
                order_id: orderId,
                phone,
                amount,
            },
            guestToken ? { headers: { "X-Guest-Order-Token": guestToken } } : undefined
        );
        if (res?.status === "error" || res?.error) {
            throw new Error(res.message || res.error || "Failed to initiate M-Pesa STK push.");
        }
        return res;
    } catch (err: any) {
        throw new Error(
            err?.message || "M-Pesa STK push service is currently unavailable. Please try again.",
            { cause: err }
        );
    }
};

export const confirmMpesaPayment = async (
    orderId: string,
    mpesaCode?: string,
    checkoutRequestId?: string,
    opts?: { phone?: string; guestToken?: string }
): Promise<MpesaPaymentStatusResponse> => {
    const rawCode = (mpesaCode || "").trim().toUpperCase();
    if (!rawCode || rawCode.length < 8) {
        throw new Error("A valid M-Pesa transaction reference (minimum 8 characters from your Safaricom SMS) is required to confirm payment.");
    }
    const code = rawCode;

    let result: any;
    try {
        result = await apiPost<any>(
            "/shop/checkout/confirm-mpesa",
            {
                order_id: orderId,
                mpesa_code: code,
                checkout_request_id: checkoutRequestId,
                phone: opts?.phone,
            },
            opts?.guestToken ? { headers: { "X-Guest-Order-Token": opts.guestToken } } : undefined
        );
    } catch (err: any) {
        throw new Error(
            err?.message || "Unable to verify M-Pesa payment with Safaricom. Please check your transaction code or try again shortly.",
            { cause: err }
        );
    }

    const isPaid = Boolean(
        result?.paid ||
        ["completed", "paid", "success", "settled"].includes(toString(result?.status).toLowerCase())
    );
    if (!isPaid || result?.status === "error") {
        throw new Error(result?.message || "M-Pesa transaction could not be verified.");
    }

    // Sync local UI cache only after backend confirmation succeeded
    try {
        const localOrders = JSON.parse(localStorage.getItem('beeyield_customer_orders') || '[]');
        const updated = localOrders.map((o: any) => {
            if (o.id === orderId || o.order_number === orderId) {
                return {
                    ...o,
                    payment_status: 'paid',
                    status: 'processing',
                    mpesa_code: code,
                    notes: `Paid via M-Pesa (${code})`
                };
            }
            return o;
        });
        localStorage.setItem('beeyield_customer_orders', JSON.stringify(updated));
    } catch (_) {}

    return {
        status: 'completed',
        paid: true,
        order_id: result?.order_id || orderId,
        order_number: result?.order_number || orderId,
        mpesa_code: result?.mpesa_code || code,
        message: result?.message || `M-Pesa payment confirmed (Ref: ${code})`,
    };
};

export const isOrderPaid = (order: Order): boolean => {
    if (!order) return false;
    const payStatus = (order.payment_status || "").toLowerCase().trim();
    const orderStatus = (order.status || "").toLowerCase().trim();
    const payMethod = (order.payment_method || "").toLowerCase().trim();
    const mpesaRef = (order.mpesa_code || "").trim();

    // Never consider pending, unpaid, failed, or cancelled orders as paid
    if (
        !payStatus ||
        payStatus === "pending" ||
        payStatus === "unpaid" ||
        payStatus === "failed" ||
        payStatus === "cancelled" ||
        orderStatus === "cancelled" ||
        orderStatus === "failed"
    ) {
        return false;
    }

    // For M-Pesa payments (or default empty method in Kenya):
    // Strictly require a valid Safaricom confirmation code (min 8 chars) AND confirmed paid status.
    // Never guess or mark paid without explicit confirmation from M-Pesa.
    if (payMethod === "mpesa" || !payMethod) {
        const hasValidMpesaCode = mpesaRef.length >= 8;
        const isConfirmedPaid = ["paid", "completed", "success", "settled"].includes(payStatus);
        return hasValidMpesaCode && isConfirmedPaid;
    }

    // For other methods (e.g. card/bank): must have verified paid status
    return ["paid", "completed", "success", "settled"].includes(payStatus);
};

export const getUserOrders = async (_email?: string): Promise<Order[]> => {
    const getLocalOrders = (): Order[] => {
        try {
            const stored = JSON.parse(localStorage.getItem('beeyield_customer_orders') || '[]');
            return toArray<any>(stored).map(normalizeOrder);
        } catch {
            return [];
        }
    };

    const map = new Map<string, Order>();

    // 1. Read locally cached orders (created in this browser session)
    getLocalOrders().forEach(o => map.set(o.id, o));

    // 2. Try REST API
    try {
        const data = await apiGet<any[]>("/shop/orders");
        if (data && Array.isArray(data)) {
            data.map(normalizeOrder).forEach(o => map.set(o.id, o));
        }
    } catch (_) {}

    // 3. Read from Supabase PostgreSQL database (auth metadata + orders table)
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        // A. Read user orders saved in Supabase auth user_metadata
        if (user?.user_metadata?.orders) {
            const metaOrders = toArray<any>(user.user_metadata.orders).map(normalizeOrder);
            metaOrders.forEach(o => map.set(o.id, o));
        }

        // B. Read from orders table ONLY IF we have an authenticated user ID or verified email.
        // DO NOT execute unbounded query on orders table for guest or unauthenticated users!
        if (user?.id || user?.email || _email) {
            try {
                let query = (client as any)
                    .from("orders")
                    .select("*, items:order_items(*, product:products(*))")
                    .order("created_at", { ascending: false });

                if (user?.id) {
                    query = query.eq("user_id", user.id);
                } else if (_email && _email.includes("@")) {
                    query = query.eq("shipping_address->>email", _email.toLowerCase().trim());
                } else if (user?.email) {
                    query = query.eq("shipping_address->>email", user.email.toLowerCase().trim());
                }

                const { data, error: sbError } = await query;
                if (!sbError && data) {
                    toArray<any>(data).map(normalizeOrder).forEach(o => map.set(o.id, o));
                }
            } catch (_) {}
        }
    } catch (_) {}

    return sortOrders(Array.from(map.values()));
};

export const getShopDashboard = async (): Promise<ShopDashboardSummary> => {
    try {
        const data = await apiGet<any>("/shop/dashboard");
        const recentOrders = sortOrders(toArray<any>(data?.recent_orders).map(normalizeOrder));
        const paidOrders = recentOrders.filter(isOrderPaid);
        return {
            stats: {
                total_orders: toNumber(data?.stats?.total_orders, paidOrders.length),
                active_orders: toNumber(data?.stats?.active_orders, paidOrders.filter((order) => ["processing", "shipped", "in_transit", "dispatched", "confirmed"].includes((order.status || "").toLowerCase())).length),
                completed_orders: toNumber(data?.stats?.completed_orders, paidOrders.filter((order) => ["completed", "delivered"].includes((order.status || "").toLowerCase())).length),
                total_spent_kes: toNumber(data?.stats?.total_spent_kes, paidOrders.reduce((sum, order) => sum + (order.total_kes || order.total_amount || 0), 0)),
                wishlist_items: toNumber(data?.stats?.wishlist_items),
                saved_addresses: toNumber(data?.stats?.saved_addresses),
                saved_payment_methods: toNumber(data?.stats?.saved_payment_methods),
            },
            recent_orders: recentOrders,
            addresses: toArray<any>(data?.addresses).map(normalizeAddress),
            payment_methods: toArray<any>(data?.payment_methods).map(normalizePaymentMethod),
            wishlist: toArray<any>(data?.wishlist).map(normalizeWishlistItem),
            recommendations: toArray<any>(data?.recommendations).map(normalizeProduct),
        };
    } catch (error) {
        console.error("Dashboard summary failed, rebuilding from individual endpoints:", error);
        const [recent_orders, addresses, payment_methods, wishlist, recommendations] = await Promise.all([
            getUserOrders(),
            getAddresses(),
            getPaymentMethods(),
            getWishlist(),
            getProducts(),
        ]);
        const paidOrders = recent_orders.filter(isOrderPaid);
        return {
            stats: {
                total_orders: paidOrders.length,
                active_orders: paidOrders.filter((order) => ["processing", "shipped", "in_transit", "dispatched", "confirmed"].includes((order.status || "").toLowerCase())).length,
                completed_orders: paidOrders.filter((order) => ["completed", "delivered"].includes((order.status || "").toLowerCase())).length,
                total_spent_kes: paidOrders.reduce((sum, order) => sum + (order.total_kes || order.total_amount || 0), 0),
                wishlist_items: wishlist.length,
                saved_addresses: addresses.length,
                saved_payment_methods: payment_methods.length,
            },
            recent_orders: recent_orders.slice(0, 20),
            addresses,
            payment_methods,
            wishlist,
            recommendations: recommendations.slice(0, 4),
        };
    }
};

export const getAddresses = async (): Promise<Address[]> => {
    const getLocal = (): Address[] => {
        try {
            const stored = JSON.parse(localStorage.getItem('beeyield_saved_addresses') || '[]');
            return toArray<any>(stored).map(normalizeAddress);
        } catch {
            return [];
        }
    };

    const map = new Map<string, Address>();
    getLocal().forEach(a => map.set(a.id, a));

    // 1. Try API
    try {
        const data = await apiGet<any[]>("/shop/addresses");
        if (data && Array.isArray(data)) {
            data.map(normalizeAddress).forEach(a => map.set(a.id, a));
        }
    } catch (_) {}

    // 2. Try Supabase Auth user_metadata & database table
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        if (user?.user_metadata?.addresses) {
            const metaAddresses = toArray<any>(user.user_metadata.addresses).map(normalizeAddress);
            metaAddresses.forEach(a => map.set(a.id, a));
        }

        try {
            const { data, error: sbError } = await (client as any)
                .from("addresses")
                .select("*")
                .order("is_default", { ascending: false });

            if (!sbError && data) {
                toArray<any>(data).map(normalizeAddress).forEach(a => map.set(a.id, a));
            }
        } catch (_) {}
    } catch (_) {}

    const list = Array.from(map.values())
        .filter(a => a.id !== "addr_default_empty" && a.name && a.name.trim() !== "")
        .sort((a, b) => (a.is_default === b.is_default ? 0 : a.is_default ? -1 : 1));
    return list;
};

export const addAddress = async (address: any): Promise<Address> => {
    const payload = buildAddressPayload(address);
    const newId = `addr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const normalizedNew: Address = normalizeAddress({ id: newId, ...payload });

    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try API
    try {
        const data = await apiPost<any>("/shop/addresses", payload);
        if (data) {
            const norm = normalizeAddress(data);
            normalizedNew.id = norm.id;
            apiOk = true;
        }
    } catch (err: any) {
        lastError = err?.message || "API address save failed";
    }

    // 2. Sync to Supabase PostgreSQL Database (table & user_metadata)
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        if (user) {
            const { error: tableErr } = await (client as any)
                .from("addresses")
                .insert({ ...payload, id: normalizedNew.id, user_id: user.id });
            if (!tableErr) sbOk = true;
            else lastError = tableErr.message;

            const currentAddresses = toArray<any>(user.user_metadata?.addresses || []);
            const adjusted = payload.is_default
                ? currentAddresses.map((a: any) => ({ ...a, is_default: false }))
                : currentAddresses;
            const updated = [normalizedNew, ...adjusted.filter((a: any) => a.id !== normalizedNew.id)];
            const { error: metaErr } = await client.auth.updateUser({
                data: { addresses: updated },
            });
            if (!metaErr) sbOk = true;
            else if (!lastError) lastError = metaErr.message;
        }
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to save address. Please sign in and try again.");
    }

    // 3. Cache locally
    try {
        const local = JSON.parse(localStorage.getItem('beeyield_saved_addresses') || '[]');
        const existing = toArray<any>(local);
        const adjusted = payload.is_default
            ? existing.map((a: any) => ({ ...a, is_default: false }))
            : existing;
        const nextList = [normalizedNew, ...adjusted.filter((a: any) => a.id !== normalizedNew.id)];
        localStorage.setItem('beeyield_saved_addresses', JSON.stringify(nextList));
    } catch (_) {}

    return normalizedNew;
};

export const updateAddress = async (addressId: string, address: any): Promise<Address> => {
    const payload = buildAddressPayload(address);
    const updatedRecord: Address = normalizeAddress({ id: addressId, ...payload });

    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try API
    try {
        await apiPut<any>(`/shop/addresses/${addressId}`, payload);
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || "API address update failed";
    }

    // 2. Sync to Supabase PostgreSQL Database
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        if (user) {
            const { error: tableErr } = await (client as any).from("addresses").update(payload).eq("id", addressId);
            if (!tableErr) sbOk = true;
            else lastError = tableErr.message;

            const currentAddresses = toArray<any>(user.user_metadata?.addresses || []);
            const adjusted = payload.is_default
                ? currentAddresses.map((a: any) => ({ ...a, is_default: false }))
                : currentAddresses;
            const updated = adjusted.map((a: any) => (a.id === addressId ? updatedRecord : a));
            const { error: metaErr } = await client.auth.updateUser({
                data: { addresses: updated },
            });
            if (!metaErr) sbOk = true;
            else if (!lastError) lastError = metaErr.message;
        }
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to update address. Please sign in and try again.");
    }

    // 3. Cache locally
    try {
        const local = JSON.parse(localStorage.getItem('beeyield_saved_addresses') || '[]');
        const existing = toArray<any>(local);
        const adjusted = payload.is_default
            ? existing.map((a: any) => ({ ...a, is_default: false }))
            : existing;
        const nextList = adjusted.map((a: any) => (a.id === addressId ? updatedRecord : a));
        localStorage.setItem('beeyield_saved_addresses', JSON.stringify(nextList));
    } catch (_) {}

    return updatedRecord;
};

export const deleteAddress = async (addressId: string) => {
    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try API delete
    try {
        await apiDelete<{ status: string }>(`/shop/addresses/${addressId}`);
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || "API address delete failed";
    }

    // 2. Remove from Supabase database
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        if (user) {
            const { error: tableErr } = await (client as any).from("addresses").delete().eq("id", addressId);
            if (!tableErr) sbOk = true;
            else lastError = tableErr.message;

            if (user.user_metadata?.addresses) {
                const current = toArray<any>(user.user_metadata.addresses);
                const remaining = current.filter((a: any) => a.id !== addressId);
                const { error: metaErr } = await client.auth.updateUser({
                    data: { addresses: remaining },
                });
                if (!metaErr) sbOk = true;
                else if (!lastError) lastError = metaErr.message;
            }
        }
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to delete address. Please sign in and try again.");
    }

    // 3. Remove from local storage
    try {
        const local = JSON.parse(localStorage.getItem('beeyield_saved_addresses') || '[]');
        const nextList = toArray<any>(local).filter((a: any) => a.id !== addressId);
        localStorage.setItem('beeyield_saved_addresses', JSON.stringify(nextList));
    } catch (_) {}

    return { status: "success" };
};

export const getPaymentMethods = async (): Promise<PaymentMethod[]> => {
    const map = new Map<string, PaymentMethod>();

    // 1. Try REST API endpoint (Vercel / FastAPI)
    try {
        const data = await apiGet<any[]>("/shop/payment-methods");
        if (data && Array.isArray(data)) {
            data.map(normalizePaymentMethod).forEach((c) => map.set(c.id, c));
        }
    } catch (_) {}

    // 2. Query authenticated Supabase database (payment_methods table + user_metadata)
    const authCtx = await resolveAuthenticatedPaymentClient();
    if (authCtx) {
        const { client, user } = authCtx;
        try {
            const { data, error: sbError } = await (client as any)
                .from("payment_methods")
                .select("*")
                .eq("user_id", user.id)
                .eq("status", "active")
                .order("is_default", { ascending: false })
                .order("created_at", { ascending: false });

            if (!sbError && Array.isArray(data)) {
                data.map(normalizePaymentMethod).forEach((c) => map.set(c.id, c));
            }
        } catch (_) {}

        if (user?.user_metadata?.payment_methods) {
            const metaCards = toArray<any>(user.user_metadata.payment_methods).map(normalizePaymentMethod);
            metaCards.forEach((c) => {
                if (!map.has(c.id)) {
                    map.set(c.id, c);
                }
            });
        }
    }

    const result = Array.from(map.values()).sort((a, b) => {
        if (a.is_default && !b.is_default) return -1;
        if (!a.is_default && b.is_default) return 1;
        return (new Date(b.created_at || 0).getTime()) - (new Date(a.created_at || 0).getTime());
    });

    try {
        localStorage.setItem("shop_vaulted_cards", JSON.stringify(result));
    } catch (_) {}

    return result;
};

export const addPaymentMethod = async (paymentMethod: any): Promise<PaymentMethod> => {
    const payload = buildPaymentMethodPayload(paymentMethod);

    if (payload.type === "mpesa" && !payload.phone) {
        throw new Error("Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 254712345678).");
    }
    if (payload.type === "card" && !payload.stripe_payment_method_id) {
        throw new Error("A verified Stripe card token is required to save a card.");
    }

    let createdRecord: PaymentMethod | null = null;
    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Attempt REST API creation (resolves real Stripe brand/last4/expiry server-side when card)
    try {
        const data = await apiPost<any>("/shop/payment-methods", payload);
        if (data) {
            createdRecord = normalizePaymentMethod(data);
            apiOk = true;
        }
    } catch (err: any) {
        lastError = err?.message || "API payment method save failed";
    }

    // 2. Sync to authenticated Supabase database if API did not already persist it
    const authCtx = await resolveAuthenticatedPaymentClient();
    if (authCtx && !apiOk) {
        const { client, user } = authCtx;

        if (payload.type === "card" && (!payload.last4 || payload.last4.length !== 4)) {
            throw new Error(lastError || "Unable to verify card details with Stripe. Please try again.");
        }

        try {
            if (payload.is_default) {
                await (client as any)
                    .from("payment_methods")
                    .update({ is_default: false })
                    .eq("user_id", user.id);
            }

            const dbRow: Record<string, any> = {
                type: payload.type,
                provider: payload.provider || (payload.type === "mpesa" ? "M-Pesa" : "Card"),
                last4: payload.last4,
                expiry_month: payload.expiry_month ?? null,
                expiry_year: payload.expiry_year ?? null,
                card_holder_name: payload.card_holder_name || "",
                is_default: Boolean(payload.is_default),
                stripe_payment_method_id: payload.stripe_payment_method_id ?? null,
                status: "active",
                user_id: user.id,
            };

            const { data, error: sbError } = await (client as any)
                .from("payment_methods")
                .insert(dbRow)
                .select()
                .single();

            if (!sbError && data) {
                createdRecord = normalizePaymentMethod(data);
                sbOk = true;
            } else if (sbError) {
                lastError = sbError.message;
            }
        } catch (e: any) {
            lastError = e?.message || lastError;
        }

        if (!sbOk) {
            const fallbackRecord = createdRecord || normalizePaymentMethod({
                ...payload,
                id: payload.id || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `pm_${Date.now()}`),
            });
            try {
                const current = toArray<any>(user.user_metadata?.payment_methods || []);
                const adjusted = payload.is_default
                    ? current.map((m: any) => ({ ...m, is_default: false }))
                    : current;
                const updated = [fallbackRecord, ...adjusted.filter((m: any) => m.id !== fallbackRecord.id)];

                const { error: metaErr } = await client.auth.updateUser({
                    data: { payment_methods: updated },
                });
                if (!metaErr) {
                    createdRecord = fallbackRecord;
                    sbOk = true;
                } else if (!lastError) {
                    lastError = metaErr.message;
                }
            } catch (authErr: any) {
                lastError = authErr?.message || lastError;
            }
        }
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to save payment method. Please sign in and try again.");
    }

    const normalizedNew = createdRecord || normalizePaymentMethod(payload);

    // 3. Refresh local cache & notify widgets
    try {
        const stored = JSON.parse(localStorage.getItem("shop_vaulted_cards") || "[]");
        const existing = toArray<any>(stored);
        const adjusted = normalizedNew.is_default
            ? existing.map((c: any) => ({ ...c, is_default: false }))
            : existing;
        const nextList = [normalizedNew, ...adjusted.filter((c: any) => c.id !== normalizedNew.id)];
        localStorage.setItem("shop_vaulted_cards", JSON.stringify(nextList));
    } catch (_) {}

    emitPaymentMethodsChanged();
    return normalizedNew;
};

export const deletePaymentMethod = async (paymentId: string) => {
    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try REST API delete
    try {
        await apiDelete<{ status: string }>(`/shop/payment-methods/${paymentId}`);
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || "API payment method deletion failed";
    }

    // 2. Remove from Supabase database & user metadata
    const authCtx = await resolveAuthenticatedPaymentClient();
    if (authCtx) {
        const { client, user } = authCtx;
        try {
            const { error: tableErr } = await (client as any)
                .from("payment_methods")
                .delete()
                .eq("id", paymentId)
                .eq("user_id", user.id);
            if (!tableErr) sbOk = true;
            else lastError = tableErr.message;

            if (user.user_metadata?.payment_methods) {
                const current = toArray<any>(user.user_metadata.payment_methods);
                const remaining = current.filter((m: any) => m.id !== paymentId);
                if (remaining.length !== current.length) {
                    const { error: metaErr } = await client.auth.updateUser({
                        data: { payment_methods: remaining },
                    });
                    if (!metaErr) sbOk = true;
                    else if (!lastError) lastError = metaErr.message;
                }
            }
        } catch (e: any) {
            lastError = e?.message || lastError;
        }
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to remove payment method. Please sign in and try again.");
    }

    // 3. Remove from LocalStorage & notify widgets
    try {
        const stored = JSON.parse(localStorage.getItem("shop_vaulted_cards") || "[]");
        const updated = toArray<any>(stored).filter((c: any) => c.id !== paymentId);
        localStorage.setItem("shop_vaulted_cards", JSON.stringify(updated));
    } catch (_) {}

    emitPaymentMethodsChanged();
    return { status: "success" };
};

export const updatePaymentMethod = async (paymentId: string, paymentMethod: any): Promise<PaymentMethod> => {
    const payload = buildPaymentMethodPayload({ ...paymentMethod, id: paymentId });
    const dbPatch: Record<string, any> = {
        is_default: Boolean(payload.is_default),
    };
    if (payload.card_holder_name) dbPatch.card_holder_name = payload.card_holder_name;
    if (payload.status) dbPatch.status = payload.status;

    let updatedRecord: PaymentMethod | null = null;
    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try REST API
    try {
        const res = await apiPut<any>(`/shop/payment-methods/${paymentId}`, dbPatch);
        if (res) {
            updatedRecord = normalizePaymentMethod(res);
            apiOk = true;
        }
    } catch (err: any) {
        lastError = err?.message || "API payment method update failed";
    }

    // 2. Sync to Supabase database table & user_metadata using ONLY real table columns
    const authCtx = await resolveAuthenticatedPaymentClient();
    if (authCtx && !apiOk) {
        const { client, user } = authCtx;
        try {
            if (dbPatch.is_default) {
                await (client as any)
                    .from("payment_methods")
                    .update({ is_default: false })
                    .eq("user_id", user.id);
            }

            const { data, error: tableErr } = await (client as any)
                .from("payment_methods")
                .update(dbPatch)
                .eq("id", paymentId)
                .eq("user_id", user.id)
                .select()
                .maybeSingle();

            if (!tableErr && data) {
                updatedRecord = normalizePaymentMethod(data);
                sbOk = true;
            } else if (tableErr) {
                lastError = tableErr.message;
            }

            if (user.user_metadata?.payment_methods) {
                const current = toArray<any>(user.user_metadata.payment_methods);
                const adjusted = dbPatch.is_default
                    ? current.map((m: any) => ({ ...m, is_default: false }))
                    : current;
                const updated = adjusted.map((m: any) => (m.id === paymentId ? { ...m, ...dbPatch } : m));
                const { error: metaErr } = await client.auth.updateUser({
                    data: { payment_methods: updated },
                });
                if (!metaErr) sbOk = true;
                else if (!lastError) lastError = metaErr.message;
            }
        } catch (e: any) {
            lastError = e?.message || lastError;
        }
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to update payment method. Please sign in and try again.");
    }

    const finalRecord = updatedRecord || normalizePaymentMethod(payload);

    // 3. Cache locally & notify widgets
    try {
        const stored = JSON.parse(localStorage.getItem("shop_vaulted_cards") || "[]");
        const existing = toArray<any>(stored);
        const adjusted = finalRecord.is_default
            ? existing.map((c: any) => ({ ...c, is_default: false }))
            : existing;
        const nextList = adjusted.map((c: any) => (c.id === paymentId ? { ...c, ...finalRecord } : c));
        localStorage.setItem("shop_vaulted_cards", JSON.stringify(nextList));
    } catch (_) {}

    emitPaymentMethodsChanged();
    return finalRecord;
};

export const getOrderTracking = async (orderId: string): Promise<TrackingInfo> => {
    try {
        const data = await apiGet<any>(`/shop/orders/${encodeURIComponent(orderId)}/tracking`);
        return normalizeTrackingInfo(data);
    } catch (error) {
        console.warn("Error fetching tracking via API, checking Supabase order_tracking:", error);
    }

    const client = getShopClient();
    try {
        const { data, error: sbError } = await client
            .from("order_tracking")
            .select("*")
            .eq("order_id", orderId)
            .maybeSingle();

        const rawEvents = data?.events || data?.history;
        if (!sbError && data && Array.isArray(rawEvents) && rawEvents.length > 0) {
            return normalizeTrackingInfo({ ...data, events: rawEvents });
        }
    } catch (_) {}

    // Honest status lookup from orders table if tracking milestones haven't been logged yet
    try {
        const { data: orderRow } = await client
            .from("orders")
            .select("id, order_number, status, created_at, shipping_address")
            .or(`id.eq.${orderId},order_number.eq.${orderId}`)
            .maybeSingle();

        if (orderRow) {
            const status = toString(orderRow.status, "pending");
            const city = orderRow.shipping_address?.city ? toString(orderRow.shipping_address.city) : undefined;
            return normalizeTrackingInfo({
                order_id: orderRow.order_number || orderRow.id,
                current_status: status,
                estimated_delivery: status === "completed" || status === "delivered" ? "Delivered" : "Pending dispatch update",
                events: [
                    {
                        status,
                        description: `Order #${orderRow.order_number || orderRow.id} is currently ${status}.`,
                        created_at: orderRow.created_at || new Date().toISOString(),
                        location: city,
                    },
                ],
            });
        }
    } catch (_) {}

    throw new Error("Tracking information is not yet available for this order.");
};

export const getOrder = async (orderId: string, guestToken?: string): Promise<Order> => {
    const resolvedGuestToken =
        guestToken ||
        (typeof window !== "undefined"
            ? window.sessionStorage?.getItem(`beeyield_guest_order_token_${orderId}`) || undefined
            : undefined);
    try {
        const data = await apiGet<any>(
            `/shop/orders/${encodeURIComponent(orderId)}`,
            resolvedGuestToken ? { token: resolvedGuestToken } : undefined,
            resolvedGuestToken ? { headers: { "X-Guest-Order-Token": resolvedGuestToken } } : undefined
        );
        return normalizeOrder(data);
    } catch (error) {
        console.error("Error fetching order via API, falling back to Supabase:", error);
        try {
            const { data, error: sbError } = await supabaseShop
                .from("orders")
                .select("*, items:order_items(*, product:products(*)), tracking:order_tracking(*)")
                .or(`id.eq.${orderId},order_number.eq.${orderId}`)
                .single();

            if (!sbError && data) return normalizeOrder(data);
        } catch { /* ignore fallback errors */ }

        // Fallback to locally stored customer orders
        try {
            const localOrders = JSON.parse(localStorage.getItem('beeyield_customer_orders') || '[]');
            const found = localOrders.find((o: any) => o.id === orderId || o.order_number === orderId);
            if (found) return normalizeOrder(found);
        } catch { /* ignore fallback errors */ }

        throw new Error(`Order ${orderId} could not be retrieved.`, { cause: error });
    }
};

export const cancelOrder = async (orderId: string): Promise<Order> => {
    let cancelledOrder: Order | null = null;
    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // 1. Try API cancel
    try {
        const data = await apiPost<any>(`/shop/orders/${orderId}/cancel`, {});
        if (data) {
            cancelledOrder = normalizeOrder(data);
            apiOk = true;
        }
    } catch (err: any) {
        lastError = err?.message || "API cancel failed";
    }

    // 2. Update Supabase orders table & user_metadata
    const client = getShopClient();
    try {
        const { error: sbErr } = await (client as any)
            .from("orders")
            .update({ status: "cancelled" })
            .or(`id.eq.${orderId},order_number.eq.${orderId}`);
        if (!sbErr) sbOk = true;
        else lastError = sbErr.message;

        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;
        if (user && user.user_metadata?.orders) {
            const current = toArray<any>(user.user_metadata.orders);
            const updated = current.map((o: any) =>
                o.id === orderId || o.order_number === orderId ? { ...o, status: "cancelled" } : o
            );
            const { error: metaErr } = await client.auth.updateUser({
                data: { orders: updated },
            });
            if (!metaErr) sbOk = true;
        }
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to cancel order right now. Please try again.");
    }

    // 3. Update localStorage cache
    try {
        const local = JSON.parse(localStorage.getItem('beeyield_customer_orders') || '[]');
        const updated = toArray<any>(local).map((o: any) =>
            o.id === orderId || o.order_number === orderId ? { ...o, status: "cancelled" } : o
        );
        localStorage.setItem('beeyield_customer_orders', JSON.stringify(updated));
        const found = updated.find((o: any) => o.id === orderId || o.order_number === orderId);
        if (found && !cancelledOrder) cancelledOrder = normalizeOrder(found);
    } catch (_) {}

    return cancelledOrder || normalizeOrder({ id: orderId, status: "cancelled", total_kes: 0, items: [] });
};

export const deleteOrder = async (orderId: string): Promise<{ status: string; id: string }> => {
    let apiOk = false;
    let sbOk = false;
    let localRemoved = false;
    let lastError: string | null = null;

    // 1. Try REST API delete (strictly verified on server)
    try {
        await apiDelete<{ status: string }>(`/shop/orders/${encodeURIComponent(orderId)}`);
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || "API order delete failed";
    }

    // 2. Delete from authenticated Supabase orders table & user_metadata
    const authCtx = await resolveAuthenticatedPaymentClient();
    if (authCtx) {
        const { client, user } = authCtx;
        try {
            const { error: sbErr } = await (client as any)
                .from("orders")
                .delete()
                .or(`id.eq.${orderId},order_number.eq.${orderId}`)
                .eq("user_id", user.id);
            if (!sbErr) sbOk = true;
            else lastError = sbErr.message;
        } catch (e: any) {
            lastError = e?.message || lastError;
        }

        try {
            if (Array.isArray(user.user_metadata?.orders)) {
                const current = toArray<any>(user.user_metadata.orders);
                const remaining = current.filter(
                    (o: any) => o.id !== orderId && o.order_number !== orderId
                );
                if (remaining.length !== current.length) {
                    const { error: metaErr } = await client.auth.updateUser({
                        data: { orders: remaining },
                    });
                    if (!metaErr) sbOk = true;
                }
            }
        } catch (e: any) {
            lastError = e?.message || lastError;
        }
    }

    // 3. Remove from localStorage cache so it never reappears on refresh
    try {
        const local = JSON.parse(localStorage.getItem("beeyield_customer_orders") || "[]");
        const arr = toArray<any>(local);
        const remaining = arr.filter(
            (o: any) => o.id !== orderId && o.order_number !== orderId
        );
        if (remaining.length !== arr.length) {
            localRemoved = true;
        }
        localStorage.setItem("beeyield_customer_orders", JSON.stringify(remaining));
    } catch (_) {}

    if (!apiOk && !sbOk && !localRemoved) {
        throw new Error(lastError || "Unable to delete order right now. Please sign in and try again.");
    }

    return { status: "deleted", id: orderId };
};

export const getWishlist = async (): Promise<WishlistItem[]> => {
    const client = getShopClient();
    let user: any = null;
    try {
        const { data: authData } = await client.auth.getUser();
        user = authData?.user;
    } catch (_) {}

    // For guests, read local cache only
    if (!user) {
        try {
            const stored = JSON.parse(localStorage.getItem('beeyield_wishlist') || '[]');
            return toArray<any>(stored).map(normalizeWishlistItem);
        } catch {
            return [];
        }
    }

    const map = new Map<string, WishlistItem>();

    // 1. Try API
    try {
        const data = await apiGet<any[]>("/shop/wishlist");
        if (data && Array.isArray(data)) {
            data.map(normalizeWishlistItem).forEach(w => map.set(w.id, w));
        }
    } catch (_) {}

    // 2. Try Supabase table & user_metadata
    try {
        const { data, error: sbError } = await (client as any)
            .from("wishlists")
            .select("*, product:products(*, variants:product_variants(*))")
            .eq("user_id", user.id);

        if (!sbError && data) {
            toArray<any>(data).map(normalizeWishlistItem).forEach(w => map.set(w.id, w));
        }
    } catch (_) {}

    if (map.size === 0 && user.user_metadata?.wishlist) {
        toArray<any>(user.user_metadata.wishlist)
            .map(normalizeWishlistItem)
            .forEach(w => map.set(w.id, w));
    }

    return Array.from(map.values());
};

export const addWishlistItem = async (item: WishlistItem): Promise<void> => {
    const client = getShopClient();
    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;

    if (!user) return;

    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    // Ensure backend does not toggle off if already present: check remote first or upsert in Supabase
    try {
        const { error: tableErr } = await (client as any)
            .from("wishlists")
            .upsert({ user_id: user.id, product_id: item.id }, { onConflict: "user_id,product_id" });
        if (!tableErr) sbOk = true;
        else lastError = tableErr.message;
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    try {
        const existing = toArray<any>(user.user_metadata?.wishlist || []).map(normalizeWishlistItem);
        const deduped = [item, ...existing.filter((w) => w.id !== item.id)];
        const { error: metaErr } = await client.auth.updateUser({
            data: { wishlist: deduped },
        });
        if (!metaErr) sbOk = true;
        else if (!lastError) lastError = metaErr.message;
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    if (!sbOk) {
        try {
            await apiPost<any>(`/shop/wishlist/${encodeURIComponent(item.id)}`, {});
            apiOk = true;
        } catch (err: any) {
            lastError = err?.message || lastError;
        }
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to add item to wishlist.");
    }
};

export const removeWishlistItem = async (productId: string): Promise<void> => {
    const client = getShopClient();
    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;

    if (!user) return;

    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    try {
        const { error: tableErr } = await (client as any)
            .from("wishlists")
            .delete()
            .eq("user_id", user.id)
            .eq("product_id", productId);
        if (!tableErr) sbOk = true;
        else lastError = tableErr.message;
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    try {
        const existing = toArray<any>(user.user_metadata?.wishlist || []).map(normalizeWishlistItem);
        const remaining = existing.filter((w) => w.id !== productId);
        const { error: metaErr } = await client.auth.updateUser({
            data: { wishlist: remaining },
        });
        if (!metaErr) sbOk = true;
        else if (!lastError) lastError = metaErr.message;
    } catch (e: any) {
        lastError = e?.message || lastError;
    }

    try {
        await apiDelete<any>(`/shop/wishlist/${encodeURIComponent(productId)}`);
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || lastError;
    }

    if (!apiOk && !sbOk) {
        throw new Error(lastError || "Unable to remove item from wishlist.");
    }
};

export const toggleWishlist = async (productId: string): Promise<{ status: string; action: "added" | "removed" }> => {
    const client = getShopClient();
    let user: any = null;
    try {
        const { data: authData } = await client.auth.getUser();
        user = authData?.user;
    } catch (_) {}

    const currentWishlist: WishlistItem[] = await getWishlist();
    const exists = currentWishlist.some(w => w.id === productId);
    let nextWishlist: WishlistItem[] = [];
    let action: "added" | "removed" = "added";

    if (exists) {
        nextWishlist = currentWishlist.filter(w => w.id !== productId);
        action = "removed";
    } else {
        const prod = await getProduct(productId).catch(() => null);
        const newItem: WishlistItem = {
            id: productId,
            name: prod?.name || "BeeYield Product",
            description: prod?.description || "",
            price: prod?.variants[0]?.price_kes || 0,
            image: prod?.images[0],
            category: prod?.category || "honey",
            badge: prod?.badge || null,
            inStock: prod ? prod.variants.some((v) => v.is_available && v.stock_quantity > 0) : true,
            added_at: new Date().toISOString(),
        };
        nextWishlist = [newItem, ...currentWishlist];
        action = "added";
    }

    let apiOk = false;
    let sbOk = false;
    let lastError: string | null = null;

    if (user) {
        try {
            const { error: metaErr } = await client.auth.updateUser({
                data: { wishlist: nextWishlist },
            });
            if (!metaErr) sbOk = true;
            else lastError = metaErr.message;
        } catch (e: any) {
            lastError = e?.message || lastError;
        }

        try {
            if (action === "removed") {
                const { error: delErr } = await (client as any)
                    .from("wishlists")
                    .delete()
                    .eq("user_id", user.id)
                    .eq("product_id", productId);
                if (!delErr) sbOk = true;
            } else {
                const { error: insErr } = await (client as any)
                    .from("wishlists")
                    .upsert({ user_id: user.id, product_id: productId }, { onConflict: "user_id,product_id" });
                if (!insErr) sbOk = true;
            }
        } catch (_) {}
    }

    try {
        await apiPost<any>(`/shop/wishlist/${productId}`, {});
        apiOk = true;
    } catch (err: any) {
        lastError = err?.message || lastError;
    }

    if (user && !apiOk && !sbOk) {
        throw new Error(lastError || "Failed to update wishlist.");
    }

    try {
        localStorage.setItem('beeyield_wishlist', JSON.stringify(nextWishlist));
    } catch (_) {}

    return { status: "success", action };
};

export interface CustomerProfileData {
    full_name: string;
    phone: string;
    country?: string;
    delivery_town?: string;
    county?: string;
    apiary_affiliation?: string;
    bio?: string;
}

export const getCustomerProfile = async (): Promise<CustomerProfileData> => {
    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;

        let profileTableData: any = null;
        if (user?.id) {
            try {
                const { data } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
                profileTableData = data;
            } catch (_) {}
        }

        const meta = user?.user_metadata || {};
        return {
            full_name: profileTableData?.full_name || meta.full_name || user?.email?.split("@")[0] || "",
            phone: profileTableData?.phone || meta.phone || "",
            country: profileTableData?.country || meta.country || "Kenya",
            delivery_town: meta.delivery_town || "",
            county: meta.county || "",
            apiary_affiliation: meta.apiary_affiliation || "",
            bio: meta.bio || "",
        };
    } catch {
        return {
            full_name: "",
            phone: "",
            country: "Kenya",
            delivery_town: "",
            county: "",
            apiary_affiliation: "",
            bio: "",
        };
    }
};

export const updateCustomerProfile = async (profileData: Partial<CustomerProfileData>): Promise<CustomerProfileData> => {
    const client = getShopClient();
    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;
    if (!user) throw new Error("User not authenticated");

    // 1. Update Supabase profiles table
    try {
        await client.from("profiles").upsert({
            id: user.id,
            full_name: profileData.full_name,
            phone: profileData.phone,
            country: profileData.country || "Kenya",
            updated_at: new Date().toISOString(),
        });
    } catch (e) {
        console.warn("Could not upsert into profiles table:", e);
    }

    // 2. Update Supabase auth user_metadata (guaranteed Postgres persistence)
    const existingMeta = user.user_metadata || {};
    const updatedMeta = {
        ...existingMeta,
        ...profileData,
    };
    const { error: metaErr } = await client.auth.updateUser({
        data: updatedMeta,
    });
    if (metaErr) {
        throw new Error(metaErr.message || "Failed to update customer profile.");
    }

    // 3. Cache locally
    try {
        localStorage.setItem("beeyield_customer_profile", JSON.stringify(updatedMeta));
    } catch (_) {}

    return {
        full_name: updatedMeta.full_name || "",
        phone: updatedMeta.phone || "",
        country: updatedMeta.country || "Kenya",
        delivery_town: updatedMeta.delivery_town || "",
        county: updatedMeta.county || "",
        apiary_affiliation: updatedMeta.apiary_affiliation || "",
        bio: updatedMeta.bio,
    };
};

export interface SupportTicket {
    id: string;
    ticket_number: string;
    subject: string;
    category: "order_status" | "honey_quality" | "billing" | "iot_hardware" | "general";
    order_id?: string;
    message: string;
    status: "open" | "in_review" | "resolved";
    created_at: string;
    replies?: { from: string; message: string; created_at: string }[];
}

export const getSupportTickets = async (): Promise<SupportTicket[]> => {
    const getLocal = (): SupportTicket[] => {
        try {
            return JSON.parse(localStorage.getItem("beeyield_support_tickets") || "[]");
        } catch {
            return [];
        }
    };

    const map = new Map<string, SupportTicket>();
    getLocal().forEach(t => map.set(t.id, t));

    const client = getShopClient();
    try {
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;
        if (user?.user_metadata?.support_tickets) {
            const metaTickets = toArray<SupportTicket>(user.user_metadata.support_tickets);
            metaTickets.forEach(t => map.set(t.id, t));
        }
    } catch (_) {}

    return Array.from(map.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
};

export const submitSupportTicket = async (ticketData: {
    subject: string;
    category: SupportTicket["category"];
    order_id?: string;
    message: string;
}): Promise<SupportTicket> => {
    const client = getShopClient();
    const id = `tkt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ticketNumber = `BY-SUP-${id.slice(-6).toUpperCase()}`;

    const newTicket: SupportTicket = {
        id,
        ticket_number: ticketNumber,
        subject: ticketData.subject,
        category: ticketData.category,
        order_id: ticketData.order_id,
        message: ticketData.message,
        status: "open",
        created_at: new Date().toISOString(),
        replies: [],
    };

    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;

    let sbOk = false;
    let lastError: string | null = null;

    if (user) {
        try {
            const { error: tableErr } = await (client as any)
                .from("support_tickets")
                .insert({
                    device_id: `shop:${user.id}`,
                    subject: ticketData.subject,
                    category: ticketData.category,
                    body: ticketData.message,
                    contact_email: user.email || null,
                    status: "new",
                });
            if (!tableErr) sbOk = true;
            else lastError = tableErr.message;
        } catch (e: any) {
            lastError = e?.message || lastError;
        }

        try {
            const existing = toArray<SupportTicket>(user.user_metadata?.support_tickets || []);
            const updated = [newTicket, ...existing];
            const { error: metaErr } = await client.auth.updateUser({
                data: { support_tickets: updated },
            });
            if (!metaErr) sbOk = true;
            else if (!lastError) lastError = metaErr.message;
        } catch (e: any) {
            lastError = e?.message || lastError;
        }
    } else {
        throw new Error("Please sign in to submit a support ticket.");
    }

    if (!sbOk) {
        throw new Error(lastError || "Unable to submit support ticket right now.");
    }

    // 2. Cache locally after persistence succeeded
    try {
        const existing = JSON.parse(localStorage.getItem("beeyield_support_tickets") || "[]");
        localStorage.setItem("beeyield_support_tickets", JSON.stringify([newTicket, ...existing]));
    } catch (_) {}

    return newTicket;
};

export const syncCart = async (_items: any[]) => ({ status: "success" });

export interface StripePaymentIntent {
    client_secret: string;
    payment_intent_id: string;
}

export interface StripeSetupIntent {
    client_secret: string;
    setup_intent_id: string;
}

export const createStripePaymentIntent = async (amount: number, currency = "kes"): Promise<StripePaymentIntent> => {
    const client = getPaymentsClient();
    const { data, error } = await client.functions.invoke("process-payment", {
        body: { amount, currency, action: "create_intent" },
    });
    if (error) throw error;
    return data;
};

export interface StripePublicConfig {
    configured: boolean;
    server_ready?: boolean;
    publishable_key: string | null;
}

let cachedStripeConfigPromise: Promise<StripePublicConfig> | null = null;

export const getStripePublicConfig = async (): Promise<StripePublicConfig> => {
    const envKey = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "").trim();
    if (envKey.startsWith("pk_")) {
        return { configured: true, publishable_key: envKey };
    }
    if (!cachedStripeConfigPromise) {
        cachedStripeConfigPromise = (async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/payments/stripe/config`, {
                    method: "GET",
                    headers: { Accept: "application/json" },
                });
                if (res.ok) {
                    const data = await res.json();
                    const key = typeof data?.publishable_key === "string" ? data.publishable_key.trim() : "";
                    if (key.startsWith("pk_")) {
                        return {
                            configured: true,
                            server_ready: Boolean(data?.server_ready),
                            publishable_key: key,
                        };
                    }
                }
            } catch {
                // Endpoint unavailable
            }
            return { configured: false, publishable_key: null };
        })();
    }
    return cachedStripeConfigPromise;
};

export const createStripeSetupIntent = async (): Promise<StripeSetupIntent> => {
    // 1. Prefer Vercel / FastAPI REST endpoint
    try {
        const data = await apiPost<StripeSetupIntent>("/payments/stripe/setup-intent", {});
        if (data?.client_secret) {
            return data;
        }
    } catch {
        // Fallback to Supabase Edge Function below
    }

    // 2. Fallback to Supabase Edge Function
    const authCtx = await resolveAuthenticatedPaymentClient();
    const client = authCtx?.client || getPaymentsClient();
    const { data, error } = await client.functions.invoke("process-payment", {
        body: { action: "create_setup_intent" },
    });
    if (error) throw error;
    return data;
};

export const waitForVaultedPaymentMethod = async (
    paymentMethodId: string,
    timeoutMs = 10000,
): Promise<any | null> => {
    const client = getPaymentsClient();
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
        const { data, error } = await client
            .from("payment_methods")
            .select("*")
            .eq("stripe_payment_method_id", paymentMethodId)
            .eq("status", "active")
            .maybeSingle();

        if (error) throw error;
        if (data) return data;

        await new Promise((resolve) => setTimeout(resolve, 500));
    }

    return null;
};

export const confirmStripePayment = async (paymentIntentId: string, orderId: string): Promise<unknown> => {
    const client = getPaymentsClient();
    const { data, error } = await client.functions.invoke("process-payment", {
        body: { action: "confirm", payment_intent_id: paymentIntentId, order_id: orderId },
    });
    if (error) throw error;
    return data;
};

export const downloadInvoice = async (orderId: string, orderNumber: string) => {
    const authHeaders = await getAuthHeaders();
    const response = await fetch(`${API_BASE_URL}/shop/orders/${orderId}/invoice`, {
        method: "GET",
        headers: {
            ...authHeaders,
        },
    });

    if (!response.ok) {
        const message = await response.text();
        throw new Error(message || `Failed to download invoice (${response.status})`);
    }

    const blob = await response.blob();
    const fileName = `Invoice-${orderNumber || orderId}.pdf`;
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.setAttribute("download", fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(downloadUrl);
};
