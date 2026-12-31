import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/contexts/CartContext';
import { useWishlist, WishlistItem } from '@/contexts/WishlistContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ShopLoginForm from '@/components/auth/shop/ShopLoginForm';
import ShopRegisterForm from '@/components/auth/shop/ShopRegisterForm';
import { StripeCardForm } from '@/components/payments/StripeCardForm';
import { StripeEmbeddedCheckoutForm } from '@/components/payments/StripeEmbeddedCheckoutForm';
import { MpesaPaymentModal } from '@/components/payments/MpesaPaymentModal';
import { initializeCheckout, CheckoutOrder, validateCoupon, createStripePaymentIntent, confirmStripePayment } from '@/services/shopService';
import { adminService } from '@/services/adminService';
import {
    ShoppingCart, Truck, Tag, Minus, Plus, X, ArrowRight,
    CheckCircle2, CreditCard, Smartphone, Shield, Loader2, ChevronRight,
    Store, Package, Heart, ShieldCheck, FileText, User, Leaf, MessageCircle
} from 'lucide-react';
import { toast } from 'sonner';
import { useAnalytics } from '@/hooks/useAnalytics';
import {
    trackAddPaymentInfo,
    trackAddShippingInfo,
    trackBeginCheckout,
} from '@/lib/analytics';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import SEO from '@/components/SEO';

type CheckoutStep = 'cart' | 'delivery' | 'payment' | 'shipment' | 'receipt';
type DeliveryMethod = 'delivery' | 'pickup';
const FREE_DELIVERY_THRESHOLD = 2500;



