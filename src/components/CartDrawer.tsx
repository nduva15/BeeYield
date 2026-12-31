import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useCart } from '@/contexts/CartContext';
import { trackAddToCart, trackBeginCheckout } from '@/lib/analytics';
import { X, Minus, Plus, ShoppingBag, Trash2, ArrowRight, Truck, ShieldCheck, Sparkles } from 'lucide-react';

const FREE_DELIVERY_THRESHOLD = 2500;

const CartDrawer: React.FC = () => {
    const navigate = useNavigate();
    const {
        items,
        isOpen,
        closeCart,
        addToCart,
        removeFromCart,
        updateQuantity,
        getTotalItems,
        getTotalPrice,
        clearCart,
    } = useCart();

    const formatPrice = (price: number) => `KES ${price.toLocaleString()}`;
    const subtotal = getTotalPrice();
    const remainingForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal);
    const progressPct = Math.min(100, Math.round((subtotal / FREE_DELIVERY_THRESHOLD) * 100));

    const handleCheckout = () => {
        trackBeginCheckout({
            value: subtotal,
            itemsCount: getTotalItems(),
            source: 'cart_drawer',
            items: items.map((item) => ({
                item_id: String(item.productId),
                item_name: item.name,
                item_category: item.category,
                item_variant: item.size,
                price: item.price,
                quantity: item.quantity,
            })),
        });
        closeCart();
        navigate('/checkout');
    };

    const handleQuickUpsell500g = () => {
        addToCart({
            productId: 'kibwezi-raw-honey-500g',
            variantId: '500g',
            name: 'Kibwezi Raw Acacia Honey',
            description: 'Cold-extracted <35 °C · HoneyTrace QR verified',
            size: '500g',
            price: 500,
            quantity: 1,
            image: '/images/honey-jar-500g.jpg',
            badge: 'QR Verified',
            category: 'honey',
        });
        trackAddToCart({
            item_id: 'kibwezi-raw-honey-500g',
            item_name: 'Kibwezi Raw Acacia Honey',
            item_category: 'honey',
            item_variant: '500g',
            price: 500,
            quantity: 1,
        }, 'KES');
    };

    const getCategoryEmoji = (category: string) => {
        switch (category) {
            case 'honey':
                return '🍯';

            case 'education':
                return '📚';
            default:
                return '📦';
        }
    };

    if (!isOpen) return null;

    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/70 z-50 select-none touch-manipulation transition-opacity duration-150 opacity-100"
                onClick={closeCart}
                aria-hidden="true"
            />

            {/* Drawer */}
            <aside
                role="dialog"
                aria-modal="true"
                aria-label="Shopping cart"
                className="fixed right-0 top-0 h-full w-full max-w-md bg-background border-l border-border shadow-2xl z-50 animate-in slide-in-from-right duration-200"
            >
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-border bg-gradient-to-r from-primary/10 to-accent/10">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/20 rounded-full">
                            <ShoppingBag className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                            <p className="font-semibold text-lg">Your Cart</p>
                            <p className="text-sm text-muted-foreground">
                                {getTotalItems()} {getTotalItems() === 1 ? 'item' : 'items'}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={closeCart}
                        className="p-2 rounded-full hover:bg-muted transition-colors"
                        aria-label="Close cart"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Cart Content */}
                <div className="flex flex-col h-[calc(100%-80px)]">
                    {items.length === 0 ? (
                        /* Empty State */
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                            <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center mb-4">
                                <ShoppingBag className="h-12 w-12 text-muted-foreground/50" />
                            </div>
                            <p className="font-semibold text-lg mb-2">Your cart is empty</p>
                            <p className="text-muted-foreground mb-6">
                                Discover our premium honey and sustainable products!
                            </p>
                            <Button variant="default" onClick={() => { closeCart(); navigate('/shop'); }}>
                                Continue Shopping
                            </Button>
                        </div>
                    ) : (
                        <>
                            {/* Free Delivery Progress Ladder */}
                            <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-200/80 space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-emerald-950 flex items-center gap-1.5">
                                        <Truck className="h-3.5 w-3.5 text-beeyield-green shrink-0" />
                                        {remainingForFreeDelivery === 0 ? (
                                            'Unlocked: FREE Nationwide Delivery!'
                                        ) : (
                                            <>
                                                Add <strong>{formatPrice(remainingForFreeDelivery)}</strong> more for <strong>FREE delivery</strong>
                                            </>
                                        )}
                                    </span>
                                    <span className="text-[11px] font-bold text-beeyield-green shrink-0">{progressPct}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-emerald-200/70 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-beeyield-green transition-all duration-300"
                                        style={{ width: `${progressPct}%` }}
                                    />
                                </div>
                                <p className="text-[11px] text-emerald-900/80">
                                    Free hub pickup anytime in Nairobi, Mombasa &amp; Kisumu. All prices VAT-inclusive.
                                </p>
                            </div>

                            {/* Items List */}
                            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                                {items.map((item) => (
                                    <div
                                        key={item.id}
                                        className="group flex gap-4 p-4 bg-card rounded-xl border border-border hover:border-primary/30 transition-all duration-200"
                                    >
                                        {/* Product Icon */}
                                        <div className="w-16 h-16 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 overflow-hidden">
                                            {item.image ? (
                                                <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                            ) : (
                                                <span className="text-3xl">{getCategoryEmoji(item.category)}</span>
                                            )}
                                        </div>

                                        {/* Product Info */}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <h4 className="font-medium text-foreground truncate">
                                                        {item.name}
                                                    </h4>
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <Badge variant="secondary" className="text-xs">
                                                            {item.size}
                                                        </Badge>
                                                        {item.badge && (
                                                            <Badge variant="outline" className="text-xs">
                                                                {item.badge}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => removeFromCart(item.id)}
                                                    className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all"
                                                    aria-label="Remove item"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>

                                            <div className="flex items-center justify-between mt-3">
                                                {/* Quantity Controls */}
                                                <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                                                    <button
                                                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                                        className="p-1 rounded hover:bg-background transition-colors"
                                                        aria-label="Decrease quantity"
                                                    >
                                                        <Minus className="h-4 w-4" />
                                                    </button>
                                                    <span className="w-8 text-center font-medium text-sm">
                                                        {item.quantity}
                                                    </span>
                                                    <button
                                                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                                        className="p-1 rounded hover:bg-background transition-colors"
                                                        aria-label="Increase quantity"
                                                    >
                                                        <Plus className="h-4 w-4" />
                                                    </button>
                                                </div>

                                                {/* Price */}
                                                <span className="font-semibold text-primary">
                                                    {formatPrice(item.price * item.quantity)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Footer with Total & Checkout */}
                            <div className="border-t border-border p-4 bg-muted/30">
                                {remainingForFreeDelivery > 0 && remainingForFreeDelivery <= 1500 && (
                                    <div className="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-between gap-2">
                                        <div className="text-xs text-amber-950">
                                            <span className="font-bold flex items-center gap-1">
                                                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                                                Add a 500g Raw Honey jar
                                            </span>
                                            <span className="text-[11px] text-amber-800">KES 500 · Gets you closer to free delivery</span>
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleQuickUpsell500g}
                                            className="h-8 text-xs font-bold border-amber-300 bg-white hover:bg-amber-100 text-amber-950 shrink-0"
                                        >
                                            + Add
                                        </Button>
                                    </div>
                                )}

                                {/* Subtotal */}
                                <div className="flex items-center justify-between mb-1.5 text-sm">
                                    <span className="text-muted-foreground">Subtotal (VAT inclusive)</span>
                                    <span className="font-medium">{formatPrice(subtotal)}</span>
                                </div>
                                <div className="flex items-center justify-between mb-3 pb-3 border-b border-border text-sm">
                                    <span className="text-muted-foreground">Delivery / Pickup</span>
                                    <span className="text-xs font-medium text-emerald-700">
                                        {remainingForFreeDelivery === 0 ? 'Free Delivery' : 'Free Hub Pickup · KES 250–350 Delivery'}
                                    </span>
                                </div>

                                {/* Total */}
                                <div className="flex items-center justify-between mb-3">
                                    <span className="font-semibold text-base">Estimated Total</span>
                                    <span className="font-bold text-xl text-primary">
                                        {formatPrice(subtotal)}
                                    </span>
                                </div>

                                {/* Checkout Button */}
                                <Button
                                    className="w-full h-12 text-base font-bold gap-2 bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-md"
                                    onClick={handleCheckout}
                                >
                                    Express Checkout · M-Pesa / Card
                                    <ArrowRight className="h-5 w-5" />
                                </Button>
                                <p className="mt-2 text-[11px] text-center text-muted-foreground flex items-center justify-center gap-1">
                                    <ShieldCheck className="h-3.5 w-3.5 text-beeyield-green shrink-0" />
                                    No account required · Instant M-Pesa STK Push · HoneyTrace QR on every jar
                                </p>

                                {/* Continue Shopping & Clear Cart */}
                                <div className="grid grid-cols-2 gap-2 mt-2">
                                    <Button
                                        variant="ghost"
                                        className="w-full"
                                        onClick={() => { closeCart(); navigate('/shop'); }}
                                    >
                                        Continue Shopping
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        className="w-full text-muted-foreground hover:text-destructive hover:bg-destructive/5 font-medium flex gap-2 items-center"
                                        onClick={() => {
                                            if (window.confirm('Clear all items from your cart?')) {
                                                clearCart();
                                            }
                                        }}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                        Clear Cart
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </aside>
        </>
    );
};

export default CartDrawer;
