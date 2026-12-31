import { useState, useTransition, useCallback, useMemo, useRef, useEffect, memo } from "react";
import { deferAfterPaint } from "@/lib/yieldToMain";
import { Link, useNavigate } from "react-router-dom";
import {
  trackAddToCart,
  trackBeginCheckout,
  trackViewItem,
  trackViewItemList,
} from "@/lib/analytics";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { useCart } from "@/contexts/CartContext";
import { useWishlist } from "@/contexts/WishlistContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import {
  ShoppingCart,
  Star,
  Heart,
  ShieldCheck,
  ShoppingBag,
  User,
  Cpu,
  Container,
  BookOpen,
  QrCode,
  ArrowRight,
  CheckCircle2,
  Check,
  AlertCircle,
  RefreshCw,
  MapPin,
  Loader2,
  ExternalLink,
  Minus,
  Plus,
  Leaf,
  CreditCard,
  Droplets,
  HeartHandshake,
  ThermometerSnowflake,
} from "lucide-react";
import { toast } from "sonner";
import { BrandedProductImage } from "@/components/BrandedProductImage";
import { getProduct, getProducts, type Product } from "@/services/shopService";
import { traceBatch, type TraceResponse } from "@/services/traceabilityService";

interface ProductCardProps {
  product: Product;
  selectedSize: string;
  onSizeChange: (productId: string, size: string) => void;
  onAddToCart: (product: Product, size: string) => void;
  onToggleWishlist: (product: Product, size: string) => void;
  onSelectProduct: (product: Product) => void;
  isWishlisted: boolean;
  formatPrice: (price: number) => string;
  renderStars: (rating: number, count: number) => React.ReactNode;
}