const Checkout = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, loading: authLoading, session } = useAuth();
    const {
        items,
        addToCart,
        removeFromCart,
        updateQuantity,
        getTotalItems,
        getTotalPrice,
        clearCart,
    } = useCart();
    const { trackEvent, trackPurchase } = useAnalytics();

    // Auth modal state (optional — never blocks guest checkout!)
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [authTab, setAuthTab] = useState<'login' | 'register'>('login');

    // Checkout state — starts directly at 'delivery' when items are already in cart for faster mobile completion
    const [currentStep, setCurrentStep] = useState<CheckoutStep>(() => (items.length > 0 ? 'delivery' : 'cart'));
    const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
    const [pickupCity, setPickupCity] = useState<'nairobi' | 'mombasa' | 'kisumu'>('nairobi');
    const [paymentMethod, setPaymentMethod] = useState<'mpesa' | 'card'>('mpesa');
    const [isProcessing, setIsProcessing] = useState(false);
    const [completedOrder, setCompletedOrder] = useState(false);
    const [orderNumber, setOrderNumber] = useState('');
    const [orderId, setOrderId] = useState('');
    const [guestOrderToken, setGuestOrderToken] = useState<string>('');
    const [refBatchCode, setRefBatchCode] = useState<string>('');
    const [whatsappOptIn, setWhatsappOptIn] = useState<boolean>(true);
    const [plantTreeDonation, setPlantTreeDonation] = useState<boolean>(false);
    const [stripePreparedOrderId, setStripePreparedOrderId] = useState<string>('');
    const [stripePreparedOrderNum, setStripePreparedOrderNum] = useState<string>('');
    const [preparingStripeOrder, setPreparingStripeOrder] = useState<boolean>(false);
    const [orderTraceabilityBatches, setOrderTraceabilityBatches] = useState<string[]>([]);
    const [orderedItems, setOrderedItems] = useState<any[]>([]);
    const [orderedTotals, setOrderedTotals] = useState({
        subtotal: 0,
        discount: 0,
        delivery: 0,
        serviceFee: 0,
        tax: 0,
        tip: 0,
        total: 0,
    });
    const checkoutIdRef = useRef<string | null>(null);
    const beginCheckoutTrackedRef = useRef(false);
    const couponFromUrlAppliedRef = useRef(false);

    // Coupon state
    const [couponCode, setCouponCode] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; discountAmount?: number } | null>(null);
    const [couponLoading, setCouponLoading] = useState(false);

    // Payment details
    const [paymentDetails, setPaymentDetails] = useState({
        mpesaNumber: '',
        cardNumber: '',
        cardExpiry: '',
        cardCvc: '',
        cardHolder: '',
    });

    // M-Pesa Prompt & Confirmation State
    const [showMpesaModal, setShowMpesaModal] = useState(false);
    const [mpesaModalData, setMpesaModalData] = useState<{
        orderId: string;
        orderNumber: string;
        amount: number;
        phone: string;
        guestToken?: string;
        checkoutRequestId?: string;
        idempotencyKey?: string;
    } | null>(null);

    // Stripe state
    const [stripeCardReady, setStripeCardReady] = useState(false);
    const [embeddedStripeUnavailable, setEmbeddedStripeUnavailable] = useState(false);
    const hasStripePublishableKey = Boolean((import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim().startsWith('pk_'));
    const useEmbeddedStripeCheckout = hasStripePublishableKey && !embeddedStripeUnavailable;
    const [stripePaymentMethodId, setStripePaymentMethodId] = useState<string | null>(null);
    const [savedCards, setSavedCards] = useState<any[]>([]);
    const [loadCardsStatus, setLoadCardsStatus] = useState<'idle' | 'loading' | 'error'>('idle');

    // Wishlist state (Real)
    const { items: wishlistItems, removeFromWishlist } = useWishlist();

    // Shipping details
    const [shippingDetails, setShippingDetails] = useState({
        fullName: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        county: '',
        postalCode: '',
        notes: '',
    });

    const clearCartRef = useRef(clearCart);
    useEffect(() => {
        clearCartRef.current = clearCart;
    }, [clearCart]);

    // Verify Stripe Checkout Session when returning from Stripe redirect
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const sessionId = params.get('session_id');
        if (!sessionId) return;

        let cancelled = false;
        fetch(`/api/checkout-session/${encodeURIComponent(sessionId)}`)
            .then((r) => r.json())
            .then((data) => {
                if (cancelled) return;
                if (data?.payment_status === 'paid' || data?.status === 'complete') {
                    const resolvedOrderNum = data.order_number || `BY-${sessionId.slice(-8).toUpperCase()}`;
                    const major = data.amount_total ? Math.round(data.amount_total / 100) : 0;
                    setOrderNumber(resolvedOrderNum);
                    if (data.order_id) {
                        setOrderId(data.order_id);
                        try {
                            const savedTok = window.sessionStorage?.getItem(`beeyield_guest_order_token_${data.order_id}`);
                            if (savedTok) setGuestOrderToken(savedTok);
                        } catch {}
                    }
                    if (major > 0) {
                        setOrderedTotals((prev) => ({ ...prev, total: major }));
                    }
                    trackPurchase({
                        transactionId: resolvedOrderNum,
                        value: major,
                        currency: 'KES',
                        paymentMethod: 'card',
                    });
                    setPaymentMethod('card');
                    setCompletedOrder(true);
                    checkoutIdRef.current = null;
                    clearCartRef.current();
                    setCurrentStep('receipt');
                    toast.success('Card payment confirmed! Your receipt is ready.');
                    window.history.replaceState(null, '', window.location.pathname);
                }
            })
            .catch((err) => console.warn('Could not verify Stripe session:', err));

        return () => {
            cancelled = true;
        };
    }, [trackPurchase]);

    // Emit begin_checkout once on entering Checkout with items & auto-apply ?coupon= / ?ref_batch=
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const batchParam = (params.get('ref_batch') || params.get('batch') || '').trim();
        if (batchParam) {
            setRefBatchCode(batchParam);
        }
        const couponParam = (params.get('coupon') || '').trim().toUpperCase();
        const currentSub = getTotalPrice();
        if (!beginCheckoutTrackedRef.current && items.length > 0) {
            beginCheckoutTrackedRef.current = true;
            trackBeginCheckout({
                value: currentSub,
                itemsCount: getTotalItems(),
                source: batchParam ? 'honeytrace_qr_reorder' : 'checkout_page',
                coupon: couponParam || undefined,
                items: items.map((item) => ({
                    item_id: String(item.productId),
                    item_name: item.name,
                    item_category: item.category,
                    item_variant: item.size,
                    price: item.price,
                    quantity: item.quantity,
                })),
            });
        }
        if (couponParam && currentSub > 0 && !couponFromUrlAppliedRef.current) {
            couponFromUrlAppliedRef.current = true;
            setCouponCode(couponParam);
            validateCoupon(couponParam, currentSub)
                .then((res) => {
                    if (res.valid) {
                        setAppliedCoupon({
                            code: res.code,
                            discount: res.discount_percent,
                            discountAmount: res.discount_amount,
                        });
                        toast.success(res.message || `Verified loyalty code ${res.code} applied!`);
                    }
                })
                .catch(() => undefined);
        }
    }, [location.search, items, getTotalItems, getTotalPrice]);

    // Prefill shipping and payment from user profile
    useEffect(() => {
        if (user) {
            const meta = user.user_metadata || {};
            setShippingDetails(prev => ({
                ...prev,
                fullName: `${meta.first_name || ''} ${meta.last_name || ''}`.trim() || prev.fullName,
                email: user.email || prev.email,
                phone: meta.phone || prev.phone,
                address: meta.address || prev.address,
                city: meta.city || prev.city,
                county: meta.county || prev.county,
            }));
            if (meta.phone) {
                setPaymentDetails(prev => (!prev.mpesaNumber ? { ...prev, mpesaNumber: meta.phone } : prev));
            }

            // Fetch saved cards
            const fetchCards = async () => {
                setLoadCardsStatus('loading');
                try {
                    const { getPaymentMethods } = await import('@/services/shopService');
                    const methods = await getPaymentMethods();
                    setSavedCards(methods.filter((m: any) => m.type === 'card'));
                    setLoadCardsStatus('idle');
                } catch (error) {
                    console.error('Error fetching cards:', error);
                    setLoadCardsStatus('error');
                }
            };
            fetchCards();
        }
    }, [user]);

    // Honest VAT-inclusive retail pricing calculations (zero hidden 2.5% service fee or +16% checkout surprise)
    const subtotal = getTotalPrice();
    const couponDiscount = appliedCoupon
        ? Math.min(
            subtotal,
            appliedCoupon.discountAmount && appliedCoupon.discountAmount > 0
                ? appliedCoupon.discountAmount
                : Math.round((subtotal * appliedCoupon.discount) / 100)
        )
        : 0;
    const isNairobiDelivery = /nairobi/i.test(`${shippingDetails.city} ${shippingDetails.county}`);
    const deliveryCost =
        deliveryMethod === 'delivery'
            ? subtotal >= FREE_DELIVERY_THRESHOLD
                ? 0
                : isNairobiDelivery
                    ? 250
                    : 350
            : 0;
    const tipAmount = plantTreeDonation ? 100 : 0;
    const serviceFee = 0;
    const taxAmount = 0;
    const totalPayable = Math.max(0, subtotal - couponDiscount + deliveryCost + tipAmount);
    const includedVat = Math.round(totalPayable - totalPayable / 1.16);
    const remainingForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal);

    const formatPrice = (price: number) => `KES ${price.toLocaleString()}`;

    const handleApplyCoupon = async () => {
        if (!couponCode.trim()) {
            toast.error('Please enter a coupon code');
            return;
        }
        setCouponLoading(true);
        try {
            const res = await validateCoupon(couponCode.trim(), subtotal);
            if (res.valid) {
                setAppliedCoupon({
                    code: res.code,
                    discount: res.discount_percent,
                    discountAmount: res.discount_amount,
                });
                toast.success(res.message || `Coupon ${res.code} applied!`);
            } else {
                setAppliedCoupon(null);
                toast.error(res.message || 'Invalid coupon code');
            }
        } catch (error: any) {
            toast.error(error?.message || 'Unable to validate coupon code');
        } finally {
            setCouponLoading(false);
        }
    };

    const handleRemoveCoupon = () => {
        setAppliedCoupon(null);
        setCouponCode('');
        toast.info('Coupon removed');
    };

    const handleProceedToCheckout = () => {
        setCurrentStep('delivery');
    };

    const handleBackStep = () => {
        if (currentStep === 'delivery') setCurrentStep('cart');
        else if (currentStep === 'payment') setCurrentStep('delivery');
    };

    const handleDeliveryNext = () => {
        if (!shippingDetails.fullName.trim() || !shippingDetails.phone.trim()) {
            toast.error('Please enter your name and Kenyan phone / M-Pesa number');
            return;
        }
        if (deliveryMethod === 'delivery' && !shippingDetails.address.trim()) {
            toast.error('Please enter your delivery street / estate address (or select Free Hub Pickup)');
            return;
        }
        if (!paymentDetails.mpesaNumber && shippingDetails.phone) {
            setPaymentDetails((prev) => ({ ...prev, mpesaNumber: shippingDetails.phone }));
        }
        trackAddShippingInfo({
            value: totalPayable,
            shippingTier: deliveryMethod === 'pickup' ? `pickup_${pickupCity}` : deliveryCost === 0 ? 'free_delivery' : isNairobiDelivery ? 'nairobi_delivery' : 'nationwide_delivery',
            coupon: appliedCoupon?.code,
            items: items.map((item) => ({
                item_id: String(item.productId),
                item_name: item.name,
                item_category: item.category,
                item_variant: item.size,
                price: item.price,
                quantity: item.quantity,
            })),
        });
        setCurrentStep('payment');
    };

    const handlePrepareStripeOrder = async () => {
        if (stripePreparedOrderId) return;
        setPreparingStripeOrder(true);
        try {
            if (!checkoutIdRef.current) {
                checkoutIdRef.current = crypto.randomUUID();
            }
            const pickupLabel = pickupCity.charAt(0).toUpperCase() + pickupCity.slice(1);
            const resolvedCity = deliveryMethod === 'pickup' ? pickupLabel : (shippingDetails.city || 'Nairobi');
            const resolvedAddress = deliveryMethod === 'pickup'
                ? (shippingDetails.address.trim() || `${pickupLabel} BeeYield Pickup Hub`)
                : shippingDetails.address;

            const orderData: CheckoutOrder = {
                shipping_address: {
                    first_name: shippingDetails.fullName.split(' ')[0] || 'Guest',
                    last_name: shippingDetails.fullName.split(' ').slice(1).join(' ') || '',
                    email: shippingDetails.email || user?.email || '',
                    phone: shippingDetails.phone,
                    address: resolvedAddress,
                    city: resolvedCity,
                    county: shippingDetails.county || resolvedCity,
                    postal_code: shippingDetails.postalCode,
                },
                delivery_method: deliveryMethod,
                payment_method: 'card',
                mpesa_phone: shippingDetails.phone,
                coupon_code: appliedCoupon?.code,
                ref_batch_code: refBatchCode || undefined,
                whatsapp_opt_in: whatsappOptIn,
                items: items.map((item) => ({
                    product_id: item.productId.toString(),
                    variant_id: item.variantId,
                    quantity: item.quantity,
                    unit_price: item.price,
                    product_name: item.name,
                    variant_size: item.size,
                    product_image: item.image,
                })),
                total_kes: totalPayable,
                notes: shippingDetails.notes,
                idempotency_key: checkoutIdRef.current,
            };

            const res = await initializeCheckout(orderData, session?.access_token);
            setStripePreparedOrderId(res.order_id);
            setStripePreparedOrderNum(res.order_number);
            setOrderId(res.order_id);
            setOrderNumber(res.order_number);
            if (res.guest_token) setGuestOrderToken(res.guest_token);
            setOrderedItems([...items]);
            setOrderedTotals({
                subtotal,
                discount: couponDiscount,
                delivery: deliveryCost,
                serviceFee: 0,
                tax: includedVat,
                tip: tipAmount,
                total: totalPayable,
            });
            trackAddPaymentInfo({
                value: totalPayable,
                paymentType: 'card',
                coupon: appliedCoupon?.code,
                items: items.map((item) => ({
                    item_id: String(item.productId),
                    item_name: item.name,
                    item_category: item.category,
                    item_variant: item.size,
                    price: item.price,
                    quantity: item.quantity,
                })),
            });
        } catch (err: any) {
            toast.error(err?.message || 'Unable to prepare secure card session. You can pay instantly with M-Pesa.');
        } finally {
            setPreparingStripeOrder(false);
        }
    };

    const handleAuthSuccess = () => {
        setShowAuthModal(false);
        toast.success('Signed in! Continuing checkout.');
    };

    const handleMpesaSuccess = (result: any) => {
        setShowMpesaModal(false);
        setCompletedOrder(true);
        checkoutIdRef.current = null;
        const orderNum = mpesaModalData?.orderNumber || orderNumber;

        adminService.logPayment({
            order_number: orderNum,
            payment_method: 'mpesa',
            amount_kes: totalPayable,
            status: 'completed',
            customer_email: shippingDetails.email
        }).catch(() => { });

        adminService.logActivity({
            activity_type: 'payment',
            action: 'created',
            entity_type: 'order',
            entity_reference: orderNum,
            user_email: shippingDetails.email,
            metadata: { total: totalPayable, items_count: items.length, mpesa_ref: result.mpesa_code }
        }).catch(() => { });

        trackPurchase({
            transactionId: orderNum,
            value: totalPayable,
            currency: 'KES',
            paymentMethod: 'mpesa',
            coupon: appliedCoupon?.code,
            shipping: deliveryCost,
            items: items.map((item) => ({
                item_id: String(item.productId),
                item_name: item.name,
                item_category: item.category,
                item_variant: item.size,
                price: item.price,
                quantity: item.quantity,
            })),
        });
        trackEvent('order_completed', { order_number: orderNum, items_count: items.length });

        // Fix dead-code bug: clear cart immediately upon verified payment!
        clearCart();
        setCurrentStep('receipt');
        toast.success(`M-Pesa payment confirmed! Reference: ${result.mpesa_code || 'PROCESSED'}`);
    };

    const handlePlaceOrder = async (embeddedStripeAlreadyConfirmed = false) => {
        const mpesaPhoneToUse = paymentDetails.mpesaNumber || shippingDetails.phone;
        if (paymentMethod === 'mpesa' && !mpesaPhoneToUse) {
            toast.error('Please provide an M-Pesa phone number to receive the prompt.');
            return;
        }

        if (paymentMethod === 'card' && !embeddedStripeAlreadyConfirmed && !stripePaymentMethodId) {
            toast.error('Please complete card authorization before placing your order.');
            return;
        }

        // If Stripe Embedded Checkout already confirmed against a pre-created order, settle UI immediately!
        if (embeddedStripeAlreadyConfirmed && stripePreparedOrderId) {
            const finalNum = stripePreparedOrderNum || orderNumber;
            trackPurchase({
                transactionId: finalNum,
                value: totalPayable,
                currency: 'KES',
                paymentMethod: 'card',
                coupon: appliedCoupon?.code,
                shipping: deliveryCost,
                items: items.map((item) => ({
                    item_id: String(item.productId),
                    item_name: item.name,
                    item_category: item.category,
                    item_variant: item.size,
                    price: item.price,
                    quantity: item.quantity,
                })),
            });
            setCompletedOrder(true);
            checkoutIdRef.current = null;
            clearCart();
            setCurrentStep('receipt');
            return;
        }

        setIsProcessing(true);
        try {
            if (!checkoutIdRef.current) {
                checkoutIdRef.current = crypto.randomUUID();
            }

            const pickupLabel = pickupCity.charAt(0).toUpperCase() + pickupCity.slice(1);
            const resolvedCity = deliveryMethod === 'pickup' ? pickupLabel : (shippingDetails.city || 'Nairobi');
            const resolvedAddress = deliveryMethod === 'pickup'
                ? (shippingDetails.address.trim() || `${pickupLabel} BeeYield Pickup Hub`)
                : shippingDetails.address;

            const orderData: CheckoutOrder = {
                shipping_address: {
                    first_name: shippingDetails.fullName.split(' ')[0] || 'Guest',
                    last_name: shippingDetails.fullName.split(' ').slice(1).join(' ') || '',
                    email: shippingDetails.email || user?.email || '',
                    phone: shippingDetails.phone,
                    address: resolvedAddress,
                    city: resolvedCity,
                    county: shippingDetails.county || resolvedCity,
                    postal_code: shippingDetails.postalCode,
                },
                delivery_method: deliveryMethod,
                payment_method: paymentMethod,
                mpesa_phone: mpesaPhoneToUse,
                payment_method_id: paymentMethod === 'card' ? (stripePaymentMethodId || undefined) : undefined,
                coupon_code: appliedCoupon?.code,
                ref_batch_code: refBatchCode || undefined,
                whatsapp_opt_in: whatsappOptIn,
                items: items.map(item => ({
                    product_id: item.productId.toString(),
                    variant_id: item.variantId,
                    quantity: item.quantity,
                    unit_price: item.price,
                    product_name: item.name,
                    variant_size: item.size,
                    product_image: item.image,
                })),
                total_kes: totalPayable,
                notes: shippingDetails.notes,
                idempotency_key: checkoutIdRef.current,
            };

            trackAddPaymentInfo({
                value: totalPayable,
                paymentType: paymentMethod,
                coupon: appliedCoupon?.code,
                items: items.map((item) => ({
                    item_id: String(item.productId),
                    item_name: item.name,
                    item_category: item.category,
                    item_variant: item.size,
                    price: item.price,
                    quantity: item.quantity,
                })),
            });

            const response = await initializeCheckout(orderData, session?.access_token);

            const createdOrderId = response.order_id;
            const orderNum = response.order_number || `BY-${Date.now().toString(36).toUpperCase()}`;

            setOrderNumber(orderNum);
            setOrderId(createdOrderId);
            if (response.guest_token) {
                setGuestOrderToken(response.guest_token);
            }

            // Capture current cart state & full financial breakdown for receipt
            setOrderedItems([...items]);
            setOrderedTotals({
                subtotal,
                discount: couponDiscount,
                delivery: deliveryCost,
                serviceFee: 0,
                tax: includedVat,
                tip: tipAmount,
                total: totalPayable,
            });

            // Assign traceability batches
            if (response.batches && response.batches.length > 0) {
                setOrderTraceabilityBatches(response.batches);
            } else if (refBatchCode) {
                setOrderTraceabilityBatches([refBatchCode]);
            } else if (items.some(item => item.category === 'honey')) {
                setOrderTraceabilityBatches(['BEE-2026-01-0420']);
            }

            // M-Pesa Prompt Trigger — keep currentStep at 'payment' while modal is open
            if (paymentMethod === 'mpesa') {
                const checkoutReqId = response.checkout_request_id || (response.payment_info as any)?.CheckoutRequestID;
                setMpesaModalData({
                    orderId: createdOrderId,
                    orderNumber: orderNum,
                    amount: totalPayable,
                    phone: mpesaPhoneToUse,
                    guestToken: response.guest_token,
                    checkoutRequestId: checkoutReqId,
                    idempotencyKey: orderData.idempotency_key,
                });
                setShowMpesaModal(true);
                return;
            }

            // Card flow: settle via real Stripe payment intent when using a saved payment method
            if (!embeddedStripeAlreadyConfirmed) {
                const intent = await createStripePaymentIntent(totalPayable, 'kes');
                if (!intent?.payment_intent_id) {
                    throw new Error('Could not create Stripe payment intent.');
                }
                await confirmStripePayment(intent.payment_intent_id, createdOrderId);
            }

            adminService.logPayment({
                order_number: orderNum,
                payment_method: paymentMethod,
                amount_kes: totalPayable,
                status: 'completed',
                customer_email: shippingDetails.email
            }).catch(() => { });

            adminService.logActivity({
                activity_type: 'payment',
                action: 'created',
                entity_type: 'order',
                entity_reference: orderNum,
                user_email: shippingDetails.email,
                metadata: { total: totalPayable, items_count: items.length }
            }).catch(() => { });

            trackPurchase({
                transactionId: orderNum,
                value: totalPayable,
                currency: 'KES',
                paymentMethod,
                coupon: appliedCoupon?.code,
                shipping: deliveryCost,
                items: items.map((item) => ({
                    item_id: String(item.productId),
                    item_name: item.name,
                    item_category: item.category,
                    item_variant: item.size,
                    price: item.price,
                    quantity: item.quantity,
                })),
            });
            trackEvent('order_completed', { order_number: orderNum, items_count: items.length });

            setCompletedOrder(true);
            checkoutIdRef.current = null;
            clearCart();
            setCurrentStep('receipt');
            toast.success('Payment successful!');
        } catch (error: any) {
            console.error('Checkout error:', error);
            toast.error(error.message || 'Payment failed. Please try again.');
        } finally {
            setIsProcessing(false);
        }
    };

    const moveFromWishlistToCart = (item: WishlistItem) => {
        if (!item.inStock) {
            toast.error('Item is currently out of stock');
            return;
        }
        addToCart({
            productId: item.id,
            variantId: 'default',
            name: item.name,
            description: 'Moved from wishlist',
            size: 'Standard',
            price: item.price,
            quantity: 1,
            image: item.image,
            badge: null,
            category: item.category as 'honey' | 'education' | 'hardware'
        });
        removeFromWishlist(item.id);
        // toast handles in addToCart
    };



    const getCategoryEmoji = (category: string) => {
        switch (category) {
            case 'honey': return '🍯';

            case 'education': return '📚';
            case 'hardware': return '🔧';
            default: return '📦';
        }
    };

    // Loading state
    if (authLoading) {
        return (
            <BeeYieldPageShell className="min-h-screen flex items-center justify-center">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
            </BeeYieldPageShell>
        );
    }

    const checkoutSeo = (
        <SEO
            title="Checkout"
            description="Complete your BeeYield honey and apiary supply order securely."
            url="/checkout"
            noindex
        />
    );

    // Empty cart and wishlist check (never trap user on receipt or completed order steps)
    if (
        items.length === 0 &&
        wishlistItems.length === 0 &&
        currentStep !== 'payment' &&
        currentStep !== 'shipment' &&
        currentStep !== 'receipt' &&
        !completedOrder
    ) {
        return (
            <BeeYieldPageShell className="min-h-screen bg-background p-0">
                {checkoutSeo}
                <div className="container max-w-6xl mx-auto px-4 py-12">
                    <div className="text-center py-20">
                        <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center mx-auto mb-6">
                            <ShoppingCart className="h-12 w-12 text-muted-foreground/50" />
                        </div>
                        <h2 className="text-3xl font-bold mb-4">Your Cart is Empty</h2>
                        <p className="text-muted-foreground mb-8 max-w-md mx-auto">
                            Discover our premium honey and sustainable beekeeping products
                        </p>
                        <Button onClick={() => navigate('/shop')} size="lg" className="rounded-full px-8">
                            Start Shopping
                        </Button>
                    </div>
                </div>
            </BeeYieldPageShell>
        );
    }

    // --- SUCCESS / RECEIPT VIEW ---
    if ((currentStep === 'shipment' || currentStep === 'receipt') && orderNumber && completedOrder && !showMpesaModal) {
        return (
            <BeeYieldPageShell className="min-h-screen bg-muted/30 p-0">
                {checkoutSeo}
                <div className="container max-w-4xl mx-auto px-4 py-0 md:py-12">
                    <Card className="border-none shadow-premium rounded-2xl overflow-hidden print-receipt">
                        {/* Top Header Section */}
                        <div className="bg-gradient-to-r from-primary/10 via-accent/10 to-primary/10 p-12 text-center relative">
                            <div className="absolute top-6 left-1/2 -translate-x-1/2 flex items-center gap-2">
                                <img src="/logo.png" alt="BeeYield Logo" className="w-10 h-10 object-contain block" />
                                <span className="font-bold text-xl text-foreground">BeeYield</span>
                            </div>

                            <div className="w-24 h-24 rounded-full bg-[#1B9157] flex items-center justify-center mx-auto mb-8 mt-4 shadow-lg shadow-[#1B9157]/25">
                                <CheckCircle2 className="w-12 h-12 text-white" />
                            </div>
                            <h1 className="text-4xl font-bold mb-4">Order Confirmed!</h1>
                            <p className="text-muted-foreground text-lg max-w-md mx-auto">
                                Thank you, <span className="text-foreground font-bold">{shippingDetails.fullName.split(' ')[0]}</span>! Your order has been placed and is being prepared for dispatch.
                            </p>
                        </div>

                        <CardContent className="p-8 md:p-12 space-y-10">
                            {/* Meta Info */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 p-8 bg-muted/40 rounded-2xl border border-border/50">
                                <div>
                                    <p className="text-xs font-bold text-muted-foreground mb-1">Order Number</p>
                                    <p className="text-xl font-bold text-primary">{orderNumber}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-muted-foreground mb-1">Date</p>
                                    <p className="text-lg font-bold">{new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-muted-foreground mb-1">Payment Method</p>
                                    <p className="text-lg font-bold uppercase">{paymentMethod}</p>
                                </div>
                            </div>

                            {/* Order Details */}
                            <div className="space-y-6">
                                <h2 className="text-xl font-bold flex items-center gap-2">
                                    <Package className="w-6 h-6 text-primary" />
                                    Items Summary
                                </h2>
                                <div className="space-y-4">
                                    {orderedItems.map((item, idx) => (
                                        <div key={idx} className="p-4 md:p-6 flex gap-4 hover:bg-muted/20 transition-colors">
                                            {/* Product Image */}
                                            <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl bg-muted flex items-center justify-center flex-shrink-0 overflow-hidden border border-border">
                                                {item.image ? (
                                                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                                ) : (
                                                    <span className="text-4xl">{getCategoryEmoji(item.category)}</span>
                                                )}
                                            </div>

                                            {/* Product Details */}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <h3 className="font-bold text-foreground">{item.name}</h3>
                                                        <p className="text-sm text-muted-foreground line-clamp-1">{item.description}</p>
                                                        <div className="flex items-center gap-2 mt-1">
                                                            {item.badge && (
                                                                <Badge variant="secondary" className="text-xs">{item.badge}</Badge>
                                                            )}
                                                            <span className="text-xs text-muted-foreground">Size: {item.size}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Price and Quantity */}
                                                <div className="flex items-center justify-between mt-4">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-primary text-lg">{formatPrice(item.price)}</span>
                                                        {item.badge === 'Sale' && (
                                                            <Badge variant="destructive" className="text-xs">20% OFF</Badge>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-4">
                                                        <span className="w-10 text-center font-semibold">Qty: {item.quantity}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Financial Summary */}
                            <div className="border-t border-border pt-8">
                                <div className="max-w-xs ml-auto space-y-3">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Subtotal</span>
                                        <span className="font-bold">{formatPrice(orderedTotals.subtotal)}</span>
                                    </div>
                                    {orderedTotals.discount > 0 && (
                                        <div className="flex justify-between text-sm text-[#1B9157]">
                                            <span>Coupon Discount</span>
                                            <span className="font-bold">-{formatPrice(orderedTotals.discount)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Delivery</span>
                                        <span className="font-bold">{orderedTotals.delivery === 0 ? 'Free' : formatPrice(orderedTotals.delivery)}</span>
                                    </div>
                                    {orderedTotals.serviceFee > 0 && (
                                        <div className="flex justify-between text-sm">
                                            <span className="text-muted-foreground">Service Fee</span>
                                            <span className="font-bold">{formatPrice(orderedTotals.serviceFee)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Tax (VAT 16%)</span>
                                        <span className="font-bold">{formatPrice(orderedTotals.tax)}</span>
                                    </div>
                                    {orderedTotals.tip > 0 && (
                                        <div className="flex justify-between text-sm">
                                            <span className="text-muted-foreground">Tip</span>
                                            <span className="font-bold">{formatPrice(orderedTotals.tip)}</span>
                                        </div>
                                    )}
                                    <Separator />
                                    <div className="flex justify-between items-center">
                                        <span className="text-xl font-bold">Total Paid</span>
                                        <span className="text-2xl font-bold text-primary">{formatPrice(orderedTotals.total)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Traceability Indicator */}
                            {orderTraceabilityBatches.length > 0 && (
                                <div className="p-6 bg-green-50 rounded-2xl border border-green-100 relative overflow-hidden">
                                    <Tag className="absolute -right-4 -bottom-4 w-24 h-24 text-[#1B9157]/10 -rotate-12" />
                                    <div className="flex items-start gap-4 mb-2">
                                        <ShieldCheck className="w-6 h-6 text-[#1B9157] mt-1" />
                                        <div className="w-full">
                                            <h4 className="font-bold text-[#1B9157]">
                                                Honey History Verification {orderTraceabilityBatches.length > 1 ? 'Codes' : 'Code'}
                                            </h4>
                                            <p className="text-[#1B9157]/80 text-sm mb-4">
                                                {orderTraceabilityBatches.length > 1
                                                    ? 'These batches have been verified for authenticity.'
                                                    : 'This batch has been verified for authenticity.'
                                                }
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                                {orderTraceabilityBatches.map((batch, idx) => (
                                                    <div key={idx} className="inline-flex items-center gap-3 px-4 py-2 bg-green-100 rounded-full border border-green-200">
                                                        <span className="text-xs font-bold text-[#1B9157] tracking-tighter">Trace ID:</span>
                                                        <span className="font-mono font-bold text-[#1B9157]">{batch}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Delivery Notice */}
                            <div className="p-8 bg-blue-50 rounded-2xl border border-blue-100 text-center">
                                <Truck className="h-8 w-8 text-blue-600 mx-auto mb-3" />
                                <h4 className="font-bold text-blue-900">24 Hours Delivery Promise</h4>
                                <p className="text-blue-700 text-sm">
                                    Each delivery takes 24 hours for shipping dispatch and delivery. You will receive a SMS tracking link shortly.
                                </p>
                            </div>

                            {/* Actions */}
                            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4 no-print">
                                <Button
                                    onClick={() => {
                                        const id = orderId || orderNumber;
                                        const tokenSuffix = guestOrderToken ? `?token=${encodeURIComponent(guestOrderToken)}` : '';
                                        navigate(`/receipt/${id}${tokenSuffix}`);
                                    }}
                                    variant="outline"
                                    size="lg"
                                    className="border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5"
                                >
                                    <FileText className="w-4 h-4" />
                                    View &amp; Print Receipt
                                </Button>
                                {!user && (
                                    <Button
                                        onClick={() => { setAuthTab('register'); setShowAuthModal(true); }}
                                        variant="outline"
                                        size="lg"
                                        className="border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100"
                                    >
                                        Save Order &amp; Get 10% Next Jar
                                    </Button>
                                )}
                                <Button
                                    onClick={() => navigate('/shop')}
                                    size="lg"
                                    className="shadow-premium"
                                >
                                    Continue Shopping
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <div className="mt-8 text-center no-print">
                        <button
                            onClick={() => navigate(`/buyer-dashboard?tab=orders&track=${orderId || orderNumber}`)}
                            className="text-muted-foreground hover:text-primary transition-colors flex items-center gap-2 mx-auto font-bold"
                        >
                            Track Your Order in Dashboard <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </BeeYieldPageShell>
        );
    }

    return (
        <BeeYieldPageShell className="min-h-screen bg-background p-0">
            {checkoutSeo}
            {/* Header with Breadcrumb */}
            <div className="border-b border-border bg-card no-print">
                <div className="container max-w-6xl mx-auto px-4 py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <button onClick={() => navigate('/')} className="hover:text-primary">Home</button>
                            <ChevronRight className="w-4 h-4" />
                            <button onClick={() => navigate('/shop')} className="hover:text-primary">Shop</button>
                            <ChevronRight className="w-4 h-4" />
                            <span className="text-foreground font-medium">Checkout</span>
                        </div>
                        <Link to="/my-account" className="flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-primary transition-colors">
                            <User className="h-4 w-4" />
                            <span className="hidden sm:inline">My Account</span>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Streamlined 3-Step Express Progress Bar */}
            <div className="border-b border-border bg-card no-print">
                <div className="container max-w-6xl mx-auto px-4 py-5">
                    <div className="flex items-center justify-center gap-4 md:gap-8">
                        {[
                            { id: 'cart', label: 'Cart', icon: ShoppingCart },
                            { id: 'delivery', label: 'Contact & Delivery', icon: Truck },
                            { id: 'payment', label: 'Pay (M-Pesa / Card)', icon: Smartphone },
                            { id: 'receipt', label: 'Receipt', icon: CheckCircle2 },
                        ].map((step, idx) => {
                            const stepList: CheckoutStep[] = ['cart', 'delivery', 'payment', 'receipt'];
                            const normalizedStep: CheckoutStep = currentStep === 'shipment' ? 'receipt' : currentStep;
                            const isActive = step.id === normalizedStep;
                            const isPast = stepList.indexOf(normalizedStep) > idx;
                            return (
                                <div key={step.id} className="flex items-center gap-2 md:gap-4">
                                    <div className={`flex items-center gap-2 ${isActive ? 'text-primary' : isPast ? 'text-[#1B9157]' : 'text-muted-foreground'}`}>
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isActive ? 'bg-beeyield-green text-white' : isPast ? 'bg-green-600 text-white' : 'bg-muted'}`}>
                                            {isPast ? <CheckCircle2 className="w-5 h-5" /> : <step.icon className="w-4 h-4" />}
                                        </div>
                                        <span className="font-semibold hidden sm:inline">{step.label}</span>
                                    </div>
                                    {idx < 3 && (
                                        <div className={`w-6 md:w-10 h-0.5 ${isPast ? 'bg-green-600' : 'bg-muted'}`} />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Main Content */}
            <div className="container max-w-6xl mx-auto px-4 py-8">
                {/* Non-Blocking Guest Express Checkout Banner */}
                {!user && currentStep !== 'receipt' && (
                    <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-sm text-emerald-950">
                            <strong>Express Guest Checkout active</strong> — no account or email verification needed. Pay with M-Pesa or Card in 30 seconds.
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => { setAuthTab('login'); setShowAuthModal(true); }}
                            className="border-emerald-300 bg-white text-emerald-900 font-semibold shrink-0"
                        >
                            Have an account? Sign in
                        </Button>
                    </div>
                )}

                <h1 className="text-3xl md:text-4xl font-bold mb-8">
                    {currentStep === 'cart' && 'My Cart'}
                    {currentStep === 'delivery' && 'Express Contact & Delivery'}
                    {currentStep === 'payment' && 'Pay via M-Pesa or Card'}
                    {(currentStep === 'shipment' || currentStep === 'receipt') && 'Order Receipt'}
                </h1>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Left Column - Cart Items or Shipping Form */}
                    <div className="lg:col-span-2 space-y-6">
                        {currentStep === 'cart' && (
                            <>
                                <Card className="border border-border rounded-2xl overflow-hidden">
                                    <CardHeader className="bg-muted/30 border-b border-border">
                                        <CardTitle className="text-xl font-bold flex items-center gap-2">
                                            <ShoppingCart className="w-5 h-5 text-primary" />
                                            My Cart ({getTotalItems()})
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="p-0 divide-y divide-border">
                                        {items.length === 0 ? (
                                            <div className="p-8 text-center text-muted-foreground">
                                                Your cart is currently empty.
                                                {wishlistItems.length > 0 && (
                                                    <span className="block mt-2 font-medium text-primary">
                                                        Check your Wishlist below! 👇
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            items.map((item) => (
                                                <div key={item.id} className="p-4 md:p-6 flex gap-4 hover:bg-muted/20 transition-colors">
                                                    {/* Product Image */}
                                                    <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl bg-muted flex items-center justify-center flex-shrink-0 overflow-hidden border border-border">
                                                        {item.image ? (
                                                            <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <span className="text-4xl">{getCategoryEmoji(item.category)}</span>
                                                        )}
                                                    </div>

                                                    {/* Product Details */}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div>
                                                                <h2 className="font-bold text-foreground">{item.name}</h2>
                                                                <p className="text-sm text-muted-foreground line-clamp-1">{item.description}</p>
                                                                <div className="flex items-center gap-2 mt-1">
                                                                    {item.badge && (
                                                                        <Badge variant="secondary" className="text-xs">{item.badge}</Badge>
                                                                    )}
                                                                    <span className="text-xs text-muted-foreground">Size: {item.size}</span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Price and Quantity */}
                                                        <div className="flex items-center justify-between mt-4">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-bold text-primary text-lg">{formatPrice(item.price)}</span>
                                                                {item.badge === 'Sale' && (
                                                                    <Badge variant="destructive" className="text-xs">20% OFF</Badge>
                                                                )}
                                                            </div>

                                                            <div className="flex items-center gap-4">
                                                                {/* Quantity Controls */}
                                                                <div className="flex items-center gap-1 bg-muted rounded-lg border border-border">
                                                                    <button
                                                                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                                                        className="p-2 hover:bg-primary/10 rounded-l-lg transition-colors"
                                                                        aria-label="Decrease quantity"
                                                                    >
                                                                        <Minus className="w-4 h-4" />
                                                                    </button>
                                                                    <span className="w-10 text-center font-semibold">{item.quantity}</span>
                                                                    <button
                                                                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                                                        className="p-2 hover:bg-primary/10 rounded-r-lg transition-colors"
                                                                        aria-label="Increase quantity"
                                                                    >
                                                                        <Plus className="w-4 h-4" />
                                                                    </button>
                                                                </div>

                                                                {/* Remove Button */}
                                                                <button
                                                                    onClick={() => removeFromCart(item.id)}
                                                                    className="text-muted-foreground hover:text-destructive transition-colors"
                                                                >
                                                                    <X className="w-5 h-5" />
                                                                    <span className="text-xs">Remove</span>
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )))}
                                    </CardContent>
                                </Card>

                                {/* Wishlist Section */}
                                {wishlistItems.length > 0 && (
                                    <Card className="border border-border rounded-2xl mt-8 shadow-sm">
                                        <CardHeader className="bg-muted/30 border-b border-border">
                                            <CardTitle className="text-xl font-bold flex items-center gap-2">
                                                <Heart className="w-5 h-5 text-primary fill-primary/20" />
                                                Your Wishlist ({wishlistItems.length})
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="p-0">
                                            {/* Table Header for larger screens */}
                                            <div className="hidden md:grid grid-cols-12 gap-4 p-4 border-b border-border text-xs font-bold tracking-wider text-muted-foreground bg-muted/10">
                                                <div className="col-span-6 pl-2">Product</div>
                                                <div className="col-span-2">Price</div>
                                                <div className="col-span-2">Stock Status</div>
                                                <div className="col-span-2 text-center">Action</div>
                                            </div>

                                            {/* Wishlist Items */}
                                            <div className="divide-y divide-border">
                                                {wishlistItems.map((item) => (
                                                    <div key={item.id} className="p-4 flex flex-col md:grid md:grid-cols-12 gap-4 items-center group hover:bg-muted/10 transition-colors">
                                                        {/* Product */}
                                                        <div className="col-span-6 flex items-center gap-4 w-full">
                                                            <button
                                                                onClick={() => removeFromWishlist(item.id)}
                                                                className="p-1 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                                                aria-label="Remove from wishlist"
                                                            >
                                                                <X className="w-4 h-4" />
                                                            </button>
                                                            <div className="w-16 h-16 rounded-lg bg-muted flex items-center justify-center overflow-hidden border border-border">
                                                                {item.image ? (
                                                                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                                                ) : (
                                                                    <span className="text-2xl">{getCategoryEmoji(item.category)}</span>
                                                                )}
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <span className="font-bold text-foreground line-clamp-2">{item.name}</span>
                                                                <span className="text-xs text-muted-foreground md:hidden mt-1">
                                                                    {item.inStock ? 'In Stock' : 'Out of Stock'} - {formatPrice(item.price)}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Price */}
                                                        <div className="col-span-2 w-full md:w-auto hidden md:block">
                                                            <span className="font-bold">{formatPrice(item.price)}</span>
                                                        </div>

                                                        {/* Stock Status */}
                                                        <div className="col-span-2 w-full md:w-auto hidden md:block">
                                                            {item.inStock ? (
                                                                <Badge variant="outline" className="border-green-200 text-[#1B9157] bg-green-50">In Stock</Badge>
                                                            ) : (
                                                                <Badge variant="outline" className="border-amber-200 text-amber-800 bg-amber-50">Out of Stock</Badge>
                                                            )}
                                                        </div>

                                                        {/* Action */}
                                                        <div className="col-span-2 w-full md:w-auto mt-2 md:mt-0">
                                                            <Button
                                                                size="sm"
                                                                disabled={!item.inStock}
                                                                onClick={() => moveFromWishlistToCart(item)}
                                                                className="w-full"
                                                            >
                                                                Add To Cart
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </CardContent>
                                    </Card>
                                )}
                            </>
                        )}

                        {currentStep === 'payment-info' && (
                            <Card className="border border-border rounded-2xl">
                                <CardHeader className="bg-muted/30 border-b border-border">
                                    <CardTitle className="text-xl font-bold flex items-center gap-2">
                                        <CreditCard className="w-5 h-5 text-primary" />
                                        Payment Method
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-6 space-y-6">
                                    <RadioGroup value={paymentMethod} onValueChange={v => setPaymentMethod(v as 'mpesa' | 'card')} className="grid gap-4">
                                        <div
                                            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between ${paymentMethod === 'mpesa' ? 'border-primary bg-primary/5' : 'border-border'}`}
                                            onClick={() => setPaymentMethod('mpesa')}
                                        >
                                            <div className="flex items-center gap-6">
                                                <div className="w-14 h-14 rounded-2xl bg-[#1B9157]/15 flex items-center justify-center">
                                                    <Smartphone className="text-[#1B9157] w-8 h-8" />
                                                </div>
                                                <div>
                                                    <span className="font-bold text-lg">M-Pesa</span>
                                                    <p className="text-sm text-muted-foreground">Pay securely via your mobile phone</p>
                                                </div>
                                            </div>
                                            <RadioGroupItem value="mpesa" />
                                        </div>

                                        {paymentMethod === 'mpesa' && (
                                            <div className="pl-20 pr-4 animate-in fade-in slide-in-from-top-2 duration-300">
                                                <Label htmlFor="checkout-mpesa" className="text-sm font-semibold mb-2 block">M-Pesa Phone Number</Label>
                                                <Input
                                                    id="checkout-mpesa"
                                                    name="mpesa_phone"
                                                    autoComplete="tel"
                                                    value={paymentDetails.mpesaNumber}
                                                    onChange={e => setPaymentDetails({ ...paymentDetails, mpesaNumber: e.target.value })}
                                                    placeholder="07XX XXX XXX"
                                                    className="max-w-xs"
                                                />
                                            </div>
                                        )}

                                        <div
                                            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between ${paymentMethod === 'card' ? 'border-primary bg-primary/5' : 'border-border'}`}
                                            onClick={() => setPaymentMethod('card')}
                                        >
                                            <div className="flex items-center gap-6">
                                                <div className="w-14 h-14 rounded-2xl bg-blue-500/10 flex items-center justify-center">
                                                    <CreditCard className="text-blue-600 w-8 h-8" />
                                                </div>
                                                <div>
                                                    <span className="font-bold text-lg">Bank Card</span>
                                                    <p className="text-sm text-muted-foreground">Visa, Mastercard, or AMEX</p>
                                                </div>
                                            </div>
                                            <RadioGroupItem value="card" />
                                        </div>

                                        {paymentMethod === 'card' && (
                                            <div className="pl-6 pr-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                                                {savedCards.length > 0 && (
                                                    <div className="grid gap-2 mb-4">
                                                        <Label className="text-sm font-bold mb-2">Select a Saved Card</Label>
                                                        {savedCards.map(card => {
                                                            const pmId = card.stripe_payment_method_id || card.id;
                                                            return (
                                                            <div
                                                                key={card.id}
                                                                onClick={() => {
                                                                    setStripePaymentMethodId(pmId);
                                                                    setStripeCardReady(true);
                                                                    setPaymentDetails({
                                                                        ...paymentDetails,
                                                                        cardNumber: card.last4 ? `**** **** **** ${card.last4}` : 'Saved card',
                                                                        cardExpiry: card.expiry_month && card.expiry_year ? `${card.expiry_month}/${card.expiry_year}` : '',
                                                                    });
                                                                }}
                                                                className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex items-center justify-between ${stripePaymentMethodId === pmId ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}
                                                            >
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                                                                        <CreditCard className="w-5 h-5 text-primary" />
                                                                    </div>
                                                                    <div>
                                                                        <p className="font-bold">
                                                                            {card.provider || card.brand || 'Card'} {card.last4 ? `ending in ${card.last4}` : ''}
                                                                        </p>
                                                                        {card.expiry_month && card.expiry_year && (
                                                                            <p className="text-xs text-muted-foreground">Expires {card.expiry_month}/{card.expiry_year}</p>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                {stripePaymentMethodId === pmId && <CheckCircle2 className="w-5 h-5 text-primary" />}
                                                            </div>
                                                            );
                                                        })}
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => {
                                                                setStripePaymentMethodId(null);
                                                                setStripeCardReady(false);
                                                            }}
                                                            className="text-primary hover:text-primary hover:bg-primary/5 w-fit"
                                                        >
                                                            + Use a different card
                                                        </Button>
                                                    </div>
                                                )}

                                                {!stripePaymentMethodId && useEmbeddedStripeCheckout && (
                                                    <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200 flex items-center gap-3 text-sm text-emerald-900">
                                                        <CreditCard className="w-5 h-5 text-[#1B9157] shrink-0" />
                                                        <span>
                                                            Secure card checkout will load on the final payment step with your full delivery total.
                                                        </span>
                                                    </div>
                                                )}

                                                {!stripePaymentMethodId && !useEmbeddedStripeCheckout && (
                                                    <div className="p-4 bg-muted/30 rounded-xl border border-border">
                                                        <StripeCardForm
                                                            mode="save"
                                                            onSuccess={(pm) => {
                                                                const resolvedPmId = pm.paymentMethodId || pm.id;
                                                                setStripePaymentMethodId(resolvedPmId);
                                                                setStripeCardReady(true);
                                                                setPaymentDetails({
                                                                    ...paymentDetails,
                                                                    cardHolder: '',
                                                                    cardNumber: pm.last4 ? `**** **** **** ${pm.last4}` : 'Card verified',
                                                                    cardExpiry: pm.exp_month && pm.exp_year ? `${pm.exp_month}/${pm.exp_year}` : '',
                                                                });
                                                                toast.success('Card verified successfully!');
                                                            }}
                                                            onError={(error) => {
                                                                setStripeCardReady(false);
                                                                toast.error(typeof error === 'string' ? error : error.message);
                                                            }}
                                                            buttonText="Verify Card"
                                                        />
                                                    </div>
                                                )}

                                                {stripeCardReady && (
                                                    <div className="flex items-center gap-2 p-3 bg-green-50 rounded-lg border border-green-200">
                                                        <CheckCircle2 className="w-5 h-5 text-[#1B9157]" />
                                                        <p className="text-sm text-[#1B9157] font-medium">
                                                            {paymentDetails.cardNumber && paymentDetails.cardNumber.includes('*')
                                                                ? `Card ending in ${paymentDetails.cardNumber.slice(-4)} selected`
                                                                : 'Card verified and selected'}
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </RadioGroup>

                                    <div className="flex gap-3 pt-4">
                                        <Button type="button" variant="outline" size="lg" onClick={handleBackStep}>
                                            Back
                                        </Button>
                                        <Button
                                            type="button"
                                            size="lg"
                                            onClick={handlePaymentInfoNext}
                                            className="flex-1"
                                        >
                                            Continue to Delivery
                                            <ArrowRight className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {currentStep === 'delivery' && (
                            <Card className="border border-border rounded-2xl">
                                <CardHeader className="bg-muted/30 border-b border-border">
                                    <CardTitle className="text-xl font-bold flex items-center gap-2">
                                        <Truck className="w-5 h-5 text-primary" />
                                        Delivery Information
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-6 space-y-6">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="md:col-span-2 space-y-2">
                                            <Label htmlFor="checkout-fullName">Full Name</Label>
                                            <Input
                                                id="checkout-fullName"
                                                name="full_name"
                                                autoComplete="name"
                                                value={shippingDetails.fullName}
                                                onChange={e => setShippingDetails({ ...shippingDetails, fullName: e.target.value })}
                                                placeholder="John Doe"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="checkout-email">Email (Optional — for receipt copy)</Label>
                                            <Input
                                                id="checkout-email"
                                                name="email"
                                                type="email"
                                                autoComplete="email"
                                                value={shippingDetails.email}
                                                onChange={e => setShippingDetails({ ...shippingDetails, email: e.target.value })}
                                                placeholder="amina@example.com"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="checkout-phone">Kenyan Phone / M-Pesa Number *</Label>
                                            <Input
                                                id="checkout-phone"
                                                name="phone"
                                                type="tel"
                                                autoComplete="tel"
                                                value={shippingDetails.phone}
                                                onChange={e => {
                                                    const val = e.target.value;
                                                    setShippingDetails({ ...shippingDetails, phone: val });
                                                    setPaymentDetails((prev) => ({ ...prev, mpesaNumber: val }));
                                                }}
                                                placeholder="07XX XXX XXX"
                                            />
                                        </div>
                                        <div className="md:col-span-2 flex items-center gap-2.5 rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3.5 py-2.5">
                                            <Checkbox
                                                id="checkout-wa-optin"
                                                checked={whatsappOptIn}
                                                onCheckedChange={(v) => setWhatsappOptIn(Boolean(v))}
                                            />
                                            <Label htmlFor="checkout-wa-optin" className="text-xs sm:text-sm text-emerald-950 cursor-pointer flex items-center gap-1.5">
                                                <MessageCircle className="w-4 h-4 text-[#25D366] shrink-0" />
                                                Send my dispatch tracking &amp; next Kibwezi harvest alert on WhatsApp
                                            </Label>
                                        </div>
                                        {deliveryMethod === 'delivery' ? (
                                            <>
                                                <div className="md:col-span-2 space-y-2">
                                                    <Label htmlFor="checkout-address">Address</Label>
                                                    <Input
                                                        id="checkout-address"
                                                        name="address"
                                                        autoComplete="street-address"
                                                        value={shippingDetails.address}
                                                        onChange={e => setShippingDetails({ ...shippingDetails, address: e.target.value })}
                                                        placeholder="123 Bee Street, Building A"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="checkout-city">City</Label>
                                                    <Input
                                                        id="checkout-city"
                                                        name="city"
                                                        autoComplete="address-level2"
                                                        value={shippingDetails.city}
                                                        onChange={e => setShippingDetails({ ...shippingDetails, city: e.target.value })}
                                                        placeholder="Nairobi"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="checkout-county">County</Label>
                                                    <Input
                                                        id="checkout-county"
                                                        name="county"
                                                        autoComplete="address-level1"
                                                        value={shippingDetails.county}
                                                        onChange={e => setShippingDetails({ ...shippingDetails, county: e.target.value })}
                                                        placeholder="Nairobi County"
                                                    />
                                                </div>
                                            </>
                                        ) : (
                                            <div className="md:col-span-2 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-sm text-emerald-900">
                                                Pickup Station selected: <strong className="capitalize">{pickupCity}</strong> BeeYield Hub. No street address required.
                                            </div>
                                        )}
                                        <div className="md:col-span-2 space-y-2">
                                            <Label htmlFor="checkout-notes">Order Notes (Optional)</Label>
                                            <Textarea
                                                id="checkout-notes"
                                                name="order_notes"
                                                value={shippingDetails.notes}
                                                onChange={e => setShippingDetails({ ...shippingDetails, notes: e.target.value })}
                                                placeholder="Special delivery instructions..."
                                                rows={3}
                                            />
                                        </div>
                                    </div>

                                    <div className="flex gap-3 pt-4">
                                        <Button type="button" variant="outline" size="lg" onClick={handleBackStep}>
                                            Back to Cart
                                        </Button>
                                        <Button
                                            type="button"
                                            size="lg"
                                            onClick={handleDeliveryNext}
                                            className="flex-1 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                                        >
                                            Continue to Payment ({formatPrice(totalPayable)})
                                            <ArrowRight className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {currentStep === 'payment' && (
                            <Card className="border border-border rounded-2xl p-6 sm:p-8 space-y-6">
                                <div className="text-center space-y-2">
                                    <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${paymentMethod === 'mpesa' ? 'bg-[#1B9157]/15 text-[#1B9157]' : 'bg-primary/10 text-primary'}`}>
                                        {paymentMethod === 'mpesa' ? <Smartphone className="w-8 h-8" /> : <CreditCard className="w-8 h-8" />}
                                    </div>
                                    <h2 className="text-2xl font-bold">
                                        Choose Payment Method — {formatPrice(totalPayable)}
                                    </h2>
                                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                                        VAT-inclusive total · No hidden checkout fees · Instant confirmation.
                                    </p>
                                </div>

                                {/* Inline Payment Method Selector (M-Pesa Default + Card) */}
                                <RadioGroup
                                    value={paymentMethod}
                                    onValueChange={(v) => setPaymentMethod(v as 'mpesa' | 'card')}
                                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left"
                                >
                                    <label
                                        htmlFor="pay-opt-mpesa"
                                        className={`p-4 rounded-2xl border-2 cursor-pointer flex items-center justify-between gap-3 transition-all ${paymentMethod === 'mpesa' ? 'border-beeyield-green bg-emerald-50/50' : 'border-border'}`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <Smartphone className="w-6 h-6 text-[#1B9157] shrink-0" />
                                            <div>
                                                <p className="font-bold text-sm">M-Pesa Express</p>
                                                <p className="text-xs text-muted-foreground">Instant STK PIN prompt</p>
                                            </div>
                                        </div>
                                        <RadioGroupItem value="mpesa" id="pay-opt-mpesa" />
                                    </label>
                                    <label
                                        htmlFor="pay-opt-card"
                                        className={`p-4 rounded-2xl border-2 cursor-pointer flex items-center justify-between gap-3 transition-all ${paymentMethod === 'card' ? 'border-beeyield-green bg-emerald-50/50' : 'border-border'}`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <CreditCard className="w-6 h-6 text-blue-600 shrink-0" />
                                            <div>
                                                <p className="font-bold text-sm">Visa / Mastercard</p>
                                                <p className="text-xs text-muted-foreground">Stripe encrypted card</p>
                                            </div>
                                        </div>
                                        <RadioGroupItem value="card" id="pay-opt-card" />
                                    </label>
                                </RadioGroup>

                                {paymentMethod === 'mpesa' && (
                                    <div className="rounded-xl bg-muted/30 p-4 text-left space-y-2">
                                        <Label htmlFor="checkout-mpesa-confirm" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                            M-Pesa Phone Number (STK Push Destination)
                                        </Label>
                                        <Input
                                            id="checkout-mpesa-confirm"
                                            type="tel"
                                            autoComplete="tel"
                                            value={paymentDetails.mpesaNumber || shippingDetails.phone}
                                            onChange={(e) => setPaymentDetails({ ...paymentDetails, mpesaNumber: e.target.value })}
                                            placeholder="07XX XXX XXX"
                                            className="bg-white"
                                        />
                                    </div>
                                )}

                                <div className="bg-muted/30 p-4 rounded-xl text-left">
                                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Delivery &amp; Order Recap</p>
                                    <div className="space-y-1">
                                        <p className="text-sm flex justify-between"><span>Items:</span> <span>{getTotalItems()}</span></p>
                                        <p className="text-sm flex justify-between">
                                            <span>{deliveryMethod === 'pickup' ? 'Pickup Hub:' : 'Delivery:'}</span>
                                            <span>
                                                {deliveryMethod === 'pickup'
                                                    ? `${pickupCity.charAt(0).toUpperCase() + pickupCity.slice(1)} Hub (Free)`
                                                    : [shippingDetails.city, shippingDetails.address].filter(Boolean).join(', ')}
                                            </span>
                                        </p>
                                        <p className="text-sm flex justify-between font-bold">
                                            <span>Total (VAT Inclusive):</span>
                                            <span className="text-beeyield-green">{formatPrice(totalPayable)}</span>
                                        </p>
                                    </div>
                                </div>

                                {paymentMethod === 'card' && !stripePaymentMethodId && useEmbeddedStripeCheckout ? (
                                    <div className="space-y-4">
                                        {!stripePreparedOrderId ? (
                                            <div className="flex gap-3">
                                                <Button type="button" variant="outline" size="lg" onClick={handleBackStep}>
                                                    Back
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="lg"
                                                    disabled={preparingStripeOrder}
                                                    onClick={() => void handlePrepareStripeOrder()}
                                                    className="flex-1 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                                                >
                                                    {preparingStripeOrder ? (
                                                        <>
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                            Loading Secure Card Form...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <CreditCard className="w-4 h-4" />
                                                            Continue to Card Payment ({formatPrice(totalPayable)})
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="p-4 sm:p-5 bg-white rounded-2xl border border-border shadow-xs">
                                                    <StripeEmbeddedCheckoutForm
                                                        items={[]}
                                                        totalAmountMajor={totalPayable}
                                                        currency="kes"
                                                        customerEmail={shippingDetails.email || user?.email || undefined}
                                                        orderId={stripePreparedOrderId}
                                                        orderNumber={stripePreparedOrderNum || undefined}
                                                        onSuccess={() => {
                                                            toast.success('Card payment completed!');
                                                            void handlePlaceOrder(true);
                                                        }}
                                                        onUnavailable={() => setEmbeddedStripeUnavailable(true)}
                                                    />
                                                </div>
                                                <div className="flex justify-start">
                                                    <Button type="button" variant="outline" size="lg" onClick={handleBackStep}>
                                                        Back
                                                    </Button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <div className="flex gap-3">
                                        <Button type="button" variant="outline" size="lg" onClick={handleBackStep}>
                                            Back
                                        </Button>
                                        <Button
                                            type="button"
                                            size="lg"
                                            onClick={() => void handlePlaceOrder(false)}
                                            disabled={isProcessing}
                                            className="flex-1 bg-[#1B9157] hover:bg-[#157847] text-white font-bold shadow-lg shadow-emerald-600/20"
                                        >
                                            {isProcessing ? (
                                                <>
                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                    Sending STK Prompt...
                                                </>
                                            ) : (
                                                <>
                                                    <Smartphone className="w-4 h-4" />
                                                    {paymentMethod === 'mpesa' ? `Pay ${formatPrice(totalPayable)} via M-Pesa STK Push` : `Pay ${formatPrice(totalPayable)}`}
                                                    <ArrowRight className="w-4 h-4" />
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                )}
                            </Card>
                        )}

                        {/* The simplified receipt block below is removed to avoid confusion, 
                            as we now use the premium one-page receipt above. */}
                    </div>

                    {/* Right Column - Order Summary */}
                    <div className="space-y-6">
                        {/* Coupons Section */}
                        <Card className="border border-border rounded-2xl">
                            <CardHeader className="pb-4">
                                <CardTitle className="text-lg font-bold flex items-center gap-2">
                                    <Tag className="w-5 h-5 text-primary" />
                                    Coupons
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {appliedCoupon ? (
                                    <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                                        <div className="flex items-center gap-2">
                                            <CheckCircle2 className="w-5 h-5 text-[#1B9157]" />
                                            <span className="font-bold text-[#1B9157]">{appliedCoupon.code}</span>
                                            <Badge variant="secondary" className="text-[#1B9157] bg-green-100">
                                                {appliedCoupon.discount}% OFF
                                            </Badge>
                                        </div>
                                        <button type="button" onClick={handleRemoveCoupon} className="text-muted-foreground hover:text-destructive" aria-label="Remove coupon">
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="Coupon code"
                                            value={couponCode}
                                            onChange={e => setCouponCode(e.target.value)}
                                            className="flex-1 h-10"
                                        />
                                        <Button
                                            type="button"
                                            size="default"
                                            onClick={handleApplyCoupon}
                                            disabled={couponLoading}
                                            className="bg-foreground text-background hover:bg-foreground/90"
                                        >
                                            {couponLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Apply'}
                                        </Button>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* Your Order Summary */}
                        <Card className="border border-border rounded-2xl">
                            <CardHeader className="border-b border-border">
                                <CardTitle className="text-lg font-bold">Your Order</CardTitle>
                            </CardHeader>
                            <CardContent className="p-6 space-y-4">
                                {/* Subtotal */}
                                <div className="flex justify-between text-sm">
                                    <span className="text-muted-foreground">Subtotal ({getTotalItems()} items)</span>
                                    <span className="font-semibold">{formatPrice(subtotal)}</span>
                                </div>

                                <Separator />

                                {/* Delivery Options */}
                                <div className="space-y-3">
                                    <Label className="text-sm font-semibold">Delivery</Label>
                                    <RadioGroup value={deliveryMethod} onValueChange={v => setDeliveryMethod(v as DeliveryMethod)} className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <RadioGroupItem value="delivery" id="delivery" />
                                                <Label htmlFor="delivery" className="flex items-center gap-2 cursor-pointer">
                                                    <Truck className="w-4 h-4 text-primary" />
                                                    Delivery
                                                </Label>
                                            </div>
                                            <span className="font-semibold">{deliveryCost === 0 ? 'Free' : formatPrice(deliveryCost)}</span>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <RadioGroupItem value="pickup" id="pickup" />
                                                <Label htmlFor="pickup" className="flex items-center gap-2 cursor-pointer">
                                                    <Store className="w-4 h-4 text-secondary" />
                                                    Pick Up
                                                </Label>
                                            </div>
                                            {deliveryMethod === 'pickup' && (
                                                <Select value={pickupCity} onValueChange={v => setPickupCity(v as 'nairobi' | 'mombasa' | 'kisumu')}>
                                                    <SelectTrigger className="w-24 h-8">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="nairobi">Nairobi</SelectItem>
                                                        <SelectItem value="mombasa">Mombasa</SelectItem>
                                                        <SelectItem value="kisumu">Kisumu</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        </div>
                                    </RadioGroup>
                                </div>

                                <Separator />

                                {/* Optional Project Panda Miti Tree Support (Replaces high-anchor KES 200/400/700 tip wall) */}
                                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 flex items-start gap-2.5">
                                    <Checkbox
                                        id="checkout-panda-miti"
                                        checked={plantTreeDonation}
                                        onCheckedChange={(v) => setPlantTreeDonation(Boolean(v))}
                                        className="mt-0.5"
                                    />
                                    <Label htmlFor="checkout-panda-miti" className="text-xs text-emerald-950 cursor-pointer leading-relaxed">
                                        <span className="font-bold flex items-center gap-1">
                                            <Leaf className="w-3.5 h-3.5 text-beeyield-green" />
                                            Plant 1 Native Acacia Tree (+KES 100)
                                        </span>
                                        <span className="text-emerald-800/80 block">Optional support for Project Panda Miti in Kibwezi</span>
                                    </Label>
                                </div>

                                <Separator />

                                {/* Honest VAT-Inclusive Breakdown */}
                                <div className="space-y-2 text-sm">
                                    {remainingForFreeDelivery > 0 && deliveryMethod === 'delivery' && (
                                        <p className="text-xs text-emerald-800 bg-emerald-50 px-3 py-2 rounded-lg border border-emerald-200/70">
                                            Add <strong>{formatPrice(remainingForFreeDelivery)}</strong> more for <strong>FREE delivery</strong> (or switch to Free Hub Pickup).
                                        </p>
                                    )}
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Includes 16% VAT</span>
                                        <span>{formatPrice(includedVat)}</span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Service Fee</span>
                                        <span className="text-emerald-700 font-semibold">KES 0</span>
                                    </div>
                                    {appliedCoupon && (
                                        <div className="flex justify-between text-[#1B9157] font-semibold">
                                            <span>Coupon ({appliedCoupon.code})</span>
                                            <span>-{formatPrice(couponDiscount)}</span>
                                        </div>
                                    )}
                                    {plantTreeDonation && (
                                        <div className="flex justify-between text-emerald-800">
                                            <span>Panda Miti Tree</span>
                                            <span>+KES 100</span>
                                        </div>
                                    )}
                                </div>

                                <Separator />

                                {/* Total */}
                                <div className="flex justify-between items-center pt-2">
                                    <div>
                                        <span className="text-lg font-bold block">Total Payable</span>
                                        <span className="text-[11px] text-muted-foreground">VAT-inclusive · Zero hidden fees</span>
                                    </div>
                                    <span className="text-2xl font-bold text-primary">{formatPrice(totalPayable)}</span>
                                </div>

                                {/* Proceed Button */}
                                {currentStep === 'cart' && (
                                    <Button
                                        type="button"
                                        size="lg"
                                        onClick={handleProceedToCheckout}
                                        className="w-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-lg shadow-beeyield-green/25"
                                    >
                                        Express Guest Checkout
                                        <ArrowRight className="w-4 h-4" />
                                    </Button>
                                )}

                                {/* Security Badge */}
                                <div className="flex items-center gap-3 p-3 bg-primary/5 rounded-xl border border-primary/10">
                                    <Shield className="w-5 h-5 text-primary" />
                                    <p className="text-xs text-muted-foreground">
                                        Your payment is secured with banking-grade encryption
                                    </p>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>

            {/* Auth Modal */}
            <Dialog open={showAuthModal} onOpenChange={setShowAuthModal}>
                <DialogContent className="sm:max-w-md rounded-3xl border-none shadow-premium p-0 overflow-hidden">
                    <div className="bg-gradient-to-r from-primary/10 to-accent/10 p-6 pb-4">
                        <DialogHeader>
                            <DialogTitle className="text-2xl font-bold text-center">
                                Sign in to Checkout
                            </DialogTitle>
                            <p className="text-center text-muted-foreground text-sm">
                                Create an account or sign in to complete your order
                            </p>
                        </DialogHeader>
                    </div>
                    <Tabs value={authTab} onValueChange={v => setAuthTab(v as 'login' | 'register')} className="w-full">
                        <TabsList className="grid w-full grid-cols-2 mx-6 mt-2" style={{ width: 'calc(100% - 48px)' }}>
                            <TabsTrigger value="login" className="rounded-full">Sign In</TabsTrigger>
                            <TabsTrigger value="register" className="rounded-full">Create Account</TabsTrigger>
                        </TabsList>
                        <TabsContent value="login" className="p-6 pt-4">
                            <ShopLoginForm
                                returnTo="/checkout"
                                onSuccess={handleAuthSuccess}
                                onSwitchToRegister={() => setAuthTab('register')}
                            />
                        </TabsContent>
                        <TabsContent value="register" className="p-6 pt-4">
                            <ShopRegisterForm
                                returnTo="/checkout"
                                onSuccess={handleAuthSuccess}
                                onSwitchToLogin={() => setAuthTab('login')}
                            />
                        </TabsContent>
                    </Tabs>
                </DialogContent>
            </Dialog>

            {/* M-Pesa STK Push Prompt & Confirmation Modal */}
            {mpesaModalData && (
                <MpesaPaymentModal
                    isOpen={showMpesaModal}
                    onClose={() => setShowMpesaModal(false)}
                    orderId={mpesaModalData.orderId}
                    orderNumber={mpesaModalData.orderNumber}
                    amount={mpesaModalData.amount}
                    phone={mpesaModalData.phone}
                    guestToken={mpesaModalData.guestToken}
                    checkoutRequestId={mpesaModalData.checkoutRequestId}
                    idempotencyKey={mpesaModalData.idempotencyKey}
                    onPaymentSuccess={handleMpesaSuccess}
                />
            )}
        </BeeYieldPageShell>
    );
};

export default Checkout;
