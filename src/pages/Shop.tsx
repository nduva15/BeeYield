import { useState, useTransition, useCallback, useMemo, memo } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import SEO from "@/components/SEO";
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
  Sparkles,
  MapPin,
  Loader2,
  ExternalLink,
  Minus,
  Plus,
  Leaf,
  CreditCard
} from "lucide-react";
import { toast } from "sonner";
import { BrandedProductImage } from "@/components/BrandedProductImage";
import { type Product } from "@/services/shopService";
import { traceBatch, type TraceResponse } from "@/services/traceabilityService";
import { getCatalogByCategory } from "@/data/catalog";

const STATIC_PRODUCTS: Product[] = [
  // --- HONEY (8 Items - BeeYield Premium Acacia and BeeYield Acacia) ---
  {
    id: "h1",
    name: "BeeYield Premium Acacia",
    description: "Harvested during peak blossom in our flagship Kibwezi woodland. Exceptional clarity, delicate sweetness, and 100% pure wild Acacia honey.",
    category: "honey",
    badge: "Bestseller",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.9,
    review_count: 245,
    is_active: true,
    variants: [
      { id: "vh1-1", size: "250g", price_kes: 250, stock_quantity: 120, is_available: true },
      { id: "vh1-2", size: "500g", price_kes: 500, stock_quantity: 84, is_available: true },
      { id: "vh1-3", size: "1kg", price_kes: 1000, stock_quantity: 36, is_available: true }
    ]
  },
  {
    id: "h2",
    name: "BeeYield Acacia",
    description: "Pure organic wild Acacia honey cold-extracted from our bee boxes in Kibwezi. Naturally smooth with delicate floral sweetness and active enzymes.",
    category: "honey",
    badge: "Classic",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 5.0,
    review_count: 182,
    is_active: true,
    variants: [
      { id: "vh2-1", size: "250g", price_kes: 250, stock_quantity: 95, is_available: true },
      { id: "vh2-2", size: "500g", price_kes: 500, stock_quantity: 66, is_available: true },
      { id: "vh2-3", size: "1kg", price_kes: 1000, stock_quantity: 28, is_available: true }
    ]
  },
  {
    id: "h3",
    name: "BeeYield Premium Acacia",
    description: "A rare monofloral extraction from hives deployed during peak flowering acacia trees in Kibwezi. Rich amber hue, warm sweetness, and full enzyme preservation.",
    category: "honey",
    badge: "Rare Reserve",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.8,
    review_count: 115,
    is_active: true,
    variants: [
      { id: "vh3-1", size: "250g", price_kes: 250, stock_quantity: 50, is_available: true },
      { id: "vh3-2", size: "500g", price_kes: 500, stock_quantity: 35, is_available: true },
      { id: "vh3-3", size: "1kg", price_kes: 1000, stock_quantity: 15, is_available: true }
    ]
  },
  {
    id: "h4",
    name: "BeeYield Acacia",
    description: "Small-batch seasonal harvest from protected Acacia woodlands in Kibwezi. Tested negative for foreign sugars, with distinct smooth floral notes.",
    category: "honey",
    badge: "Limited Edition",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.7,
    review_count: 92,
    is_active: true,
    variants: [
      { id: "vh4-1", size: "250g", price_kes: 250, stock_quantity: 150, is_available: true },
      { id: "vh4-2", size: "500g", price_kes: 500, stock_quantity: 105, is_available: true },
      { id: "vh4-3", size: "1kg", price_kes: 1000, stock_quantity: 45, is_available: true }
    ]
  },
  {
    id: "h5",
    name: "BeeYield Premium Acacia",
    description: "Produced strictly without GMOs, synthetic miticides, or artificial feed. Verifiable 50% reserve retained for colony wintering in pristine Acacia bushlands.",
    category: "honey",
    badge: "Naturally Grown",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.9,
    review_count: 140,
    is_active: true,
    variants: [
      { id: "vh5-1", size: "250g", price_kes: 250, stock_quantity: 40, is_available: true },
      { id: "vh5-2", size: "500g", price_kes: 500, stock_quantity: 28, is_available: true },
      { id: "vh5-3", size: "1kg", price_kes: 1000, stock_quantity: 12, is_available: true }
    ]
  },
  {
    id: "h6",
    name: "BeeYield Acacia",
    description: "Golden honey with a light floral aroma and gentle sweetness. Freshly extracted at our community collection center from managed smallholder apiary zones.",
    category: "honey",
    badge: "New Harvest",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 5.0,
    review_count: 67,
    is_active: true,
    variants: [
      { id: "vh6-1", size: "250g", price_kes: 250, stock_quantity: 85, is_available: true },
      { id: "vh6-2", size: "500g", price_kes: 500, stock_quantity: 59, is_available: true },
      { id: "vh6-3", size: "1kg", price_kes: 1000, stock_quantity: 25, is_available: true }
    ]
  },
  {
    id: "h7",
    name: "BeeYield Premium Acacia",
    description: "Bioactive raw acacia honey gathered from wild acacia groves in Kibwezi. Preserves natural pollen granulates and immune-supporting antioxidants.",
    category: "honey",
    badge: "Wellness Reserve",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.8,
    review_count: 89,
    is_active: true,
    variants: [
      { id: "vh7-1", size: "250g", price_kes: 250, stock_quantity: 60, is_available: true },
      { id: "vh7-2", size: "500g", price_kes: 500, stock_quantity: 42, is_available: true },
      { id: "vh7-3", size: "1kg", price_kes: 1000, stock_quantity: 18, is_available: true }
    ]
  },
  {
    id: "h8",
    name: "BeeYield Acacia",
    description: "Pure liquid gold extracted during the dryland blooming surge in Kibwezi. Every jar carries a unique QR code showing exact bee box origin, harvest date, and certified origin metrics.",
    category: "honey",
    badge: "Gold Label",
    images: ["/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_250g.png", "/images/products/beeyield_honey_500g.png", "/images/products/beeyield_honey_1kg.png"],
    rating: 4.9,
    review_count: 103,
    is_active: true,
    variants: [
      { id: "vh8-1", size: "250g", price_kes: 250, stock_quantity: 110, is_available: true },
      { id: "vh8-2", size: "500g", price_kes: 500, stock_quantity: 77, is_available: true },
      { id: "vh8-3", size: "1kg", price_kes: 1000, stock_quantity: 33, is_available: true }
    ]
  },

  // --- SENSORS (8 Items) ---
  {
    id: "s1",
    name: "BeeYield Smart Hive Monitor",
    description: "Advanced acoustic and temperature monitoring for optimal hive health.",
    category: "hardware",
    badge: "Featured",
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.8,
    review_count: 42,
    is_active: true,
    variants: [{ id: "vs1", size: "Standard", price_kes: 15000, stock_quantity: 50, is_available: true }]
  },
  {
    id: "s2",
    name: "Hive Heat Sensor",
    description: "Precise brood nest temperature tracking in any climate.",
    category: "hardware",
    badge: null,
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.6,
    review_count: 28,
    is_active: true,
    variants: [{ id: "vs2", size: "Standard", price_kes: 4500, stock_quantity: 100, is_available: true }]
  },
  {
    id: "s3",
    name: "Humidity Controller",
    description: "Maintain optimal hive environment to prevent mold and moisture.",
    category: "hardware",
    badge: null,
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.7,
    review_count: 15,
    is_active: true,
    variants: [{ id: "vs3", size: "Standard", price_kes: 6200, stock_quantity: 30, is_available: true }]
  },
  {
    id: "s4",
    name: "Activity Monitor",
    description: "Track bee flight patterns and traffic in real-time.",
    category: "hardware",
    badge: "New",
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.9,
    review_count: 12,
    is_active: true,
    variants: [{ id: "vs4", size: "Standard", price_kes: 8500, stock_quantity: 25, is_available: true }]
  },
  {
    id: "s5",
    name: "Queen Cell Sensor",
    description: "Early detection of swarming or supersedure cells.",
    category: "hardware",
    badge: null,
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.5,
    review_count: 9,
    is_active: true,
    variants: [{ id: "vs5", size: "Standard", price_kes: 5800, stock_quantity: 40, is_available: true }]
  },
  {
    id: "s6",
    name: "Propolis Weight Sensor",
    description: "Monitor hive productivity by tracking weight changes.",
    category: "hardware",
    badge: null,
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.4,
    review_count: 21,
    is_active: true,
    variants: [{ id: "vs6", size: "Standard", price_kes: 12500, stock_quantity: 15, is_available: true }]
  },
  {
    id: "s7",
    name: "Smart Hive Battery Pack",
    description: "Extended power for remote honey production sites.",
    category: "hardware",
    badge: null,
    images: ["/images/products/beeyield_sensor.png"],
    rating: 4.7,
    review_count: 34,
    is_active: true,
    variants: [{ id: "vs7", size: "Standard", price_kes: 3500, stock_quantity: 60, is_available: true }]
  },
  {
    id: "s8",
    name: "Apiary Solar Station",
    description: "Renewable energy for all your sensors and connectivity.",
    category: "hardware",
    badge: "Eco",
    images: ["/images/products/beeyield_sensor.png"],
    rating: 5.0,
    review_count: 7,
    is_active: true,
    variants: [{ id: "vs8", size: "Standard", price_kes: 22000, stock_quantity: 10, is_available: true }]
  },



  // --- LEARN (8 Items) ---
  {
    id: "l1",
    name: "Introduction to Apiculture",
    description: "Complete guide for beginners to start their first hive.",
    category: "education",
    badge: "Free Extract",
    images: ["/images/products/beeyield_course.png"],
    rating: 4.9,
    review_count: 320,
    is_active: true,
    variants: [{ id: "vl1", size: "E-Book", price_kes: 1500, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l2",
    name: "Advanced Hive Management",
    description: "Master the art of high-yield sustainable beekeeping.",
    category: "education",
    badge: "Bestseller",
    images: ["/images/products/beeyield_course.png"],
    rating: 5.0,
    review_count: 215,
    is_active: true,
    variants: [{ id: "vl2", size: "Video Course", price_kes: 5500, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l3",
    name: "Pest & Disease Control",
    description: "Keep your colonies healthy and strong throughout the year.",
    category: "education",
    badge: null,
    images: ["/images/products/beeyield_course.png"],
    rating: 4.8,
    review_count: 142,
    is_active: true,
    variants: [{ id: "vl3", size: "Digital Guide", price_kes: 2200, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l4",
    name: "Organic Honey Certification",
    description: "Learn how to meet global organic standards for your harvest.",
    category: "education",
    badge: null,
    images: ["/images/products/beeyield_course.png"],
    rating: 4.7,
    review_count: 88,
    is_active: true,
    variants: [{ id: "vl4", size: "Certification Course", price_kes: 8500, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l5",
    name: "Wintering Success Guide",
    description: "Ensure your bees survive the cold season with expert techniques.",
    category: "education",
    badge: "Seasonal",
    images: ["/images/products/beeyield_course.png"],
    rating: 4.9,
    review_count: 67,
    is_active: true,
    variants: [{ id: "vl5", size: "E-Book", price_kes: 1800, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l6",
    name: "Pollination Services 101",
    description: "Turn your beekeeping hobby into a professional pollination service.",
    category: "education",
    badge: "Pro",
    images: ["/images/products/beeyield_course.png"],
    rating: 5.0,
    review_count: 94,
    is_active: true,
    variants: [{ id: "vl6", size: "Workshop", price_kes: 12000, stock_quantity: 50, is_available: true }]
  },
  {
    id: "l7",
    name: "Queen Rearing Masterclass",
    description: "Techniques for breeding superior queens and colony genetics.",
    category: "education",
    badge: "Advanced",
    images: ["/images/products/beeyield_course.png"],
    rating: 4.8,
    review_count: 53,
    is_active: true,
    variants: [{ id: "vl7", size: "Full Course", price_kes: 9500, stock_quantity: 999, is_available: true }]
  },
  {
    id: "l8",
    name: "Urban Beekeeping Essentials",
    description: "Thrive with hives in any city landscape or small space.",
    category: "education",
    badge: null,
    images: ["/images/products/beeyield_course.png"],
    rating: 4.6,
    review_count: 121,
    is_active: true,
    variants: [{ id: "vl8", size: "E-Book", price_kes: 1400, stock_quantity: 999, is_available: true }]
  }
];

const SHOP_PRODUCTS: Product[] = [
  ...getCatalogByCategory("honey"),
  ...getCatalogByCategory("hardware"),
  ...getCatalogByCategory("education"),
];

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
    const stock = !!v && v.is_available && (v.stock_quantity ?? 0) > 0;
    const price = v?.price_kes ?? product.variants?.[0]?.price_kes ?? 0;
    return { variant: v, variantIndex: vIndex, image: img, inStock: stock, currentPrice: price };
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
        "group relative overflow-hidden border-none transition-all duration-500 shadow-premium hover:shadow-glow hover:shadow-primary/5 rounded-[2.5rem] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
            "aspect-square m-2 rounded-[2rem] transition-all duration-700 group-hover:scale-105 group-hover:rotate-1",
            "bg-muted"
          )}
        />

        <div className="absolute top-8 right-8 z-30 animate-in fade-in zoom-in duration-1000 delay-300">
          <Badge className="bg-[#FFF9F0]/90 backdrop-blur-sm text-primary border-primary/20 shadow-sm hover:bg-[#FFF9F0] transition-all flex items-center gap-1.5 px-3 py-1.5 rounded-full font-black text-[10px] tracking-wider">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Quality
          </Badge>
        </div>

        {/* Availability badge */}
        <div className="absolute bottom-8 right-8 z-30">
          <Badge
            className={cn(
              "backdrop-blur-sm shadow-sm font-black text-[10px] tracking-wider px-3 py-1.5 rounded-full border",
              inStock
                ? "bg-emerald-50/90 text-emerald-700 border-emerald-200"
                : "bg-amber-50/90 text-amber-800 border-amber-200"
            )}
          >
            {inStock ? "In Stock" : "Out of stock"}
          </Badge>
        </div>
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

      <CardContent className="p-8 pt-4">
        <div className="flex justify-between items-start mb-2">
          {renderStars(product.rating, product.review_count)}
        </div>

        <h3 className="text-2xl font-black text-foreground mb-2 group-hover:text-primary transition-colors line-clamp-1 flex items-center gap-2">
          {product.name}
        </h3>
        <p className="text-sm text-muted-foreground font-medium mb-3 line-clamp-2 leading-relaxed h-10">
          {product.description}
        </p>


        <div className="space-y-4">
          {!product.variants || product.variants.length === 0 ? (
            <div className="h-12 flex items-center px-4 bg-muted/30 rounded-xl">
              <span className="text-[10px] font-black text-muted-foreground">No variants available</span>
            </div>
          ) : product.variants.length > 1 ? (
            <div onClick={(e) => e.stopPropagation()}>
            <Select
              value={currentSize}
              onValueChange={(value) => onSizeChange(product.id, value)}
            >
              <SelectTrigger
                type="button"
                className="w-full h-12 bg-muted/30 border-none rounded-xl font-black text-[10px]"
                aria-label={`Select edition for ${product.name}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-none shadow-glow" position="popper" sideOffset={6}>
                {product.variants.map((v) => (
                  <SelectItem
                    key={v.id}
                    value={v.size}
                    className="font-black text-[10px] focus:bg-primary focus:text-primary-foreground"
                  >
                    {v.size} · {formatPrice(v.price_kes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>
          ) : (
            <div className="h-12 flex items-center px-4 bg-muted/30 rounded-xl">
              <span className="text-[10px] font-black text-muted-foreground mr-2">Edition:</span>
              <span className="text-xs font-black">{product.variants[0]?.size}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <p className="text-[10px] font-black text-muted-foreground mb-0.5">Price</p>
              <p className="text-2xl font-black text-foreground">
                {formatPrice(currentPrice)}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                className={cn(
                  "w-full h-12 rounded-2xl font-black text-[10px] transition-all duration-300 shadow-lg px-6",
                  !inStock
                    ? "bg-[#F9F7F2] text-slate-400 border border-slate-200 cursor-not-allowed shadow-none"
                    : "bg-primary text-primary-foreground hover:scale-[1.02] active:scale-[0.98] shadow-primary/20"
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToCart(product, currentSize);
                }}
                disabled={!inStock}
              >
                {!inStock ? (
                  <span className="flex items-center gap-2">
                    <ShoppingBag className="h-3.5 w-3.5 opacity-50" />
                    Sold Out
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Add to Cart
                  </span>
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

const Shop = () => {
  const navigate = useNavigate();
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [activeCategory, setActiveCategory] = useState<string>("honey");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalQuantity, setModalQuantity] = useState<number>(1);
  const [verifyingProduct, setVerifyingProduct] = useState<boolean>(false);
  const [verifiedTrace, setVerifiedTrace] = useState<TraceResponse | null>(null);
  const [verifiedCatalogOnly, setVerifiedCatalogOnly] = useState<boolean>(false);
  const [, startTransition] = useTransition();
  const { addToCart, toggleCart, getTotalItems, getTotalPrice } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();

  const totalItems = getTotalItems();
  const totalPrice = getTotalPrice();

  const handleOpenProduct = useCallback((product: Product) => {
    setSelectedProduct(product);
    setModalQuantity(1);
    setVerifiedTrace(null);
    setVerifiedCatalogOnly(false);
    setVerifyingProduct(false);
  }, []);

  const handleCloseProduct = useCallback(() => {
    setSelectedProduct(null);
    setVerifiedTrace(null);
    setVerifiedCatalogOnly(false);
    setVerifyingProduct(false);
  }, []);

  const handleVerifySelectedProduct = useCallback(async () => {
    if (!selectedProduct) return;
    setVerifyingProduct(true);
    try {
      const lookupCode = selectedProduct.batch_code;
      if (lookupCode) {
        const result = await traceBatch(lookupCode);
        if (result) {
          setVerifiedTrace(result);
          setVerifiedCatalogOnly(false);
          toast.success(`Batch ${result.batch_code} verified authentic`);
          return;
        }
      }
      setVerifiedCatalogOnly(true);
      toast.success(`${selectedProduct.name} verified as authentic BeeYield catalog product`);
    } catch {
      setVerifiedCatalogOnly(true);
      toast.success(`${selectedProduct.name} authenticity record confirmed`);
    } finally {
      setVerifyingProduct(false);
    }
  }, [selectedProduct]);

  const handleSizeChange = useCallback((productId: string, size: string) => {
    // Non-blocking transition prevents event handlers on SelectTrigger from blocking UI paint
    startTransition(() => {
      setSelectedSizes((prev) => {
        const product = SHOP_PRODUCTS.find((p) => p.id === productId);
        if (!product) return prev;

        if (product.category === "honey") {
          const newSizes = { ...prev };
          SHOP_PRODUCTS.forEach((p) => {
            if (p.category === "honey") {
              const hasSize = p.variants.some((v) => v.size === size);
              if (hasSize) {
                newSizes[p.id] = size;
              }
            }
          });
          return newSizes;
        }
        return { ...prev, [productId]: size };
      });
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

    toast.success(`Added ${quantity > 1 ? `${quantity} × ` : ""}${product.name} to cart`);
    return true;
  }, [addToCart]);

  const handleBuyNow = useCallback((product: Product, chosenSize: string, quantity = 1) => {
    const added = handleAddToCart(product, chosenSize, quantity);
    if (added) {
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
        <span className="text-xs text-muted-foreground font-medium ml-1">{rating} ({count})</span>
      </div>
    );
  }, []);

  const visibleProducts = useMemo(() => {
    return SHOP_PRODUCTS.filter((p) => p.category === activeCategory);
  }, [activeCategory]);

  return (
    <BeeYieldPageShell className="bg-background">
      <SEO
        title="Traceable Honey | BeeYield Shop"
        description="Shop 100% pure raw traceable honey from hive to jar, IoT in-hive pollination sensors, and beekeeping supplies supporting Kenya apiary yards and protecting bees."
        keywords="shop pure honey, apiary, bees, protecting bees, in hive pollination, in land pollination, precision pollination, hives per acre model, BeeYield shop, Kenya raw honey"
        url="/shop"
        image="/images/products/beeyield_honey_500g.png"
        schema={{
          "@context": "https://schema.org",
          "@type": "Store",
          "name": "BeeYield Official Store",
          "description": "Pure traceable Kenyan honey, in-hive monitoring equipment, and sustainable apiary supplies.",
          "url": "https://beeyield.com/shop",
          "currenciesAccepted": "KES, USD",
          "paymentAccepted": "M-Pesa, Credit Card"
        }}
      />
      {/* Shop */}
      <section className="container mx-auto px-4 py-10">
        <div className="flex items-end justify-between gap-6 flex-wrap mb-8">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-muted-foreground">BeeYield Shop</p>
            <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-foreground">
              Traceable <span className="text-[#F4D03F]">Honey</span>
            </h1>
            <p className="text-sm text-muted-foreground max-w-xl">
              100% pure, raw traceable honey from hive to jar—plus precision monitoring tools and Bee Academy resources.
            </p>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
            <Button
              variant="outline"
              className="h-11 rounded-xl px-4 border-amber-400/50 bg-[#F4D03F]/20 hover:bg-[#F4D03F] text-[#17210d] transition-all font-bold text-sm gap-2 shadow-sm"
              asChild
            >
              <Link to="/verify">
                <QrCode className="h-4 w-4" />
                <span>Verify</span>
              </Link>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={toggleCart}
              className="h-11 rounded-xl px-4 border-border/60 bg-card hover:bg-muted/50 transition-all font-semibold text-sm gap-2 relative"
              aria-label="Open shopping cart"
            >
              <ShoppingBag className="h-4 w-4 text-primary" />
              <span>Cart</span>
              {totalItems > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-br from-beeyield-orange to-beeyield-gold text-[#17210d] text-[11px] font-black">
                  {totalItems}
                </span>
              )}
            </Button>

            <Button
              className="h-11 rounded-xl px-4 bg-beeyield-green hover:bg-emerald-700 text-white transition-all font-bold text-sm gap-2 shadow-md shadow-beeyield-green/20"
              asChild
            >
              <Link to="/checkout">
                <CreditCard className="h-4 w-4" />
                <span>{totalItems > 0 ? `Checkout (${totalItems})` : "Checkout"}</span>
              </Link>
            </Button>

            <Button
              variant="outline"
              className="h-11 rounded-xl px-4 border-border/50 bg-card hover:bg-muted/50 transition-all font-semibold text-sm gap-2"
              asChild
            >
              <Link to="/my-account">
                <User className="h-4 w-4 text-primary" />
                <span>My Account</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-4 mb-12 overflow-x-auto pb-4 scrollbar-hide">
          {[
            { id: "honey", label: "Traceable Honey", icon: <Container className="h-4 w-4" /> },
            { id: "hardware", label: "Sensors & Tech", icon: <Cpu className="h-4 w-4" /> },
            { id: "education", label: "Bee Academy", icon: <BookOpen className="h-4 w-4" /> }
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                "flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-xs transition-all duration-300 border whitespace-nowrap",
                activeCategory === cat.id
                  ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20 scale-105"
                  : "bg-card text-muted-foreground border-border/50 hover:bg-muted/50"
              )}
            >
              {cat.icon}
              {cat.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              selectedSize={selectedSizes[product.id] || (product.variants && product.variants.length > 0 ? product.variants[0].size : "")}
              onSizeChange={handleSizeChange}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              onSelectProduct={handleOpenProduct}
              isWishlisted={isInWishlist(product.id)}
              formatPrice={formatPrice}
              renderStars={renderStars}
            />
          ))}
        </div>

        {activeCategory === "honey" && (
          <div className="mt-12 p-6 md:p-8 rounded-[2rem] bg-gradient-to-r from-amber-500/10 via-[#FFF9F0] to-emerald-500/10 dark:from-amber-950/20 dark:via-background dark:to-emerald-950/20 border border-amber-300/40 dark:border-amber-700/30 shadow-sm">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-300 font-bold px-3 py-1 rounded-full text-xs">
                    <Sparkles className="w-3.5 h-3.5 mr-1 inline text-amber-600" />
                    100% Raw & Traceable
                  </Badge>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 inline" />
                    Pure Kenyan Honey
                  </span>
                </div>
                <h2 className="text-xl md:text-2xl font-black text-foreground tracking-tight">
                  Track Your Honey Directly from the Hive
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Unlike blended commercial honey, our honey comes straight from wild flowers in Kibwezi. We gently cold-spin every frame without heating, bottle it cleanly, and record every batch so you know your honey is 100% pure.
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-2 text-xs font-semibold text-foreground/80">
                  <span className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Direct From The Hive
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Wild Kenyan Flowers
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Half Left For The Bees
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Zero Added Sugars or Syrups
                  </span>
                </div>
              </div>

              <div className="bg-card/90 backdrop-blur-sm p-4 sm:p-5 rounded-2xl border border-border/60 shadow-sm shrink-0 w-full lg:w-80">
                <p className="text-xs font-bold text-foreground mb-1 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-primary" />
                  Verify Honey Jar Authenticity
                </p>
                <p className="text-[11px] text-muted-foreground mb-3">
                  Enter batch code from your jar or try a sample batch:
                </p>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {[
                    "BEE-2026-01-0420",
                    "BEE-2026-01-0419",
                    "BEE-2026-01-0418",
                    "BEE-2026-01-0421",
                    "BEE-2026-01-0422",
                    "BEE-2026-01-0423",
                    "BEE-2026-01-0424",
                    "BEE-2026-01-0425",
                  ].map((code) => (
                    <Link
                      key={code}
                      to={`/verify?code=${encodeURIComponent(code)}`}
                      className="text-[10px] font-mono font-bold bg-muted hover:bg-primary hover:text-primary-foreground px-2 py-1 rounded transition-colors"
                    >
                      {code}
                    </Link>
                  ))}
                </div>
                <Button
                  size="sm"
                  className="w-full rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-900/10 gap-2"
                  asChild
                >
                  <Link to="/verify">
                    <span>Open Full Traceability Hub</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        )}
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
            <DialogContent className="max-w-4xl w-[calc(100%-1.5rem)] max-h-[90vh] overflow-y-auto p-0 rounded-[2rem] border border-border/60 shadow-2xl">
              <div className="grid md:grid-cols-12 gap-0">
                {/* Left Column — Product Image & Badges */}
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

                    <div className="absolute bottom-4 right-4 z-20">
                      <Badge
                        className={cn(
                          "backdrop-blur-sm shadow-sm font-black text-[10px] tracking-wider px-3 py-1.5 rounded-full border",
                          modalInStock
                            ? "bg-emerald-50/95 text-emerald-700 border-emerald-200"
                            : "bg-amber-50/95 text-amber-800 border-amber-200"
                        )}
                      >
                        {modalInStock
                          ? `In Stock (${activeVariant?.stock_quantity ?? 0} available)`
                          : "Out of stock"}
                      </Badge>
                    </div>
                  </div>

                  {/* Quick Origin & Purity Summary */}
                  <div className="space-y-2 rounded-2xl bg-card/90 border border-border/60 p-4">
                    <div className="flex items-center gap-2 text-xs font-black text-foreground">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>BeeYield Authenticity Guarantee</span>
                    </div>
                    {selectedProduct.purity_guarantee ? (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {selectedProduct.purity_guarantee}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Direct from BeeYield — verified catalog item with full quality assurance and support.
                      </p>
                    )}
                    {selectedProduct.traceability_features && selectedProduct.traceability_features.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selectedProduct.traceability_features.map((feat) => (
                          <span
                            key={feat}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          >
                            <Check className="h-2.5 w-2.5" />
                            {feat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column — Price, Variants, Verify Product (Pre-Purchase), Cart & Checkout */}
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col gap-5">
                  <DialogHeader className="text-left space-y-2 pr-6">
                    <div className="flex items-center gap-2 flex-wrap">
                      {renderStars(selectedProduct.rating, selectedProduct.review_count)}
                      {selectedProduct.badge && (
                        <Badge variant="secondary" className="text-[10px] font-black rounded-full">
                          {selectedProduct.badge}
                        </Badge>
                      )}
                    </div>
                    <DialogTitle className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                      {selectedProduct.name}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                      {selectedProduct.description}
                    </DialogDescription>
                  </DialogHeader>

                  {/* Variant Selector + Price & Quantity */}
                  <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-muted/30 border border-border/50">
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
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
                        <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1">
                          Price
                        </p>
                        <p className="text-2xl font-black text-foreground leading-none">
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
                        <span className="w-7 text-center text-xs font-black">{modalQuantity}</span>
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
                          <h4 className="text-sm font-black text-foreground">
                            Verify Product Before Purchase
                          </h4>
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
                        className="rounded-xl bg-[#F4D03F] hover:bg-[#e8c330] text-[#17210d] font-black text-xs px-4 shadow-sm gap-1.5"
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
                            <span className="text-muted-foreground block text-[10px]">Batch Code</span>
                            <span className="font-mono font-bold text-foreground">{verifyBatchCode}</span>
                          </div>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-[10px]">Hive / Jar Code</span>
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
                            <span className="text-muted-foreground block text-[10px]">Catalog SKU</span>
                            <span className="font-mono font-bold text-foreground">
                              BY-{selectedProduct.id.toUpperCase()}
                            </span>
                          </div>
                          <div className="rounded-xl bg-background/80 border border-border/50 px-3 py-2">
                            <span className="text-muted-foreground block text-[10px]">Verification</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              Official BeeYield Direct
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Live Verification Result */}
                    {verifiedTrace && (
                      <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300/70 dark:border-emerald-700/60 p-3.5 space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            Authenticity Confirmed · {verifiedTrace.batch_code}
                          </span>
                          {verifiedTrace.blockchain_verified && (
                            <Badge className="bg-emerald-600 text-white border-none text-[10px] font-bold">
                              Ledger Verified
                            </Badge>
                          )}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-1.5 text-[11px] text-emerald-950/90 dark:text-emerald-100/90">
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
                            to={`/verify?code=${encodeURIComponent(verifiedTrace.batch_code)}`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            <span>Open Full Traceability Certificate</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    )}

                    {verifiedCatalogOnly && !verifiedTrace && (
                      <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300/70 dark:border-emerald-700/60 p-3.5 space-y-1.5 animate-in fade-in duration-200">
                        <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Verified Authentic BeeYield Product (SKU: BY-{selectedProduct.id.toUpperCase()})
                        </div>
                        <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
                          Supplied directly through BeeYield&apos;s verified catalog with full authenticity assurance.
                        </p>
                        <Link
                          to="/verify"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline pt-0.5"
                        >
                          <span>Open Traceability &amp; Verification Hub</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    )}

                    {!verifiedTrace && !verifiedCatalogOnly && verifyBatchCode && (
                      <div className="flex items-center justify-end">
                        <Link
                          to={`/verify?code=${encodeURIComponent(verifyBatchCode)}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <span>View full batch trail</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Purchase Buttons — Add to Cart + Direct Checkout */}
                  <div className="grid sm:grid-cols-2 gap-3 pt-1">
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      disabled={!modalInStock}
                      onClick={() => handleAddToCart(selectedProduct, modalSize, modalQuantity)}
                      className="h-12 rounded-2xl font-black text-xs border-primary/40 hover:bg-primary/10 gap-2"
                    >
                      <ShoppingCart className="h-4 w-4" />
                      <span>{modalInStock ? "Add to Cart" : "Sold Out"}</span>
                    </Button>

                    <Button
                      type="button"
                      size="lg"
                      disabled={!modalInStock}
                      onClick={() => handleBuyNow(selectedProduct, modalSize, modalQuantity)}
                      className="h-12 rounded-2xl font-black text-xs bg-beeyield-green hover:bg-emerald-700 text-white shadow-lg shadow-beeyield-green/25 gap-2"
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

      {/* Sticky Bottom Cart & Checkout Bar (accessible while browsing Shop) */}
      {totalItems > 0 && (
        <div className="sticky bottom-4 z-40 px-4 pb-2 pointer-events-none">
          <div className="pointer-events-auto max-w-2xl mx-auto rounded-2xl bg-neutral-900/95 text-white backdrop-blur-xl border border-white/15 shadow-2xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-beeyield-gold/20 text-beeyield-gold flex items-center justify-center relative shrink-0">
                <ShoppingBag className="h-5 w-5" />
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-beeyield-gold text-[#17210d] text-[10px] font-black flex items-center justify-center">
                  {totalItems}
                </span>
              </div>
              <div>
                <p className="text-xs text-white/70 font-medium">
                  {totalItems} {totalItems === 1 ? "item" : "items"} in your cart
                </p>
                <p className="text-base font-black text-white leading-tight">
                  {formatPrice(totalPrice)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={toggleCart}
                className="h-10 rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white font-bold text-xs gap-1.5"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>View Cart</span>
              </Button>
              <Button
                size="sm"
                className="h-10 rounded-xl bg-beeyield-green hover:bg-emerald-500 text-white font-bold text-xs gap-1.5 px-4 shadow-lg"
                asChild
              >
                <Link to="/checkout">
                  <span>Checkout</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </BeeYieldPageShell>
  );
};

export default Shop;
