import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Menu, X, ChevronDown, Shield, ShoppingBag } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getProducts } from "@/services/shopService";
import { useAuth } from "@/hooks/useAuth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { QuickLink as Link } from "./QuickLink";

/* ── Coloured nav "tiles" ─────────────────────────────────────────────
   Each top-level item gets its own brand tint. Idle = soft tint,
   active = solid brand fill. */
type TileTone = "green" | "gold" | "orange" | "teal";

const TILE_STYLES: Record<TileTone, { idle: string; active: string }> = {
  green: {
    idle: "bg-beeyield-green/10 text-beeyield-green-dark border-beeyield-green/20 hover:bg-beeyield-green/20",
    active: "bg-beeyield-green text-white border-beeyield-green shadow-[0_4px_14px_rgba(27,145,87,0.35)]",
  },
  gold: {
    idle: "bg-beeyield-gold/20 text-[#7a5a00] border-beeyield-gold/40 hover:bg-beeyield-gold/35",
    active: "bg-beeyield-gold text-[#17210d] border-beeyield-gold shadow-[0_4px_14px_rgba(244,208,63,0.45)]",
  },
  orange: {
    idle: "bg-beeyield-orange/12 text-[#b4531a] border-beeyield-orange/25 hover:bg-beeyield-orange/22",
    active: "bg-beeyield-orange text-white border-beeyield-orange shadow-[0_4px_14px_rgba(255,140,66,0.4)]",
  },
  teal: {
    idle: "bg-teal-500/10 text-teal-800 border-teal-500/20 hover:bg-teal-500/20",
    active: "bg-teal-600 text-white border-teal-600 shadow-[0_4px_14px_rgba(13,148,136,0.35)]",
  },
};

const tileClass = (tone: TileTone, active: boolean) =>
  `inline-flex items-center min-h-[36px] text-sm xl:text-[15px] font-semibold whitespace-nowrap transition-all px-3.5 py-1.5 rounded-full border outline-none ${active ? TILE_STYLES[tone].active : TILE_STYLES[tone].idle
  }`;

