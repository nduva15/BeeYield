import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deferAfterPaint } from "@/lib/yieldToMain";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CreditCard,
  Heart,
  LogIn,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  Search,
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
import { cn } from "@/lib/utils";
import type { ShopNavGroup, ShopNavItem, ShopTabType } from "./types";

export interface ShopDashboardHeaderProps {
  activeTab: ShopTabType;
  onSelectTab: (tab: ShopTabType) => void;
  navGroups: ShopNavGroup[];
  currentTabItem: ShopNavItem;
  cartCount: number;
  ordersCount: number;
  addressesCount: number;
  paymentsCount: number;
  wishlistCount: number;
  isAuthenticated: boolean;
  shopUser: {
    full_name?: string;
    email?: string;
    avatar_url?: string;
    role?: string;
  } | null;
  loading: boolean;
  embedded?: boolean;
  onClose?: () => void;
  onRefresh: () => void;
  onOpenCeba: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

function getUserInitials(fullName?: string, email?: string): string {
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
  navGroups,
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
  onClose,
  onRefresh,
  onOpenCeba,
  onOpenSignIn,
  onSignOut,
}: ShopDashboardHeaderProps) {
  const [open, setOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const cancelMenuRef = useRef<(() => void) | null>(null);
  const cancelAccountRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [shopUser?.avatar_url]);

  useEffect(() => {
    return () => {
      cancelMenuRef.current?.();
      cancelAccountRef.current?.();
    };
  }, []);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    cancelMenuRef.current?.();
    cancelMenuRef.current = deferAfterPaint(() => {
      cancelMenuRef.current = null;
      startTransition(() => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearchQuery("");
        }
      });
    });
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

  const filteredNavGroups = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) return navGroups;

    return navGroups
      .map((group) => {
        const groupMatches = group.title.toLowerCase().includes(normalized);
        const items = groupMatches
          ? group.items
          : group.items.filter(
              (item) =>
                item.label.toLowerCase().includes(normalized) ||
                item.description.toLowerCase().includes(normalized),
            );
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [navGroups, searchQuery]);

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

  const handleSelectNav = useCallback(
    (tab: ShopTabType) => {
      cancelMenuRef.current?.();
      startTransition(() => {
        setOpen(false);
        setSearchQuery("");
      });
      deferAfterPaint(() => {
        onSelectTab(tab);
      });
    },
    [onSelectTab],
  );

  return (
    <header className="sticky top-0 z-40 w-full h-16 bg-white border-b border-neutral-200/80">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* FAR LEFT: Fixed All-Pages Dropdown + Minimal Wordmark */}
        <div className="flex items-center gap-3 min-w-0">
          <DropdownMenu modal={false} open={open} onOpenChange={handleOpenChange}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`All Pages: ${currentTabItem.label}`}
                className={cn(
                  "group inline-flex items-center gap-2.5 h-10 pl-1.5 pr-3 rounded-xl border bg-white text-left transition-colors touch-manipulation cursor-pointer select-none",
                  "border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
                  "hover:bg-neutral-50/90 hover:border-neutral-300/90",
                  "focus:outline-none focus-visible:ring-2 focus-visible:ring-beeyield-green/20 focus-visible:border-beeyield-green",
                  open && "border-beeyield-green/60 bg-neutral-50/70 ring-2 ring-beeyield-green/10",
                )}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-beeyield-green border border-emerald-200/70 pointer-events-none">
                  <CurrentIcon className="h-4 w-4" />
                </span>
                <span className="flex flex-col min-w-0 max-w-[132px] sm:max-w-[180px] pointer-events-none">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-neutral-500 leading-none">
                    All Pages
                  </span>
                  <span className="text-sm font-semibold tracking-tight text-neutral-900 leading-tight truncate mt-0.5">
                    {currentTabItem.label}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-neutral-400 transition-transform duration-150 group-hover:text-neutral-600 pointer-events-none",
                    open && "rotate-180 text-beeyield-green",
                  )}
                />
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent
              align="start"
              sideOffset={8}
              onOpenAutoFocus={(e) => e.preventDefault()}
              className="w-[min(calc(100vw-24px),340px)] rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-xl max-h-[78vh] overflow-y-auto z-[120]"
            >
              {/* Search Filter */}
              <div
                className="relative mb-2"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Search all pages..."
                  aria-label="Search all pages"
                  className="w-full h-9 rounded-xl border border-neutral-200 bg-[#FAFAF8] pl-9 pr-8 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery("");
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Grouped Navigation Items */}
              {filteredNavGroups.length === 0 ? (
                <div className="py-8 px-4 text-center">
                  <p className="text-sm font-medium text-neutral-700 mb-0.5">
                    No pages found
                  </p>
                  <p className="text-xs text-neutral-500 mb-0">
                    Try a different keyword.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredNavGroups.map((group, groupIndex) => (
                    <div key={group.title}>
                      {groupIndex > 0 && (
                        <DropdownMenuSeparator className="my-2 bg-neutral-100" />
                      )}
                      <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                        {group.title}
                      </div>
                      <div className="space-y-0.5">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = item.id === activeTab;
                          const hasBadge =
                            typeof item.badge === "number" && item.badge > 0;

                          return (
                            <DropdownMenuItem
                              key={item.id}
                              onSelect={() => handleSelectNav(item.id)}
                              className={cn(
                                "flex items-center gap-3 rounded-xl px-2.5 py-2 cursor-pointer transition-colors border",
                                isActive
                                  ? "bg-emerald-50/90 border-emerald-200/80 text-emerald-900 focus:bg-emerald-50 focus:text-emerald-900"
                                  : "border-transparent text-neutral-800 hover:bg-neutral-50 focus:bg-neutral-50 focus:text-neutral-900",
                              )}
                            >
                              <span
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
                                  isActive
                                    ? "bg-white border-emerald-200 text-beeyield-green shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                                    : "bg-[#FAFAF8] border-neutral-200/70 text-neutral-600",
                                )}
                              >
                                <Icon className="h-4 w-4" />
                              </span>

                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "text-sm truncate",
                                      isActive
                                        ? "font-semibold text-emerald-900"
                                        : "font-medium text-neutral-900",
                                    )}
                                  >
                                    {item.label}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    "block text-xs truncate mt-0.5",
                                    isActive
                                      ? "text-emerald-700"
                                      : "text-neutral-500",
                                  )}
                                >
                                  {item.description}
                                </span>
                              </span>

                              <span className="flex items-center gap-1.5 shrink-0">
                                {hasBadge && (
                                  <span
                                    className={cn(
                                      "inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums",
                                      isActive
                                        ? "bg-beeyield-green text-white"
                                        : "bg-neutral-100 text-neutral-700",
                                    )}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                                {isActive && (
                                  <Check className="h-4 w-4 text-beeyield-green" />
                                )}
                              </span>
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

          {/* Subtle Divider + Minimal BeeYield My Account Wordmark (md+) */}
          <div
            className="hidden md:block h-6 w-px bg-neutral-200/80 shrink-0"
            aria-hidden="true"
          />
          <div className="hidden md:flex items-center gap-2.5 min-w-0 select-none">
            <span
              className="h-2.5 w-2.5 rounded-full bg-beeyield-green ring-4 ring-emerald-50 shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold tracking-tight text-neutral-900 whitespace-nowrap">
              BeeYield
            </span>
            <span className="text-xs font-medium text-neutral-500 whitespace-nowrap">
              My Account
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
              "relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border text-xs sm:text-sm font-medium transition-colors",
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
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border border-amber-200/80 bg-amber-50 hover:bg-amber-100/80 text-amber-700 text-xs sm:text-sm font-medium transition-colors"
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
            className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 disabled:opacity-60 transition-colors"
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
                      src={shopUser?.avatar_url}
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
                onOpenAutoFocus={(e) => e.preventDefault()}
                className="w-64 rounded-2xl border border-neutral-200 bg-white p-2 shadow-xl z-[120]"
              >
                <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#FAFAF8] border border-neutral-200/60 mb-1.5">
                  {showAvatarImage ? (
                    <img
                      src={shopUser?.avatar_url}
                      alt={displayName}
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
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-all active:scale-[0.99]"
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
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-500 hover:text-neutral-900 transition-colors"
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
