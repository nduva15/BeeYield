import React, { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  CreditCard,
  Heart,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Package,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deferAfterPaint } from "@/lib/yieldToMain";
import { cn } from "@/lib/utils";
import type { ShopNavItem, ShopTabType } from "./types";

export interface ShopDashboardHeaderProps {
  activeTab: ShopTabType;
  onSelectTab: (tab: ShopTabType) => void;
  currentTabItem: ShopNavItem;
  cartCount: number;
  ordersCount: number;
  addressesCount: number;
  paymentsCount: number;
  wishlistCount: number;
  isAuthenticated: boolean;
  shopUser: {
    full_name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
    role?: string | null;
  } | null;
  loading: boolean;
  embedded?: boolean;
  onOpenMobileSidebar?: () => void;
  onClose?: () => void;
  onRefresh: () => void;
  onOpenCeba: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

function getUserInitials(fullName?: string | null, email?: string | null): string {
  const source = (fullName || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const emailPrefix = (email || "").split("@")[0]?.trim();
  if (emailPrefix) {
    return emailPrefix.slice(0, 2).toUpperCase();
  }
  return "BY";
}

const ShopDashboardHeader = React.memo(function ShopDashboardHeader({
  activeTab,
  onSelectTab,
  currentTabItem,
  cartCount,
  ordersCount,
  addressesCount,
  paymentsCount,
  wishlistCount,
  isAuthenticated,
  shopUser,
  loading,
  embedded = false,
  onOpenMobileSidebar,
  onClose,
  onRefresh,
  onOpenCeba,
  onOpenSignIn,
  onSignOut,
}: ShopDashboardHeaderProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const cancelAccountRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [shopUser?.avatar_url]);

  useEffect(() => {
    return () => {
      cancelAccountRef.current?.();
    };
  }, []);

  const handleAccountOpenChange = useCallback((nextOpen: boolean) => {
    cancelAccountRef.current?.();
    cancelAccountRef.current = deferAfterPaint(() => {
      cancelAccountRef.current = null;
      startTransition(() => {
        setAccountMenuOpen(nextOpen);
      });
    });
  }, []);

  const CurrentIcon = currentTabItem.icon;
  const displayName = shopUser?.full_name?.trim() || "BeeYield Account";
  const displayEmail = shopUser?.email?.trim() || "";
  const initials = getUserInitials(shopUser?.full_name, shopUser?.email);
  const showAvatarImage = Boolean(shopUser?.avatar_url && !avatarFailed);

  const accountQuickLinks: Array<{
    tab: ShopTabType;
    label: string;
    icon: typeof Package;
    count?: number;
  }> = [
    { tab: "orders", label: "Orders", icon: Package, count: ordersCount },
    { tab: "addresses", label: "Addresses", icon: MapPin, count: addressesCount },
    { tab: "payments", label: "Payments", icon: CreditCard, count: paymentsCount },
    { tab: "wishlist", label: "Wishlist", icon: Heart, count: wishlistCount },
    { tab: "profile", label: "Profile", icon: User },
  ];

  return (
    <header className="sticky top-0 z-40 w-full h-16 bg-white border-b border-neutral-200/80">
      <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* FAR LEFT: Mobile Sidebar Toggle + Brand + Active Section */}
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-700 transition-colors cursor-pointer touch-manipulation shrink-0"
            >
              <Menu className="h-4 w-4 pointer-events-none" />
            </button>
          )}

          <div className="flex items-center gap-2.5 min-w-0 select-none">
            <span
              className="h-2.5 w-2.5 rounded-full bg-beeyield-green ring-4 ring-emerald-50 shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold tracking-tight text-neutral-900 whitespace-nowrap">
              BeeYield
            </span>
            <span className="hidden sm:inline text-xs font-medium text-neutral-500 whitespace-nowrap">
              Shop Account
            </span>
          </div>

          <div
            className="hidden md:block h-5 w-px bg-neutral-200/80 shrink-0"
            aria-hidden="true"
          />

          <div className="hidden md:inline-flex items-center gap-2 min-w-0 px-2.5 py-1 rounded-lg bg-emerald-50/70 border border-emerald-200/60">
            <CurrentIcon className="h-3.5 w-3.5 text-beeyield-green shrink-0" />
            <span className="text-xs font-semibold text-emerald-900 truncate">
              {currentTabItem.label}
            </span>
          </div>
        </div>

        {/* FAR RIGHT: Clean, Spacious Utility Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Subtle Back to Shop Link */}
          <Link
            to="/shop"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-700 hover:text-neutral-900 text-xs sm:text-sm font-medium transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
            <span className="sm:hidden">Shop</span>
            <span className="hidden sm:inline">Back to Shop</span>
          </Link>