/* Light dropdown / panel item */
const menuItemClass = (active: boolean, size = "text-sm px-3 py-2.5") =>
  `flex items-center min-h-[36px] w-full cursor-pointer ${size} font-medium rounded-xl transition-colors ${active
    ? "bg-beeyield-green/10 text-beeyield-green-dark"
    : "text-neutral-700 hover:text-neutral-900 hover:bg-neutral-900/5"
  }`;

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPollinationOpen, setIsPollinationOpen] = useState(false);
  const pollinationRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const location = useLocation();
  const queryClient = useQueryClient();
  const { shopUser, beeyieldUser, cebaUser } = useAuth();
  const isShopOnlyUser = Boolean(shopUser && !beeyieldUser && !cebaUser);

  const openPollination = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsPollinationOpen(true);
  };

  const scheduleClosePollination = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setIsPollinationOpen(false);
      closeTimerRef.current = null;
    }, 120);
  };

  useEffect(() => {
    setIsPollinationOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (pollinationRef.current && !pollinationRef.current.contains(e.target as Node)) {
        setIsPollinationOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPollinationOpen(false);
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const isActive = (path: string) => location.pathname === path;
  const pollinationActive =
    isActive("/in-land-pollination") ||
    isActive("/precision-pollination") ||
    isActive("/crops-we-pollinate") ||
    isActive("/technology") ||
    isActive("/tools") ||
    isActive("/whatsapp");

  // Prefetch data helper
  const prefetchShop = () => {
    queryClient.prefetchQuery({
      queryKey: ['products'],
      queryFn: () => getProducts(),
      staleTime: 1000 * 60 * 5,
    });
  };

  const dropdownPanel =
    "bg-white/95 backdrop-blur-xl border border-neutral-200/80 rounded-2xl shadow-[0_20px_50px_rgba(23,33,13,0.12)] z-[100] text-neutral-900";
  const sectionLabel = "text-xs font-bold text-neutral-400 uppercase tracking-wide";
  const iconBtn = "h-9 w-9 sm:h-10 sm:w-10 inline-flex items-center justify-center hover:bg-neutral-900/5 rounded-full transition-all active:scale-95 group";

  return (
    <header className="sticky top-0 z-50 w-full px-2.5 sm:px-5 md:px-6 lg:px-8 pt-2 sm:pt-3 pb-1.5 sm:pb-2 pointer-events-none">
      <nav className="pointer-events-auto mx-auto flex h-12 sm:h-[60px] max-w-7xl items-center justify-between gap-2 rounded-full border border-white/80 bg-white/85 px-3 sm:px-5 lg:px-6 shadow-[0_8px_30px_rgba(23,33,13,0.08)] backdrop-blur-xl backdrop-saturate-150">
        {/* Left side - Perfect-fit Logo (all devices) */}
        <Link
          to="/"
          className="flex items-center gap-2.5 flex-shrink-0 transition-transform hover:scale-[1.02] active:scale-95 group"
          aria-label="BeeYield home"
        >
          <svg
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-7 w-7 lg:h-8 lg:w-8 flex-shrink-0 drop-shadow-sm"
            aria-hidden="true"
          >
            <circle cx="20" cy="20" r="18" fill="#F4D03F" />
            <circle cx="20" cy="20" r="10.5" fill="#1B9157" />
          </svg>
          <span className="text-lg lg:text-[21px] font-bold text-neutral-900 tracking-tight leading-none">
            BeeYield
          </span>
        </Link>

        {/* Center - Navigation Tiles (Desktop only) */}
        <div className="hidden lg:flex items-center gap-2 xl:gap-3">
          <div
            ref={pollinationRef}
            className="relative"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") openPollination();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") scheduleClosePollination();
            }}
          >
            <button
              type="button"
              onClick={() => setIsPollinationOpen((prev) => !prev)}
              aria-expanded={isPollinationOpen}
              aria-haspopup="menu"
              className={`flex items-center gap-1.5 cursor-pointer ${tileClass("green", pollinationActive)}`}
            >
              Pollination Intelligence
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-80 transition-transform duration-200 ${isPollinationOpen ? "rotate-180" : ""
                  }`}
              />
            </button>

            {isPollinationOpen && (
              <div
                role="menu"
                className="absolute left-1/2 -translate-x-1/2 top-full pt-2 z-[100]"
              >
                <div className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-xl border border-beeyield-green/20 p-1 shadow-[0_12px_30px_rgba(23,33,13,0.12)] animate-in fade-in slide-in-from-top-1 duration-150">
                  {[
                    { label: "In Land", to: "/in-land-pollination" },
                    { label: "In Hive", to: "/precision-pollination" },
                    { label: "Technology", to: "/technology" },
                    { label: "Ceba AI WhatsApp", to: "/whatsapp" },
                  ].map((item, idx) => {
                    const active = isActive(item.to);
                    return (
                      <div key={item.to} className="inline-flex items-center gap-1">
                        {idx > 0 && (
                          <span aria-hidden="true" className="h-3.5 w-px bg-neutral-200/90" />
                        )}
                        <Link
                          role="menuitem"
                          to={item.to}
                          onClick={() => setIsPollinationOpen(false)}
                          className={`rounded-full px-3.5 py-1.5 text-xs xl:text-[13px] font-semibold whitespace-nowrap transition-all ${active
                              ? "bg-beeyield-green text-white shadow-sm"
                              : "text-beeyield-green-dark hover:bg-beeyield-green/12"
                            }`}
                        >
                          {item.label}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <Link to="/diseases" className={tileClass("gold", isActive("/diseases"))}>
            Colony Health
          </Link>

          <Link to="/partners" className={tileClass("teal", isActive("/partners") || isActive("/pollination-solutions"))}>
            Partners
          </Link>

          <Link to="/shop" onPrefetch={prefetchShop} className={tileClass("orange", isActive("/shop"))}>
            Shop
          </Link>
        </div>

        {/* Right side - Primary CTA, Beekeeper Login & Menu (all devices) */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            to="/pollination-request"
            className={`inline-flex items-center justify-center min-h-[34px] sm:min-h-[38px] rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-bold whitespace-nowrap transition-all active:scale-95 shadow-sm ${
              isActive("/pollination-request")
                ? "bg-beeyield-green-dark text-white ring-2 ring-beeyield-green/35"
                : "bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-[0_4px_14px_rgba(27,145,87,0.3)]"
            }`}
          >
            <span className="sm:hidden">Request</span>
            <span className="hidden sm:inline">Request Pollination</span>
          </Link>

          {isShopOnlyUser ? (
            <Link
              to="/shop-dashboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-beeyield-green/10 hover:bg-beeyield-green/20 text-beeyield-green-dark border border-beeyield-green/25 px-3 py-1.5 text-xs sm:text-sm font-semibold transition-all active:scale-95 whitespace-nowrap"
              title="My Shop Account"
            >
              <ShoppingBag className="h-4 w-4 text-beeyield-green" />
              <span className="hidden sm:inline">My Shop</span>
            </Link>
          ) : (
            <Link
              to="/beeyield-dashboard"
              className={`inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[38px] rounded-full border px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all active:scale-95 group ${
                isActive("/beeyield-dashboard")
                  ? "bg-neutral-900 text-white border-neutral-900"
                  : "bg-neutral-900/5 hover:bg-beeyield-green/10 text-neutral-800 hover:text-beeyield-green-dark border-neutral-200/90 hover:border-beeyield-green/30"
              }`}
              aria-label="Beekeeper Login"
              title="Beekeeper Login"
            >
              <Shield className="h-4 w-4 text-beeyield-green shrink-0" />
              <span className="hidden xl:inline">Beekeeper Login</span>
              <span className="hidden md:inline xl:hidden">Login</span>
            </Link>
          )}

          {/* Navigation Directory Dropdown (Desktop / Laptop) */}
          <div className="hidden lg:block relative z-[200]">
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`${iconBtn} text-neutral-700 hover:text-neutral-900 outline-none flex items-center`}
                aria-label="Navigation Menu"
                title="Navigation Menu"
              >
                <Menu className="h-5 w-5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={12}
                className={`w-64 flex flex-col p-3.5 gap-1 max-h-[85vh] overflow-y-auto ${dropdownPanel}`}
              >
                <div className="px-3 py-1 mb-0.5">
                  <span className={sectionLabel}>Main Navigation</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {[
                    { label: 'Request Pollination', to: '/pollination-request' },
                    { label: 'Pollination Intelligence', to: '/crops-we-pollinate' },
                    { label: 'In Land', to: '/in-land-pollination' },
                    { label: 'In Hive', to: '/precision-pollination' },
                    { label: 'Technology', to: '/technology' },
                    { label: 'Ceba AI WhatsApp', to: '/whatsapp' },
                    { label: 'Colony Health', to: '/diseases' },
                    { label: 'Raw Honey', to: '/honey' },
                    { label: 'HoneyTrace QR', to: '/traceability' },
                    { label: 'Shop', to: '/shop' },
                    { label: 'Partners', to: '/partners' },
                  ].map((item) => (
                    <DropdownMenuItem key={item.to} asChild className="focus:bg-neutral-900/5 focus:text-neutral-900 rounded-xl transition-colors">
                      <Link to={item.to} className={menuItemClass(isActive(item.to), "text-[13px] px-3 py-2")}>
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </div>

                <div className="px-3 py-1 mt-2.5 mb-0.5 border-t border-neutral-200 pt-3">
                  <span className={sectionLabel}>Company</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {[
                    { label: 'Our Story', to: '/about' },
                    { label: 'Blogs', to: '/blogs' },
                    { label: 'Careers', to: '/careers' },
                    { label: 'Contact', to: '/contact' },
                    { label: 'ESG & Commitment', to: '/esg' },
                    { label: 'Impact', to: '/impact' },
                    { label: 'Media', to: '/media' },
                    { label: 'Team', to: '/team' },
                    { label: 'Panda Miti', to: '/panda-miti' },
                  ].map((item) => (
                    <DropdownMenuItem key={item.to} asChild className="focus:bg-neutral-900/5 focus:text-neutral-900 rounded-xl transition-colors">
                      <Link to={item.to} className={menuItemClass(isActive(item.to), "text-[12px] px-3 py-1.5")}>
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-label="Toggle menu"
            aria-expanded={isMenuOpen}
            className={`${iconBtn} lg:hidden text-neutral-800`}
          >
            {isMenuOpen ? (
              <X className="h-5 w-5 sm:h-6 sm:w-6" />
            ) : (
              <Menu className="h-5 w-5 sm:h-6 sm:w-6" />
            )}
          </button>
        </div>
      </nav>

      {/* Expanded Menu (Mobile / Tablet) */}
      {isMenuOpen && (
        <>
          {/* Backdrop */}
          <div
            className="pointer-events-auto fixed inset-0 bg-neutral-900/20 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setIsMenuOpen(false)}
          />

          {/* Menu Panel */}
          <div className="pointer-events-auto fixed right-3 sm:right-5 top-[4.75rem] z-50 w-[calc(100%-1.5rem)] sm:w-80 max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-3xl bg-white/95 backdrop-blur-2xl border border-neutral-200/80 p-4 sm:p-6 shadow-2xl animate-in fade-in slide-in-from-top-2 lg:hidden text-neutral-900">
            {/* Primary Action CTA */}
            <div className="pb-4 border-b border-neutral-200">
              <Link
                to="/pollination-request"
                onClick={() => setIsMenuOpen(false)}
                className="flex items-center justify-center w-full min-h-[44px] rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm px-4 py-2.5 shadow-md shadow-beeyield-green/25 transition-colors"
              >
                Request Pollination
              </Link>
            </div>

            {/* Main Navigation Section — coloured tiles */}
            <div className="flex flex-col gap-2 py-4 border-b border-neutral-200">
              <span className="text-xs uppercase tracking-wider text-neutral-400 px-1 py-1 font-bold">Main Navigation</span>
              <Link
                to="/crops-we-pollinate"
                onClick={() => setIsMenuOpen(false)}
                className={`${tileClass("green", isActive("/crops-we-pollinate"))} w-full rounded-xl min-h-[40px] py-2.5`}
              >
                Pollination Intelligence
              </Link>

              <div className="flex flex-col gap-1 pl-3 border-l-2 border-beeyield-green/30 ml-3">
                <Link
                  to="/in-land-pollination"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/in-land-pollination"), "text-sm px-3 py-2")}
                >
                  In Land
                </Link>
                <Link
                  to="/precision-pollination"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/precision-pollination"), "text-sm px-3 py-2")}
                >
                  In Hive
                </Link>
                <Link
                  to="/technology"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/technology") || isActive("/tools"), "text-sm px-3 py-2")}
                >
                  Technology
                </Link>
                <Link
                  to="/whatsapp"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/whatsapp"), "text-sm px-3 py-2")}
                >
                  Ceba AI WhatsApp
                </Link>
              </div>

              <Link
                to="/diseases"
                onClick={() => setIsMenuOpen(false)}
                className={`${tileClass("gold", isActive("/diseases"))} w-full rounded-xl min-h-[40px] py-2.5`}
              >
                Colony Health
              </Link>
              <Link
                to="/partners"
                onClick={() => setIsMenuOpen(false)}
                className={`${tileClass("teal", isActive("/partners") || isActive("/pollination-solutions"))} w-full rounded-xl min-h-[40px] py-2.5`}
              >
                Partners
              </Link>
              <Link
                to="/shop"
                onPrefetch={prefetchShop}
                onClick={() => setIsMenuOpen(false)}
                className={`${tileClass("orange", isActive("/shop"))} w-full rounded-xl min-h-[40px] py-2.5`}
              >
                Shop
              </Link>
              <div className="flex flex-col gap-1 pl-3 border-l-2 border-beeyield-orange/30 ml-3">
                <Link
                  to="/honey"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/honey"), "text-sm px-3 py-2")}
                >
                  Raw Honey
                </Link>
                <Link
                  to="/traceability"
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive("/traceability"), "text-sm px-3 py-2")}
                >
                  HoneyTrace QR
                </Link>
              </div>
            </div>

            {/* Beekeeper Portal / Shop Account Link */}
            <div className="flex flex-col space-y-1 py-4 border-b border-neutral-200">
              <span className="text-xs uppercase tracking-wider text-neutral-400 px-3 py-1 font-bold">Portal</span>
              {isShopOnlyUser ? (
                <Link
                  to="/shop-dashboard"
                  onClick={() => setIsMenuOpen(false)}
                  className={`text-sm font-bold rounded-xl px-3 py-3 transition-all bg-beeyield-green/10 hover:bg-beeyield-green/15 text-beeyield-green-dark border border-beeyield-green/25 flex items-center justify-between shadow-sm ${isActive("/shop-dashboard") ? "ring-2 ring-beeyield-green" : ""}`}
                >
                  My Shop
                  <ShoppingBag className="h-4 w-4 text-beeyield-green" />
                </Link>
              ) : (
                <Link
                  to="/beeyield-dashboard"
                  onClick={() => setIsMenuOpen(false)}
                  className={`text-sm font-bold rounded-xl px-3 py-3 transition-all bg-beeyield-green/10 hover:bg-beeyield-green/15 text-beeyield-green-dark border border-beeyield-green/25 flex items-center justify-between shadow-sm ${isActive("/beeyield-dashboard") ? "ring-2 ring-beeyield-green" : ""}`}
                >
                  Beekeeper Login
                  <Shield className="h-4 w-4 text-beeyield-green" />
                </Link>
              )}
            </div>

            {/* Company Directory */}
            <div className="flex flex-col space-y-1 pt-4">
              <span className="text-xs uppercase tracking-wider text-neutral-400 px-3 py-1 font-bold">Company</span>
              {[
                { label: 'Our Story', to: '/about' },
                { label: 'Impact', to: '/impact' },
                { label: 'ESG & Commitment', to: '/esg' },
                { label: 'Team', to: '/team' },
                { label: 'Panda Miti', to: '/panda-miti' },
                { label: 'Careers', to: '/careers' },
                { label: 'Media', to: '/media' },
                { label: 'Blogs', to: '/blogs' },
                { label: 'Contact', to: '/contact' },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setIsMenuOpen(false)}
                  className={menuItemClass(isActive(item.to), "text-sm px-3 py-2")}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </>
      )}
    </header>
  );
};

export default Header;
