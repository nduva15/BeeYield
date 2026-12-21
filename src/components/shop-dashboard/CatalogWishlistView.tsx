import React, { useMemo } from "react";
import {
  ArrowRight,
  Heart,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import type { Product, WishlistItem } from "./types";

export interface CatalogViewProps {
  products: Product[];
  loading: boolean;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  category: string;
  onCategoryChange: (val: string) => void;
  selectedVariants: Record<string, number>;
  onSelectVariant: (productId: string, variantIndex: number) => void;
  onAddToCart: (product: Product, variantIndex: number) => void;
  onToggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  onGoToCheckout: () => void;
  cartCount: number;
}

export interface WishlistViewProps {
  wishlist: WishlistItem[];
  onMoveToCart: (item: WishlistItem) => void;
  onRemoveWishlist: (productId: string) => void;
  onBrowseProducts: () => void;
}

function formatCategoryLabel(value: string): string {
  const cleaned = value.replace(/[_-]+/g, " ").trim();
  if (!cleaned) return "General";
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  products,
  loading,
  searchQuery,
  onSearchQueryChange,
  category,
  onCategoryChange,
  selectedVariants,
  onSelectVariant,
  onAddToCart,
  onToggleWishlist,
  isInWishlist,
  onGoToCheckout,
  cartCount,
}) => {
  const activeCategory = (category || "all").toLowerCase();

  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const product of products) {
      const raw = (product.category || "").trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, raw);
      }
    }
    return Array.from(seen.entries()).map(([id, raw]) => ({
      id,
      raw,
      label: formatCategoryLabel(raw),
    }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return products.filter((product) => {
      const productCategory = (product.category || "").trim().toLowerCase();
      if (activeCategory !== "all" && productCategory !== activeCategory) {
        return false;
      }

      if (!query) return true;

      return (
        product.name.toLowerCase().includes(query) ||
        (product.description || "").toLowerCase().includes(query) ||
        productCategory.includes(query) ||
        (product.floral_source || "").toLowerCase().includes(query) ||
        (product.origin_region || "").toLowerCase().includes(query)
      );
    });
  }, [products, activeCategory, searchQuery]);

  const hasActiveFilters = Boolean(searchQuery.trim()) || activeCategory !== "all";

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
              Shop Catalog
            </h1>
            <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums">
              {products.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Explore pure Kenyan honey, smart apiary hardware, and beekeeping essentials.
          </p>
        </div>

        {cartCount > 0 && (
          <button
            type="button"
            onClick={onGoToCheckout}
            className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl bg-beeyield-green px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99] sm:self-auto"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Cart</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/20 px-1.5 text-xs font-semibold tabular-nums">
              {cartCount}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Search & Category Pills */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search products or origins..."
            aria-label="Search products"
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
          <button
            type="button"
            onClick={() => onCategoryChange("all")}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
              activeCategory === "all"
                ? "border-neutral-900 bg-neutral-900 text-white shadow-xs"
                : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
            }`}
          >
            All
          </button>
          {categories.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.raw)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                  isActive
                    ? "border-neutral-900 bg-neutral-900 text-white shadow-xs"
                    : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && products.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((skeleton) => (
            <div
              key={skeleton}
              className="animate-pulse overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="aspect-[4/3] bg-neutral-100" />
              <div className="space-y-3 p-5">
                <div className="h-3 w-20 rounded bg-neutral-100" />
                <div className="h-5 w-3/4 rounded bg-neutral-100" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-full rounded bg-neutral-100" />
                  <div className="h-3.5 w-2/3 rounded bg-neutral-100" />
                </div>
                <div className="flex items-center justify-between pt-3">
                  <div className="h-5 w-24 rounded bg-neutral-100" />
                  <div className="h-10 w-28 rounded-xl bg-neutral-100" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl border border-neutral-200/80 bg-white px-6 py-14 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] text-neutral-500">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold tracking-tight text-neutral-900">
            No products found
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-neutral-600">
            {hasActiveFilters
              ? "No products match your current search or category filter."
              : "Our catalog is currently being updated. Please check back shortly."}
          </p>
          {hasActiveFilters && (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange("");
                  onCategoryChange("all");
                }}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>
      ) : (
        /* 3-Column Product Grid */
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => {
            const variants = product.variants || [];
            const rawIndex = selectedVariants[product.id] ?? 0;
            const variantIndex =
              rawIndex >= 0 && rawIndex < variants.length ? rawIndex : 0;
            const activeVariant = variants[variantIndex];
            const isSoldOut = activeVariant
              ? !activeVariant.is_available || activeVariant.stock_quantity <= 0
              : !product.is_active;
            const price = activeVariant?.price_kes ?? 0;
            const wishlisted = isInWishlist(product.id);
            const coverImage = product.images?.[0];

            return (
              <article
                key={product.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:border-neutral-300/90 hover:shadow-[0_6px_20px_rgba(0,0,0,0.04)]"
              >
                {/* Product Image */}
                <div className="relative aspect-[4/3] overflow-hidden border-b border-neutral-100 bg-[#FAFAF8]">
                  {coverImage ? (
                    <img
                      src={coverImage}
                      alt={product.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-neutral-300">
                      <Package className="h-10 w-10" />
                    </div>
                  )}

                  {/* Top-left badge or Sold Out pill */}
                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                    {isSoldOut ? (
                      <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 shadow-xs backdrop-blur-xs">
                        Sold Out
                      </span>
                    ) : (
                      product.badge && (
                        <span className="inline-flex items-center rounded-full border border-neutral-200/80 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-neutral-800 shadow-xs backdrop-blur-xs">
                          {product.badge}
                        </span>
                      )
                    )}
                  </div>

                  {/* Wishlist Heart Button */}
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={
                      wishlisted
                        ? `Remove ${product.name} from wishlist`
                        : `Save ${product.name} to wishlist`
                    }
                    aria-pressed={wishlisted}
                    className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200/80 bg-white/95 text-neutral-500 shadow-xs backdrop-blur-xs transition-all hover:scale-105 hover:text-rose-500"
                  >
                    <Heart
                      className={`h-4 w-4 transition-colors ${
                        wishlisted ? "fill-rose-500 text-rose-500" : ""
                      }`}
                    />
                  </button>
                </div>

                {/* Product Body */}
                <div className="flex flex-1 flex-col p-5">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-beeyield-green">
                    {formatCategoryLabel(product.category)}
                  </span>

                  <h2 className="mt-1 line-clamp-1 text-base font-semibold tracking-tight text-neutral-900">
                    {product.name}
                  </h2>

                  <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-neutral-600">
                    {product.description || "Pure, traceable BeeYield harvest product."}
                  </p>

                  {/* Variant Selector */}
                  {variants.length > 1 && (
                    <div className="mt-4">
                      <span className="text-xs text-neutral-500">Size</span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {variants.map((variant, idx) => {
                          const isSelected = idx === variantIndex;
                          const variantUnavailable =
                            !variant.is_available || variant.stock_quantity <= 0;

                          return (
                            <button
                              key={variant.id || `${product.id}-v-${idx}`}
                              type="button"
                              onClick={() => onSelectVariant(product.id, idx)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-all ${
                                isSelected
                                  ? "border-beeyield-green bg-emerald-50 text-emerald-700"
                                  : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50"
                              } ${variantUnavailable ? "line-through opacity-55" : ""}`}
                            >
                              {variant.size}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Price & Action Footer */}
                  <div className="mt-auto pt-5">
                    <div className="flex items-center justify-between gap-3 border-t border-neutral-100 pt-4">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-neutral-900 tabular-nums">
                          KES {price.toLocaleString()}
                        </p>
                        {variants.length === 1 && activeVariant?.size && (
                          <p className="text-xs text-neutral-500">
                            {activeVariant.size}
                          </p>
                        )}
                      </div>

                      {isSoldOut ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex h-10 shrink-0 cursor-not-allowed items-center justify-center rounded-xl border border-neutral-200 bg-neutral-100 px-4 text-sm font-medium text-neutral-400"
                        >
                          Sold Out
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddToCart(product, variantIndex)}
                          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-beeyield-green px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
                        >
                          <Plus className="h-4 w-4" />
                          Add to Cart
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const WishlistView: React.FC<WishlistViewProps> = ({
  wishlist,
  onMoveToCart,
  onRemoveWishlist,
  onBrowseProducts,
}) => {
  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
              Saved Items
            </h1>
            <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums">
              {wishlist.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Your saved favorites, ready to move into your cart anytime.
          </p>
        </div>

        {wishlist.length > 0 && (
          <button
            type="button"
            onClick={onBrowseProducts}
            className="inline-flex h-10 items-center gap-1.5 self-start rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 sm:self-auto"
          >
            Continue Shopping
            <ArrowRight className="h-4 w-4 text-neutral-400" />
          </button>
        )}
      </div>

      {/* Empty State */}
      {wishlist.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white px-6 py-14 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] text-neutral-500">
            <Heart className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold tracking-tight text-neutral-900">
            Your wishlist is empty
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-neutral-600">
            Tap the heart icon on any product in the catalog to save it here for later.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={onBrowseProducts}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-beeyield-green px-5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
            >
              <ShoppingBag className="h-4 w-4" />
              Browse Products
            </button>
          </div>
        </div>
      ) : (
        /* Saved Items Grid */
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {wishlist.map((item) => {
            const isSoldOut = item.inStock === false;

            return (
              <article
                key={item.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:border-neutral-300/90 hover:shadow-[0_6px_20px_rgba(0,0,0,0.04)]"
              >
                {/* Product Image */}
                <div className="relative aspect-[4/3] overflow-hidden border-b border-neutral-100 bg-[#FAFAF8]">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-neutral-300">
                      <Package className="h-10 w-10" />
                    </div>
                  )}

                  {isSoldOut && (
                    <span className="absolute left-3 top-3 inline-flex items-center rounded-full border border-neutral-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 shadow-xs backdrop-blur-xs">
                      Sold Out
                    </span>
                  )}
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col p-5">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-beeyield-green">
                    {formatCategoryLabel(item.category)}
                  </span>

                  <h2 className="mt-1 line-clamp-1 text-base font-semibold tracking-tight text-neutral-900">
                    {item.name}
                  </h2>

                  {item.description && (
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-neutral-600">
                      {item.description}
                    </p>
                  )}

                  <div className="mt-auto pt-5">
                    <p className="text-base font-semibold text-neutral-900 tabular-nums">
                      KES {(item.price || 0).toLocaleString()}
                    </p>

                    <div className="mt-3.5 flex items-center gap-2.5 border-t border-neutral-100 pt-4">
                      {isSoldOut ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex h-10 flex-1 cursor-not-allowed items-center justify-center rounded-xl border border-neutral-200 bg-neutral-100 px-4 text-sm font-medium text-neutral-400"
                        >
                          Sold Out
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMoveToCart(item)}
                          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-beeyield-green px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-beeyield-green-dark active:scale-[0.99]"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          Move to Cart
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemoveWishlist(item.id)}
                        aria-label={`Remove ${item.name} from saved items`}
                        title="Remove from saved items"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200/80 text-rose-600 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