          {/* Compact Cart Button */}
          <button
            type="button"
            onClick={() => onSelectTab("checkout")}
            aria-label={
              cartCount > 0 ? `Cart (${cartCount} items)` : "Open cart"
            }
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer touch-manipulation",
              activeTab === "checkout"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-800",
            )}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Cart</span>
            {cartCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-beeyield-green text-white text-[10px] font-semibold leading-none tabular-nums">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </button>

          {/* Compact Ask CEBA Warm Amber Pill */}
          <button
            type="button"
            onClick={onOpenCeba}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border border-amber-200/80 bg-amber-50 hover:bg-amber-100/80 text-amber-700 text-xs sm:text-sm font-medium transition-colors cursor-pointer touch-manipulation"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Ask CEBA</span>
            <span className="sm:hidden">CEBA</span>
          </button>

          {/* Compact Refresh Icon Button */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh dashboard"
            title="Refresh"
            className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 disabled:opacity-60 transition-colors cursor-pointer touch-manipulation"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </button>

          {/* Customer Account Avatar Dropdown OR Sign In CTA */}
          {isAuthenticated ? (
            <DropdownMenu
              modal={false}
              open={accountMenuOpen}
              onOpenChange={handleAccountOpenChange}
            >
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="inline-flex items-center gap-1.5 h-9 pl-1 pr-1.5 sm:pr-2 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-beeyield-green/20 focus-visible:border-beeyield-green touch-manipulation cursor-pointer select-none"
                >
                  {showAvatarImage ? (
                    <img
                      src={shopUser?.avatar_url || undefined}
                      alt={displayName}
                      decoding="async"
                      onError={() => setAvatarFailed(true)}
                      className="h-7 w-7 rounded-lg object-cover border border-neutral-200/80 pointer-events-none select-none"
                    />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-beeyield-green border border-emerald-200/70 text-xs font-semibold pointer-events-none">
                      {initials}
                    </span>
                  )}
                  <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-neutral-400 pointer-events-none" />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-64 rounded-2xl border border-neutral-200 bg-white p-2 shadow-xl z-[120]"
              >
                <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#FAFAF8] border border-neutral-200/60 mb-1.5">
                  {showAvatarImage ? (
                    <img
                      src={shopUser?.avatar_url || undefined}
                      alt={displayName}
                      decoding="async"
                      onError={() => setAvatarFailed(true)}
                      className="h-9 w-9 rounded-xl object-cover border border-neutral-200/80 shrink-0"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-beeyield-green border border-emerald-200/70 text-xs font-semibold">
                      {initials}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-neutral-900 truncate mb-0">
                      {displayName}
                    </p>
                    {displayEmail && (
                      <p className="text-xs text-neutral-500 truncate mb-0">
                        {displayEmail}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-0.5">
                  {accountQuickLinks.map((link) => {
                    const LinkIcon = link.icon;
                    const isActive = activeTab === link.tab;
                    const hasCount =
                      typeof link.count === "number" && link.count > 0;

                    return (
                      <DropdownMenuItem
                        key={link.tab}
                        onSelect={() => onSelectTab(link.tab)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-sm cursor-pointer transition-colors",
                          isActive
                            ? "bg-emerald-50 text-emerald-700 font-medium focus:bg-emerald-50 focus:text-emerald-700"
                            : "text-neutral-700 hover:bg-neutral-50 focus:bg-neutral-50 focus:text-neutral-900",
                        )}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <LinkIcon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              isActive
                                ? "text-beeyield-green"
                                : "text-neutral-500",
                            )}
                          />
                          <span className="truncate">{link.label}</span>
                        </span>
                        {hasCount && (
                          <span
                            className={cn(
                              "inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums",
                              isActive
                                ? "bg-beeyield-green text-white"
                                : "bg-neutral-100 text-neutral-600",
                            )}
                          >
                            {link.count}
                          </span>
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </div>

                <DropdownMenuSeparator className="my-1.5 bg-neutral-100" />

                <DropdownMenuItem
                  onSelect={onSignOut}
                  className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-rose-600 cursor-pointer hover:bg-rose-50 focus:bg-rose-50 focus:text-rose-700"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Sign Out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-colors active:scale-[0.99] cursor-pointer touch-manipulation"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              <span>Sign In</span>
            </button>
          )}

          {/* Optional Close Button (only when !embedded && onClose) */}
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dashboard"
              title="Close"
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer touch-manipulation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
});

export default ShopDashboardHeader;