const ProductCard = memo(({
  product,
  selectedSize,
  onSizeChange,
  onAddToCart,
  onToggleWishlist,
  onSelectProduct,
  isWishlisted,
  formatPrice,
  renderStars,
}: ProductCardProps) => {
  const currentSize = selectedSize || (product.variants && product.variants.length > 0 ? product.variants[0].size : "");

  const { variant, image, inStock, currentPrice } = useMemo(() => {
    const vIndex = product.variants ? product.variants.findIndex((v) => v.size === currentSize) : -1;
    const v = vIndex !== -1 ? product.variants[vIndex] : product.variants?.[0] || null;
    const img = (vIndex !== -1 && product.images && product.images[vIndex + 1])
      ? product.images[vIndex + 1]
      : (product.images && product.images[0]) || "/placeholder.svg";
    const qty = v?.stock_quantity ?? 0;
    const stock = !!v && v.is_available && qty > 0;
    const price = v?.price_kes ?? product.variants?.[0]?.price_kes ?? 0;
    return { variant: v, image: img, inStock: stock, currentPrice: price };
  }, [product, currentSize]);

  return (
    <Card
      key={product.id}
      role="button"
      tabIndex={0}
      onClick={() => onSelectProduct(product)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectProduct(product);
        }
      }}
      className={cn(
        "group relative overflow-hidden border-none transition-colors duration-300 shadow-premium hover:shadow-glow hover:shadow-primary/5 rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [contain:layout_style]",
        "bg-card hover:bg-[#F9F7F2]"
      )}
    >
      <div className="relative">
        <BrandedProductImage
          src={image}
          alt={product.name}
          category={product.category}
          badge={product.badge}
          className={cn(
            "aspect-square m-2 rounded-2xl transition-transform duration-500 group-hover:scale-105",
            "bg-muted"
          )}
        />

        <div className="absolute top-8 right-8 z-30">
          <Badge className="bg-[#FFF9F0]/95 text-primary border-primary/20 shadow-sm hover:bg-[#FFF9F0] transition-colors flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold text-xs tracking-wider">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Quality
          </Badge>
        </div>

        {!inStock && (
          <div className="absolute bottom-8 right-8 z-30">
            <Badge className="shadow-sm font-bold text-xs tracking-wider px-3 py-1.5 rounded-full border bg-rose-50/95 text-rose-700 border-rose-200">
              Out of stock
            </Badge>
          </div>
        )}
      </div>

      <button
        type="button"
        aria-label="Add to wishlist"
        onClick={(e) => {
          e.stopPropagation();
          onToggleWishlist(product, currentSize);
        }}
        className={`absolute top-6 left-6 z-30 p-2.5 rounded-full shadow-sm transition-all duration-300 hover:scale-110 active:scale-95 ${
          isWishlisted
            ? "bg-primary text-primary-foreground shadow-primary/25"
            : "bg-[#FFF9F0] text-muted-foreground hover:bg-primary hover:text-primary-foreground shadow-sm border border-border/10"
        }`}
      >
        <Heart className={`h-5 w-5 ${isWishlisted ? "fill-current" : ""}`} />
      </button>

      <CardContent className="p-5 sm:p-6 pt-4">
        <div className="flex justify-between items-start mb-2">
          {renderStars(product.rating, product.review_count)}
        </div>

        <h3 className="text-xl sm:text-2xl font-bold text-foreground mb-2 group-hover:text-primary transition-colors line-clamp-1 flex items-center gap-2">
          {product.name}
        </h3>
        <p className="text-sm text-muted-foreground font-medium mb-3 line-clamp-2 leading-relaxed min-h-[2.5rem]">
          {product.description}
        </p>


        <div className="space-y-4">
          {!product.variants || product.variants.length === 0 ? (
            <div className="h-12 flex items-center px-4 bg-muted/30 rounded-xl">
              <span className="text-xs font-bold text-muted-foreground">No variants available</span>
            </div>
          ) : product.variants.length > 1 ? (
            <div onClick={(e) => e.stopPropagation()}>
            <Select
              value={currentSize}
              onValueChange={(value) => onSizeChange(product.id, value)}
            >
              <SelectTrigger
                type="button"
                className="w-full h-12 bg-muted/30 border-none rounded-xl font-bold text-xs"
                aria-label={`Select edition for ${product.name}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-none shadow-glow" position="popper" sideOffset={6}>
                {product.variants.map((v) => (
                  <SelectItem
                    key={v.id}
                    value={v.size}
                    className="font-bold text-xs focus:bg-primary focus:text-primary-foreground"
                  >
                    {v.size} · {formatPrice(v.price_kes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>
          ) : (
            <div className="h-12 flex items-center px-4 bg-muted/30 rounded-xl">
              <span className="text-xs font-bold text-muted-foreground mr-2">Edition:</span>
              <span className="text-xs font-bold">{product.variants[0]?.size}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <p className="text-xs font-bold text-muted-foreground mb-0.5">Price</p>
              <p className="text-2xl font-bold text-foreground">
                {formatPrice(currentPrice)}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                size="default"
                className={cn(
                  "w-full transition-all duration-300 shadow-md",
                  !inStock
                    ? "bg-[#F9F7F2] text-slate-400 border border-slate-200 cursor-not-allowed shadow-none hover:bg-[#F9F7F2]"
                    : "bg-beeyield-green text-white hover:bg-beeyield-green-dark shadow-beeyield-green/20"
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToCart(product, currentSize);
                }}
                disabled={!inStock}
              >
                {!inStock ? (
                  <>
                    <ShoppingBag className="h-4 w-4 opacity-50" />
                    <span>Sold Out</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="h-4 w-4" />
                    <span>Add to Cart</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectProduct(product);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-[11px] transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>View Details &amp; Verify Product</span>
          </button>
        </div>
      </CardContent>
    </Card>
  );
});

ProductCard.displayName = "ProductCard";

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "Is BeeYield honey 100% pure, raw Kenyan honey?",
    answer:
      "Yes. BeeYield sells 100% pure, raw, unheated single-origin honey harvested in Kibwezi and Makueni County, Kenya. Every batch is cold-extracted below 35 °C with natural moisture verified below 18% and zero added sugar, syrup, or artificial dilution.",
  },
  {
    question: "How do I verify my jar of honey with HoneyTrace QR?",
    answer:
      "Every sealed BeeYield honey jar carries a unique QR batch code. Scan the code or enter it on our HoneyTrace Traceability page (/traceability) to view the hive origin, floral source, harvest date, moisture reading, and 50/50 bee-first reserve record. No app download is required.",
  },
  {
    question: "What payment methods does the BeeYield Shop accept?",
    answer:
      "The BeeYield Official Store accepts M-Pesa and credit cards in KES (with USD supported as listed). Select your jar size or product edition and complete checkout directly online.",
  },
  {
    question: "What else can I buy besides traceable honey?",
    answer:
      "Alongside traceable honey jars, the BeeYield Shop includes Sensors & Tech (in-hive monitoring equipment and precision hardware) and Bee Academy (educational beekeeping resources).",
  },
  {
    question: "Can I verify a product batch code before buying it?",
    answer:
      "Yes. Click any product card in the shop to open its detail view, then select Verify Product. For traceable honey jars, BeeYield queries the live traceability ledger so you can confirm the apiary, hive code, and harvest record before checkout.",
  },
  {
    question: "How does BeeYield manage seasonal harvest availability?",
    answer:
      "Every honey batch is harvested seasonally under our 50/50 bee-first rule. Available jar sizes and editions can be added directly to your cart, and any temporarily sold-out edition is clearly marked.",
  },
  {
    question: "Are bulk or corporate gift honey orders available?",
    answer:
      "Yes. Businesses, hotels, and gift buyers can order multiple jars or contact BeeYield for branded harvest runs tied to specific Kibwezi apiary batches and QR-verified origin certificates.",
  },
  {
    question: "How should I store raw BeeYield honey after delivery?",
    answer:
      "Keep the jar tightly sealed at room temperature away from direct sunlight and moisture. Properly sealed raw honey with moisture below 18% stays fresh naturally without refrigeration.",
  },
];

const SHOP_TRUST_BADGES = [
  {
    icon: ThermometerSnowflake,
    title: "<35 °C Cold-Extracted",
    subtitle: "Unheated, unfiltered raw Kenyan honey",
  },
  {
    icon: Droplets,
    title: "<18% Moisture (16.8% Avg)",
    subtitle: "Export Grade A · 100% synthetic-miticide-free",
  },
  {
    icon: HeartHandshake,
    title: "50/50 Bees Eat First",
    subtitle: "Half of honey left in hive for colony health",
  },
  {
    icon: QrCode,
    title: "HoneyTrace QR + M-Pesa/Card",
    subtitle: "843.0 kg / 423 batches traced · KES checkout",
  },
];

const CANONICAL_HONEY_SCHEMA_PRODUCTS = [
  {
    name: "BeeYield Pure Acacia Honey — 250g",
    sku: "beeyield-acacia-250g",
    price: 250,
    image: "https://www.beeyield.com/images/products/beeyield_honey_250g.png",
    description:
      "250g jar of 100% pure raw Kibwezi honey, cold-extracted below 35 °C with <18% moisture and HoneyTrace QR batch verification.",
  },
  {
    name: "BeeYield Pure Acacia Honey — 500g",
    sku: "beeyield-acacia-500g",
    price: 500,
    image: "https://www.beeyield.com/images/products/beeyield_honey_500g.png",
    description:
      "500g jar of 100% pure raw Kibwezi honey, cold-extracted below 35 °C with <18% moisture and HoneyTrace QR batch verification.",
  },
  {
    name: "BeeYield Pure Acacia Honey — 1kg",
    sku: "beeyield-acacia-1kg",
    price: 1000,
    image: "https://www.beeyield.com/images/products/beeyield_honey_1kg.png",
    description:
      "1kg jar of 100% pure raw Kibwezi honey, cold-extracted below 35 °C with <18% moisture and HoneyTrace QR batch verification.",
  },
];

const SHOP_BREADCRUMBS = [
  { name: "Home", path: "/" },
  { name: "Traceable Honey", path: "/honey" },
  { name: "Shop", path: "/shop" },
];

const SHOP_CATEGORIES = [
  { id: "honey", label: "Traceable Honey", Icon: Container },
  { id: "hardware", label: "Sensors & Tech", Icon: Cpu },
  { id: "education", label: "Bee Academy", Icon: BookOpen },
] as const;

interface ShopCatalogSectionProps {
  liveProducts: Product[];
  isLoadingProducts: boolean;
  isProductsError: boolean;
  productsError: unknown;
  refetchProducts: () => Promise<unknown>;
  selectedSizes: Record<string, string>;
  onSizeChange: (productId: string, size: string) => void;
  onAddToCart: (product: Product, size: string) => void;
  onToggleWishlist: (product: Product, size: string) => void;
  onSelectProduct: (product: Product) => void;
  isInWishlist: (productId: string) => boolean;
  formatPrice: (price: number) => string;
  renderStars: (rating: number, count: number) => React.ReactNode;
}

/**
 * Isolated catalog section so switching category tabs only updates the tab pills
 * immediately (< 2 ms) and defers the heavier product grid swap past the current
 * paint frame via `deferAfterPaint` + `useTransition`, avoiding INP blocking and
 * preventing unnecessary re-renders of `<SEO>`, FAQs, and surrounding page sections.
 */
const ShopCatalogSection = memo(({
  liveProducts,
  isLoadingProducts,
  isProductsError,
  productsError,
  refetchProducts,
  selectedSizes,
  onSizeChange,
  onAddToCart,
  onToggleWishlist,
  onSelectProduct,
  isInWishlist,
  formatPrice,
  renderStars,
}: ShopCatalogSectionProps) => {
  const [activeCategory, setActiveCategory] = useState<string>("honey");
  const [renderedCategory, setRenderedCategory] = useState<string>("honey");
  const [, startCategoryTransition] = useTransition();
  const cancelDeferredRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelDeferredRef.current?.();
      cancelDeferredRef.current = null;
    };
  }, []);

  const handleSelectCategory = useCallback((categoryId: string) => {
    setActiveCategory(categoryId);
    cancelDeferredRef.current?.();
    cancelDeferredRef.current = deferAfterPaint(() => {
      cancelDeferredRef.current = null;
      startCategoryTransition(() => {
        setRenderedCategory(categoryId);
      });
    });
  }, []);

  const productsByCategory = useMemo(() => {
    const grouped: Record<string, Product[]> = {};
    for (const product of liveProducts) {
      const key = (product.category || "").toLowerCase();
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(product);
    }
    return grouped;
  }, [liveProducts]);

  const visibleProducts = productsByCategory[renderedCategory.toLowerCase()] ?? [];

  return (
    <>
      {/* Category Tabs */}
      <div className="flex items-center gap-4 mb-12 overflow-x-auto pb-4 scrollbar-hide">
        {SHOP_CATEGORIES.map(({ id, label, Icon }) => {
          const isActive = activeCategory === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleSelectCategory(id)}
              className={cn(
                "flex items-center gap-2 px-6 py-3 rounded-2xl font-bold text-xs transition-colors duration-200 border whitespace-nowrap",
                isActive
                  ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20"
                  : "bg-card text-muted-foreground border-border/50 hover:bg-muted/50"
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      {isLoadingProducts ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8" aria-label="Loading products">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx} className="overflow-hidden border-none rounded-2xl bg-card shadow-premium">
              <div className="aspect-square m-2 rounded-2xl bg-muted animate-pulse" />
              <CardContent className="p-8 pt-4 space-y-4">
                <div className="h-4 w-24 rounded bg-muted animate-pulse" />
                <div className="h-6 w-3/4 rounded bg-muted animate-pulse" />
                <div className="h-10 w-full rounded bg-muted animate-pulse" />
                <div className="h-12 w-full rounded-xl bg-muted animate-pulse" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : isProductsError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-6 sm:p-10 text-center max-w-xl mx-auto space-y-4">
          <AlertCircle className="h-10 w-10 text-rose-600 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-foreground">Unable to load products</h2>
            <p className="text-sm text-muted-foreground">
              {(productsError as Error)?.message || "We could not reach the store catalog. Please check your connection and try again."}
            </p>
          </div>
          <Button
            type="button"
            onClick={() => void refetchProducts()}
            className="rounded-xl gap-2 font-bold"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="rounded-2xl border border-border/60 bg-card p-12 text-center max-w-lg mx-auto space-y-3">
          <ShoppingBag className="h-10 w-10 text-muted-foreground/50 mx-auto" />
          <h2 className="text-xl font-bold text-foreground">No products in this category yet</h2>
          <p className="text-sm text-muted-foreground">
            Check back soon or explore another category tab above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              selectedSize={selectedSizes[product.id] || (product.variants && product.variants.length > 0 ? product.variants[0].size : "")}
              onSizeChange={onSizeChange}
              onAddToCart={onAddToCart}
              onToggleWishlist={onToggleWishlist}
              onSelectProduct={onSelectProduct}
              isWishlisted={isInWishlist(product.id)}
              formatPrice={formatPrice}
              renderStars={renderStars}
            />
          ))}
        </div>
      )}
    </>
  );
});

ShopCatalogSection.displayName = "ShopCatalogSection";

const Shop = () => {
  const navigate = useNavigate();
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalQuantity, setModalQuantity] = useState<number>(1);
  const [verifyingProduct, setVerifyingProduct] = useState<boolean>(false);
  const [verifiedTrace, setVerifiedTrace] = useState<TraceResponse | null>(null);
  const [verifiedCatalogOnly, setVerifiedCatalogOnly] = useState<boolean>(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const { addToCart, toggleCart, getTotalItems, getTotalPrice } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();

  const {
    data: liveProducts = [],
    isLoading: isLoadingProducts,
    isError: isProductsError,
    error: productsError,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["products"],
    queryFn: () => getProducts(),
    staleTime: 1000 * 60 * 5,
  });

  const totalItems = getTotalItems();
  const totalPrice = getTotalPrice();

  const viewListTrackedRef = useRef(false);
  useEffect(() => {
    if (viewListTrackedRef.current || !liveProducts || liveProducts.length === 0) return;
    viewListTrackedRef.current = true;
    trackViewItemList({
      listId: "shop_catalog",
      listName: "BeeYield Official Store",
      items: liveProducts.slice(0, 12).map((p) => {
        const firstVar = p.variants?.[0];
        return {
          item_id: String(p.id),
          item_name: p.name,
          item_category: p.category,
          item_variant: firstVar?.size,
          price: firstVar?.price_kes || 0,
          quantity: 1,
        };
      }),
    });
  }, [liveProducts]);

  const handleOpenProduct = useCallback((product: Product) => {
    setSelectedProduct(product);
    setModalQuantity(1);
    setVerifiedTrace(null);
    setVerifiedCatalogOnly(false);
    setVerifyError(null);
    setVerifyingProduct(false);
    const activeSize = selectedSizes[product.id] || product.variants?.[0]?.size || "";
    const activeVar = product.variants?.find((v) => v.size === activeSize) || product.variants?.[0];
    trackViewItem({
      item_id: String(product.id),
      item_name: product.name,
      item_category: product.category,
      item_variant: activeVar?.size,
      price: activeVar?.price_kes || 0,
      quantity: 1,
    }, "KES");
  }, [selectedSizes]);

  const handleCloseProduct = useCallback(() => {
    setSelectedProduct(null);
    setVerifiedTrace(null);
    setVerifiedCatalogOnly(false);
    setVerifyError(null);
    setVerifyingProduct(false);
  }, []);

  const handleVerifySelectedProduct = useCallback(async () => {
    if (!selectedProduct) return;
    setVerifyingProduct(true);
    setVerifyError(null);
    setVerifiedTrace(null);
    setVerifiedCatalogOnly(false);

    try {
      const activeSize =
        selectedSizes[selectedProduct.id] ||
        selectedProduct.variants?.[0]?.size ||
        "";
      const activeVar = selectedProduct.variants?.find((v) => v.size === activeSize);
      const lookupCode = selectedProduct.batch_code || activeVar?.batch_code;

      if (lookupCode) {
        const result = await traceBatch(lookupCode);
        if (result && result.verified) {
          setVerifiedTrace(result);
          toast.success(`Batch ${result.batch_code} verified authentic`);
          return;
        }
        const msg = `Batch code "${lookupCode}" could not be verified on the live traceability ledger.`;
        setVerifyError(msg);
        toast.error(msg);
        return;
      }

      const liveRecord = await getProduct(selectedProduct.id);
      if (liveRecord && liveRecord.is_active) {
        setVerifiedCatalogOnly(true);
        toast.success(`${selectedProduct.name} verified in live BeeYield catalog`);
        return;
      }

      const msg = "Product authenticity could not be confirmed with the live catalog right now.";
      setVerifyError(msg);
      toast.error(msg);
    } catch (err: any) {
      const msg = err?.message || "Verification check failed. Please check your connection and try again.";
      setVerifyError(msg);
      toast.error(msg);
    } finally {
      setVerifyingProduct(false);
    }
  }, [selectedProduct, selectedSizes]);

  const handleSizeChange = useCallback((productId: string, size: string) => {
    // Scope selection strictly per-product so one honey card never mutates another
    startTransition(() => {
      setSelectedSizes((prev) => ({ ...prev, [productId]: size }));
    });
  }, []);

  const handleAddToCart = useCallback((product: Product, chosenSize: string, quantity = 1) => {
    const selectedSize = chosenSize || (product.variants && product.variants.length > 0 ? product.variants[0].size : "");
    const variant = product.variants && product.variants.length > 0
      ? (product.variants.find((v) => v.size === selectedSize) || product.variants[0])
      : null;

    if (!variant || !variant.is_available || variant.stock_quantity <= 0) {
      toast.error("This product is currently out of stock");
      return false;
    }

    const variantIndex = variant ? product.variants.indexOf(variant) : -1;
    const image = (variantIndex !== -1 && product.images && product.images[variantIndex + 1])
      ? product.images[variantIndex + 1]
      : (product.images && product.images[0]) || "/placeholder.svg";

    addToCart({
      productId: product.id,
      variantId: variant.id,
      name: product.name,
      description: product.description,
      size: selectedSize,
      price: variant.price_kes,
      quantity,
      category: product.category,
      badge: product.badge,
      image: image
    });

    trackAddToCart({
      item_id: String(product.id),
      item_name: product.name,
      item_category: product.category,
      item_variant: selectedSize,
      price: variant.price_kes,
      quantity,
    }, "KES");

    return true;
  }, [addToCart]);

  const handleBuyNow = useCallback((product: Product, chosenSize: string, quantity = 1) => {
    const added = handleAddToCart(product, chosenSize, quantity);
    if (added) {
      const selectedSize = chosenSize || (product.variants && product.variants.length > 0 ? product.variants[0].size : "");
      const variant = product.variants?.find((v) => v.size === selectedSize) || product.variants?.[0];
      trackBeginCheckout({
        value: (variant?.price_kes || 0) * quantity,
        itemsCount: quantity,
        source: "shop_buy_now",
      });
      handleCloseProduct();
      navigate("/checkout");
    }
  }, [handleAddToCart, handleCloseProduct, navigate]);

  const handleToggleWishlist = useCallback((product: Product, chosenSize: string) => {
    const selectedSize = chosenSize || (product.variants && product.variants.length > 0 ? product.variants[0].size : "");
    const variantIndex = product.variants ? product.variants.findIndex((v) => v.size === selectedSize) : -1;
    const variant = variantIndex !== -1 ? product.variants[variantIndex] : (product.variants?.[0] || null);

    const image = (variantIndex !== -1 && product.images && product.images[variantIndex + 1])
      ? product.images[variantIndex + 1]
      : (product.images && product.images[0]) || "/placeholder.svg";

    toggleWishlist({
      id: product.id,
      name: product.name,
      description: product.description,
      price: variant?.price_kes || 0,
      image: image,
      category: product.category,
      badge: product.badge,
      inStock: product.variants ? product.variants.some((v) => v.stock_quantity > 0 && v.is_available) : false
    });
  }, [toggleWishlist]);

  const formatPrice = useCallback((price: number) => {
    return `KES ${price.toLocaleString()}`;
  }, []);

  const renderStars = useCallback((rating: number, count: number) => {
    if (!rating || rating <= 0) {
      return null;
    }
    return (
      <div className="flex items-center gap-1">
        <div className="flex items-center">
          {[...Array(5)].map((_, i) => (
            <Star
              key={i}
              className={`h-3 w-3 ${i < Math.floor(rating) ? "fill-primary text-primary" : "text-muted-foreground/30"}`}
            />
          ))}
        </div>
        <span className="text-xs text-muted-foreground font-medium ml-1">
          {rating.toFixed(1)}{count > 0 ? ` (${count})` : ""}
        </span>
      </div>
    );
  }, []);

  const shopSchema = useMemo(() => {
    const toAbsImage = (img?: string) => {
      if (!img) return "https://www.beeyield.com/images/products/beeyield_honey_500g.png";
      if (img.startsWith("http://") || img.startsWith("https://")) return img;
      return `https://www.beeyield.com${img.startsWith("/") ? img : `/${img}`}`;
    };

    const liveItems = liveProducts
      .filter((p) => p.is_active)
      .map((p) => {
        const pricedVariants = (p.variants || []).filter(
          (v) => typeof v.price_kes === "number" && v.price_kes > 0
        );
        if (pricedVariants.length === 0) return null;
        const prices = pricedVariants.map((v) => v.price_kes);
        const anyInStock = pricedVariants.some((v) => v.is_available && v.stock_quantity > 0);
        const availability = anyInStock
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock";
        const offers =
          pricedVariants.length === 1
            ? {
                "@type": "Offer",
                url: "https://www.beeyield.com/shop",
                priceCurrency: "KES",
                price: prices[0],
                availability,
              }
            : {
                "@type": "AggregateOffer",
                url: "https://www.beeyield.com/shop",
                priceCurrency: "KES",
                lowPrice: Math.min(...prices),
                highPrice: Math.max(...prices),
                offerCount: pricedVariants.length,
                availability,
              };

        return {
          "@type": "Product",
          name: p.name,
          description: p.description,
          sku: `BY-${p.id.toUpperCase()}`,
          image: toAbsImage(p.images?.[0]),
          brand: { "@type": "Brand", name: "BeeYield" },
          offers,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const catalogProducts =
      liveItems.length > 0
        ? liveItems
        : CANONICAL_HONEY_SCHEMA_PRODUCTS.map((item) => ({
            "@type": "Product",
            name: item.name,
            description: item.description,
            sku: item.sku,
            image: item.image,
            brand: { "@type": "Brand", name: "BeeYield" },
            offers: {
              "@type": "Offer",
              url: "https://www.beeyield.com/shop",
              priceCurrency: "KES",
              price: item.price,
              availability: "https://schema.org/InStock",
            },
          }));

    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Store",
          "@id": "https://www.beeyield.com/shop#store",
          name: "BeeYield Official Store",
          description:
            "Pure traceable Kenyan raw honey cold-extracted below 35 °C, in-hive monitoring equipment, and Bee Academy resources.",
          url: "https://www.beeyield.com/shop",
          image: "https://www.beeyield.com/images/products/beeyield_honey_500g.png",
          telephone: "+254 742 004 187",
          email: "info@beeyield.com",
          priceRange: "KES 250 - KES 1,000+",
          currenciesAccepted: "KES, USD",
          paymentAccepted: "M-Pesa, Credit Card",
          address: {
            "@type": "PostalAddress",
            streetAddress: "Kibwezi Farm",
            addressLocality: "Kibwezi",
            addressRegion: "Makueni County",
            addressCountry: "KE",
          },
        },
        {
          "@type": "ItemList",
          "@id": "https://www.beeyield.com/shop#catalog",
          name: "BeeYield Official Store Catalog",
          numberOfItems: catalogProducts.length,
          itemListElement: catalogProducts.map((product, index) => ({
            "@type": "ListItem",
            position: index + 1,
            item: product,
          })),
        },
      ],
    };
  }, [liveProducts]);

  return (
    <BeeYieldPageShell className="bg-background overflow-x-clip">
      <SEO
        title="Traceable Kenyan Honey Shop"
        description="Shop BeeYield, your partner in pollination: traceable honey benefits, QR-verified Kenyan honey traceability, <18% moisture raw honey & IoT sensors."
        keywords="Kenyan honey traceability, traceable honey benefits, buy pure raw Kenyan honey, HoneyTrace QR, KEBS KS EAS 36:2020 honey, Kibwezi raw honey, shop pure honey, apiary, bees, protecting bees, in hive pollination, in land pollination, precision pollination, hives per acre model, BeeYield shop, Kenya raw honey"
        url="/shop"
        modifiedTime="2026-12-21"
        image="/images/products/beeyield_honey_500g.png"
        faqs={PAGE_FAQS}
        breadcrumbs={SHOP_BREADCRUMBS}
        schema={shopSchema}
      />
      {/* Shop */}
      <section className="container mx-auto px-4 py-10">
        {/* Transparent VAT-Inclusive & Guest M-Pesa Promise Bar */}
        <div className="mb-6 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-950">
          <span className="font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-beeyield-green shrink-0" />
            VAT-Inclusive Retail Pricing · Guest M-Pesa Checkout (No Account Needed)
          </span>
          <span className="text-emerald-800 font-medium">
            Free Hub Pickup (Nairobi, Mombasa, Kisumu) · Free Delivery on Orders KES 2,500+
          </span>
        </div>
        <Breadcrumbs
          items={SHOP_BREADCRUMBS}
          className="mb-4"
        />
        <div className="flex items-end justify-between gap-6 flex-wrap mb-8">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-muted-foreground">BeeYield Shop</p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground">
              Traceable <span className="text-amber-700">Honey</span>
            </h1>
            <p
              data-aeo-summary="true"
              className="text-sm sm:text-base text-muted-foreground max-w-2xl leading-relaxed"
            >
              Discover the real <strong>traceable honey benefits</strong> of 100% pure raw Kenyan
              honey from Kibwezi and Makueni County—backed by jar-level{" "}
              <strong>Kenyan honey traceability</strong> (HoneyTrace QR), cold-extraction below
              35 °C, moisture verified under 18% (16.8% 2026 avg), our 50/50 bee-first rule, and
              M-Pesa or card checkout—plus precision hive sensors and Bee Academy resources.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
            <Button
              variant="outline"
              size="default"
              className="h-11 w-full sm:w-auto border-amber-400/50 bg-[#F4D03F]/20 hover:bg-[#F4D03F] text-[#17210d] shadow-sm"
              asChild
            >
              <Link to="/traceability">
                <QrCode className="h-4 w-4" />
                <span>Verify Jar</span>
              </Link>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={toggleCart}
              className="h-11 w-full sm:w-auto border-border/60 bg-card hover:bg-muted/50 text-foreground relative"
              aria-label="Open shopping cart"
            >
              <ShoppingBag className="h-4 w-4 text-primary" />
              <span>Cart</span>
              {totalItems > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-br from-beeyield-orange to-beeyield-gold text-[#17210d] text-[11px] font-bold">
                  {totalItems}
                </span>
              )}
            </Button>

            <Button
              type="button"
              size="default"
              onClick={() => {
                trackBeginCheckout({ value: totalPrice, itemsCount: totalItems, source: "shop_header" });
                navigate("/checkout");
              }}
              className="h-11 w-full sm:w-auto shadow-md shadow-beeyield-green/20"
            >
              <CreditCard className="h-4 w-4" />
              <span>{totalItems > 0 ? `Checkout (${totalItems})` : "Checkout"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={() => navigate("/my-account")}
              className="h-11 w-full sm:w-auto border-border/50 bg-card hover:bg-muted/50 text-foreground"
            >
              <User className="h-4 w-4 text-primary" />
              <span>My Account</span>
            </Button>
          </div>
        </div>

        {/* 4-Badge Purity & Payment Trust Strip */}
        <div
          aria-label="Purity and payment guarantees"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-8"
        >
          {SHOP_TRUST_BADGES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-[#FFF9F0] px-4 py-3.5 shadow-xs"
              >
                <div className="h-9 w-9 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-foreground leading-snug">
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                    {item.subtitle}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <h2 className="sr-only">BeeYield Product Catalog</h2>

        <ShopCatalogSection
          liveProducts={liveProducts}
          isLoadingProducts={isLoadingProducts}
          isProductsError={isProductsError}
          productsError={productsError}
          refetchProducts={refetchProducts}
          selectedSizes={selectedSizes}
          onSizeChange={handleSizeChange}
          onAddToCart={handleAddToCart}
          onToggleWishlist={handleToggleWishlist}
          onSelectProduct={handleOpenProduct}
          isInWishlist={isInWishlist}
          formatPrice={formatPrice}
          renderStars={renderStars}
        />
      </section>

      {/* Product Detail & Pre-Purchase Verification Modal */}
      {(() => {
        if (!selectedProduct) return null;
        const modalSize =
          selectedSizes[selectedProduct.id] ||
          (selectedProduct.variants && selectedProduct.variants.length > 0
            ? selectedProduct.variants[0].size
            : "");
        const vIndex = selectedProduct.variants
          ? selectedProduct.variants.findIndex((v) => v.size === modalSize)
          : -1;
        const activeVariant =
          vIndex !== -1 ? selectedProduct.variants[vIndex] : selectedProduct.variants?.[0] || null;
        const modalImage =
          vIndex !== -1 && selectedProduct.images && selectedProduct.images[vIndex + 1]
            ? selectedProduct.images[vIndex + 1]
            : (selectedProduct.images && selectedProduct.images[0]) || "/placeholder.svg";
        const modalInStock =
          !!activeVariant && activeVariant.is_available && (activeVariant.stock_quantity ?? 0) > 0;
        const unitPrice = activeVariant?.price_kes ?? selectedProduct.variants?.[0]?.price_kes ?? 0;
        const modalWishlisted = isInWishlist(selectedProduct.id);
        const verifyBatchCode = selectedProduct.batch_code;
        const variantBatchCode = activeVariant?.batch_code;

        return (
          <Dialog open={!!selectedProduct} onOpenChange={(open) => !open && handleCloseProduct()}>
            <DialogContent className="max-w-4xl w-[calc(100%-1.5rem)] max-h-[90vh] overflow-y-auto p-0 rounded-2xl border border-border/60 shadow-2xl">
              <div className="grid md:grid-cols-12 gap-0">
                {/* Left Column: Product Image & Badges */}
                <div className="md:col-span-5 bg-muted/30 p-5 sm:p-6 flex flex-col justify-between gap-4 relative">
                  <div className="relative">
                    <BrandedProductImage
                      src={modalImage}
                      alt={selectedProduct.name}
                      category={selectedProduct.category}
                      badge={selectedProduct.badge}
                      className="aspect-square rounded-[1.75rem] bg-muted shadow-sm"
                    />

                    <button
                      type="button"
                      aria-label="Toggle wishlist"
                      onClick={() => handleToggleWishlist(selectedProduct, modalSize)}
                      className={cn(
                        "absolute top-4 left-4 z-20 p-2.5 rounded-full shadow-md transition-all hover:scale-105",
                        modalWishlisted
                          ? "bg-primary text-primary-foreground"
                          : "bg-[#FFF9F0] text-muted-foreground hover:bg-primary hover:text-primary-foreground"
                      )}
                    >
                      <Heart className={cn("h-5 w-5", modalWishlisted && "fill-current")} />
                    </button>

                    {!modalInStock && (
                      <div className="absolute bottom-4 right-4 z-20">
                        <Badge className="backdrop-blur-sm shadow-sm font-bold text-xs tracking-wider px-3 py-1.5 rounded-full border bg-amber-50/95 text-amber-800 border-amber-200">
                          Out of stock
                        </Badge>
                      </div>
                    )}
                  </div>

                  {/* Quick Origin & Purity Summary */}
                  <div className="space-y-2 rounded-2xl bg-card/90 border border-border/60 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>BeeYield Authenticity Guarantee</span>
                    </div>
                    {selectedProduct.purity_guarantee ? (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {selectedProduct.purity_guarantee}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Direct from BeeYield. Verified catalog item with full quality assurance and support.
                      </p>
                    )}
                    {selectedProduct.traceability_features && selectedProduct.traceability_features.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selectedProduct.traceability_features.map((feat) => (
                          <span
                            key={feat}
                            className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          >
                            <Check className="h-2.5 w-2.5" />
                            {feat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Price, Variants, Verify Product (Pre-Purchase), Cart & Checkout */}
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col gap-5">
                  <DialogHeader className="text-left space-y-2 pr-6">
                    <div className="flex items-center gap-2 flex-wrap">
                      {renderStars(selectedProduct.rating, selectedProduct.review_count)}
                      {selectedProduct.badge && (
                        <Badge variant="secondary" className="text-xs font-bold rounded-full">
                          {selectedProduct.badge}
                        </Badge>
                      )}
                    </div>
                    <DialogTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                      {selectedProduct.name}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                      {selectedProduct.description}
                    </DialogDescription>
                  </DialogHeader>

                  {/* Variant Selector + Price & Quantity */}
                  <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-muted/30 border border-border/50">
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Size / Edition
                      </p>
                      {selectedProduct.variants && selectedProduct.variants.length > 1 ? (
                        <Select
                          value={modalSize}
                          onValueChange={(value) => handleSizeChange(selectedProduct.id, value)}
                        >
                          <SelectTrigger className="w-full h-11 bg-background border-border/60 rounded-xl font-bold text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {selectedProduct.variants.map((v) => (
                              <SelectItem key={v.id} value={v.size} className="font-bold text-xs">
                                {v.size} · {formatPrice(v.price_kes)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="h-11 flex items-center px-3.5 bg-background border border-border/60 rounded-xl text-xs font-bold">
                          {activeVariant?.size || "Standard"}
                        </div>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Price
                        </p>
                        <p className="text-2xl font-bold text-foreground leading-none">
                          {formatPrice(unitPrice * modalQuantity)}
                        </p>
                        {modalQuantity > 1 && (
                          <p className="text-[11px] text-muted-foreground mt-1">
                            {formatPrice(unitPrice)} each
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 bg-background border border-border/60 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => setModalQuantity((q) => Math.max(1, q - 1))}
                          className="p-1.5 rounded-lg hover:bg-muted transition-colors"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold">{modalQuantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setModalQuantity((q) =>
                              Math.min(activeVariant?.stock_quantity ?? 99, q + 1)
                            )
                          }
                          className="p-1.5 rounded-lg hover:bg-muted transition-colors"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* PRE-PURCHASE VERIFY PRODUCT PANEL */}
                  <div className="rounded-2xl border border-emerald-300/60 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-500/5 via-card to-amber-500/5 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <QrCode className="h-4 w-4 text-emerald-600" />
                          <h3 className="text-sm font-bold text-foreground">
                            Verify Product Before Purchase
                          </h3>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {verifyBatchCode
                            ? "Inspect live hive origin, harvest record, and authenticity before adding to cart."
                            : "Confirm official BeeYield authenticity, specifications, and direct warranty coverage."}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        onClick={handleVerifySelectedProduct}
                        disabled={verifyingProduct}
                        className="rounded-xl bg-[#F4D03F] hover:bg-[#e8c330] text-[#17210d] font-bold text-xs px-4 shadow-sm gap-1.5"
                      >
                        {verifyingProduct ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Verifying...</span>
                          </>
                        ) : verifiedTrace || verifiedCatalogOnly ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Verified Authentic</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Verify Product</span>
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Product Origin / SKU Metadata */}
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      {verifyBatchCode ? (
                        <>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-xs">Batch Code</span>
                            <span className="font-mono font-bold text-foreground">{verifyBatchCode}</span>
                          </div>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-xs">Hive / Jar Code</span>
                            <span className="font-mono font-bold text-foreground truncate block">
                              {variantBatchCode || selectedProduct.hive_code || "Kibwezi Verified"}
                            </span>
                          </div>
                          {selectedProduct.origin_region && (
                            <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2 col-span-2 flex items-center gap-2">
                              <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <span className="font-semibold text-foreground">
                                {selectedProduct.origin_region}
                                {selectedProduct.floral_source ? ` · ${selectedProduct.floral_source}` : ""}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-xs">Catalog SKU</span>
                            <span className="font-mono font-bold text-foreground">
                              BY-{selectedProduct.id.toUpperCase()}
                            </span>
                          </div>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-xs">Verification</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              Official BeeYield Direct
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Live Verification Result */}
                    {verifiedTrace && (
                      <div className="rounded-2xl bg-emerald-50 border border-emerald-300/80 p-3.5 sm:p-4 space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            Authenticity Confirmed · {verifiedTrace.batch_code}
                          </span>
                          {verifiedTrace.blockchain_verified && (
                            <Badge className="bg-emerald-600 text-white border-none text-xs font-bold">
                              Ledger Verified
                            </Badge>
                          )}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-1.5 text-xs text-emerald-900">
                          {verifiedTrace.farmer?.name && (
                            <div>
                              <span className="opacity-70">Beekeeper: </span>
                              <span className="font-bold">{verifiedTrace.farmer.name}</span>
                            </div>
                          )}
                          {verifiedTrace.apiary?.name && (
                            <div>
                              <span className="opacity-70">Apiary: </span>
                              <span className="font-bold">{verifiedTrace.apiary.name}</span>
                            </div>
                          )}
                          {verifiedTrace.hive?.hive_code && (
                            <div>
                              <span className="opacity-70">Hive: </span>
                              <span className="font-bold">{verifiedTrace.hive.hive_code}</span>
                            </div>
                          )}
                          {verifiedTrace.harvest_date && (
                            <div>
                              <span className="opacity-70">Harvest Date: </span>
                              <span className="font-bold">{verifiedTrace.harvest_date}</span>
                            </div>
                          )}
                        </div>
                        {verifiedTrace.sustainability?.rule && (
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                            <Leaf className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span>{verifiedTrace.sustainability.rule}</span>
                          </div>
                        )}
                        <div className="pt-1">
                          <Link
                            to={`/traceability?code=${encodeURIComponent(verifiedTrace.batch_code)}`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            <span>Open Full Traceability Certificate</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    )}

                    {verifiedCatalogOnly && !verifiedTrace && (
                      <div className="rounded-xl bg-emerald-50 border border-emerald-300/80 p-3.5 space-y-1.5 animate-in fade-in duration-200">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Verified Authentic BeeYield Product (SKU: BY-{selectedProduct.id.toUpperCase()})
                        </div>
                        <p className="text-xs text-emerald-800 leading-relaxed">
                          Supplied directly through BeeYield&apos;s verified catalog with full authenticity assurance.
                        </p>
                        <Link
                          to="/traceability"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline pt-0.5"
                        >
                          <span>Open Traceability &amp; Verification Hub</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    )}

                    {verifyError && (
                      <div className="rounded-xl bg-rose-50 border border-rose-300/80 p-3.5 space-y-1.5 animate-in fade-in duration-200">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                          <span>Verification Unavailable</span>
                        </div>
                        <p className="text-xs text-rose-800 leading-relaxed">
                          {verifyError}
                        </p>
                      </div>
                    )}

                    {!verifiedTrace && !verifiedCatalogOnly && !verifyError && verifyBatchCode && (
                      <div className="flex items-center justify-end">
                        <Link
                          to={`/traceability?code=${encodeURIComponent(verifyBatchCode)}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <span>View full batch trail</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Purchase Buttons: Add to Cart + Direct Checkout */}
                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      disabled={!modalInStock}
                      onClick={() => handleAddToCart(selectedProduct, modalSize, modalQuantity)}
                      className="w-full sm:flex-1 h-12 border-primary/40 hover:bg-primary/10"
                    >
                      <ShoppingCart className="h-4 w-4" />
                      <span>{modalInStock ? "Add to Cart" : "Sold Out"}</span>
                    </Button>

                    <Button
                      type="button"
                      size="lg"
                      disabled={!modalInStock}
                      onClick={() => handleBuyNow(selectedProduct, modalSize, modalQuantity)}
                      className="w-full sm:flex-1 h-12 shadow-lg shadow-beeyield-green/25"
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>Buy &amp; Checkout</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>

                  {totalItems > 0 && (
                    <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                      <span className="text-muted-foreground font-medium">
                        In your cart: <strong className="text-foreground">{totalItems} {totalItems === 1 ? "item" : "items"}</strong> ({formatPrice(totalPrice)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleCloseProduct();
                          toggleCart();
                        }}
                        className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        <span>View Cart</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Kenyan Honey Traceability & Purity Guarantee */}
      <section
        id="kenyan-honey-traceability"
        className="border-t border-amber-200/70 bg-[#F9F7F2] py-14 sm:py-16"
      >
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <Badge className="bg-amber-100 text-amber-900 border border-amber-300/80 px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                HoneyTrace QR · 843.0 kg Across 423 Verified Batches
              </Badge>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                Traceable Honey Benefits &amp;{" "}
                <span className="text-beeyield-green">Kenyan Honey Traceability</span>
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                Unverified bulk honey is vulnerable to undisclosed syrup blending and heat damage.
                The core <strong>traceable honey benefits</strong> of BeeYield&apos;s{" "}
                <strong>HoneyTrace QR</strong> ledger are transparent proof for buyers and fairer
                prices for beekeepers: scan any jar to inspect its exact Kibwezi apiary origin,
                botanical floral source, harvest date, refractometer moisture below 18% (2026
                average 16.8% vs. KEBS KS EAS 36:2020 &amp; Codex CXS 12-1981 &le;20.0%),
                cold-extraction below 35 °C, and 50/50 bee-first reserve across 843.0 kg and 423
                verified batches (2020–2026).
              </p>
            </div>
            <Button
              size="lg"
              className="bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-md shrink-0"
              asChild
            >
              <Link to="/traceability">
                <QrCode className="h-4 w-4" />
                <span>Verify a Honey Batch Code</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs space-y-2.5">
              <div className="h-10 w-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                <QrCode className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-neutral-900">
                Scan-to-Source Kibwezi Origin
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                Every jar links via HoneyTrace QR to its registered Kibwezi apiary, floral forage
                source, and harvest date—eliminating anonymous bulk mixing.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs space-y-2.5">
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <Droplets className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-neutral-900">
                &lt;18% Export Grade A Moisture
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                Refractometer-checked at a 16.8% 2026 average—well below the 20.0% ceiling in KEBS
                KS EAS 36:2020 and Codex CXS 12-1981 to prevent fermentation.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs space-y-2.5">
              <div className="h-10 w-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                <ThermometerSnowflake className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-neutral-900">
                Cold-Extracted &lt;35 °C
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                Unheated and unfiltered below natural hive brood temperatures to protect raw
                enzymes, trace pollen, and authentic dryland aroma.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs space-y-2.5">
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <HeartHandshake className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-neutral-900">
                50/50 Bee-First &amp; Residue-Free
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                The bees always eat first: 50% of honey stores remain in the hive under 100%
                synthetic-miticide-free organic IPM protecting 2.4M+ honey bees.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-beeyield-green">
              <BookOpen className="h-4 w-4" />
              <span>From the BeeYield Field Journal · Traceable Honey Benefits &amp; Standards</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Link
                to="/blogs/the-science-behind-traceable-honey"
                className="group rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                    The Science Behind Traceable Honey
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    How refractometer moisture readings, cold extraction below 35 °C, and batch
                    ledgers preserve raw enzymatic purity.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  Read Guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>

              <Link
                to="/blogs/traceable-honey-benefits-health-pollinators-farmers"
                className="group rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                    Traceable Honey Benefits for Health, Pollinators &amp; Farmers
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Why verified single-origin raw honey protects consumer nutrition, strengthens
                    140+ managed colonies, and rewards smallholder beekeepers.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  Read Guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>

              <Link
                to="/blogs/kenyan-honey-traceability-standards-kebs-codex-qr-ledgers"
                className="group rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                    Kenyan Honey Traceability Standards: KEBS, Codex &amp; QR Ledgers
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    A technical breakdown of KEBS KS EAS 36:2020, Codex CXS 12-1981, and how
                    HoneyTrace QR brings transparent verification to every jar.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  Read Guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />

      {/* Sticky Bottom Cart & Checkout Bar (accessible while browsing Shop) */}
      {totalItems > 0 && (
        <div className="sticky bottom-4 z-40 px-3 sm:px-4 pb-2 pointer-events-none">
          <div className="pointer-events-auto max-w-2xl mx-auto rounded-2xl bg-white/95 text-neutral-900 backdrop-blur-xl border border-neutral-200 shadow-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center relative shrink-0">
                <ShoppingBag className="h-5 w-5" />
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-beeyield-gold text-neutral-900 text-xs font-bold flex items-center justify-center border border-white shadow-sm">
                  {totalItems}
                </span>
              </div>
              <div>
                <p className="text-xs text-neutral-600 font-medium">
                  {totalItems} {totalItems === 1 ? "item" : "items"} in your cart
                </p>
                <p className="text-base font-bold text-neutral-900 leading-tight">
                  {formatPrice(totalPrice)}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={toggleCart}
                className="w-full sm:w-auto sm:min-w-[140px] border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>View Cart</span>
              </Button>
              <Button
                type="button"
                size="lg"
                onClick={() => {
                  trackBeginCheckout({ value: totalPrice, itemsCount: totalItems, source: "shop_sticky_bar" });
                  navigate("/checkout");
                }}
                className="w-full sm:w-auto sm:min-w-[140px] bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-md"
              >
                <span>Checkout</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </BeeYieldPageShell>
  );
};

export default Shop;
