import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Menu, X, ChevronDown, ShoppingBag, Shield } from "lucide-react";
import { Button } from "./ui/button";
import { useCart } from "@/contexts/CartContext";
import { useQueryClient } from "@tanstack/react-query";
import { getProducts } from "@/services/shopService";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { QuickLink as Link } from "./QuickLink";

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const location = useLocation();
  const { toggleCart, getTotalItems } = useCart();
  const queryClient = useQueryClient();

  const isActive = (path: string) => location.pathname === path;

  // Prefetch data helper
  const prefetchShop = () => {
    queryClient.prefetchQuery({
      queryKey: ['products'],
      queryFn: () => getProducts(),
      staleTime: 1000 * 60 * 5,
    });
  };

  return (
    <header className="sticky top-0 z-50 w-full px-3 sm:px-5 md:px-6 lg:px-8 pt-3 pb-2 pointer-events-none">
      <nav className="pointer-events-auto mx-auto flex h-14 sm:h-[60px] max-w-6xl items-center justify-between rounded-full border border-white/12 bg-[#1f2912]/90 px-4 sm:px-6 lg:px-8 shadow-[0_10px_30px_rgba(0,0,0,0.22)] backdrop-blur-xl">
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
          <span className="text-lg lg:text-[21px] font-bold text-white tracking-tight leading-none">
            BeeYield
          </span>
        </Link>

        {/* Center - Navigation Links (Desktop only) */}
        <div className="hidden lg:flex items-center gap-2 xl:gap-5">
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`flex items-center gap-1 text-sm xl:text-[15px] font-medium whitespace-nowrap transition-colors px-3 py-1.5 rounded-full outline-none ${
                isActive("/in-land-pollination") || isActive("/precision-pollination") || isActive("/crops-we-pollinate")
                  ? "text-beeyield-gold bg-white/10"
                  : "text-white/90 hover:text-white hover:bg-white/10"
              }`}
            >
              Pollination Intelligence
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="center"
              sideOffset={12}
              className="w-56 flex flex-col p-2.5 bg-[#1b2410]/95 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl z-[100] gap-1 text-white"
            >
              <div className="px-3 py-1 mb-0.5">
                <span className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em]">
                  Pollination Intelligence
                </span>
              </div>
              <DropdownMenuItem asChild className="focus:bg-white/10 focus:text-white rounded-xl transition-colors">
                <Link
                  to="/in-land-pollination"
                  className={`w-full cursor-pointer px-3 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                    isActive("/in-land-pollination")
                      ? "text-beeyield-gold bg-white/10"
                      : "text-white/90 hover:text-white hover:bg-white/10"
                  }`}
                >
                  In Land
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="focus:bg-white/10 focus:text-white rounded-xl transition-colors">
                <Link
                  to="/precision-pollination"
                  className={`w-full cursor-pointer px-3 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                    isActive("/precision-pollination")
                      ? "text-beeyield-gold bg-white/10"
                      : "text-white/90 hover:text-white hover:bg-white/10"
                  }`}
                >
                  In Hive
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link
            to="/diseases"
            className={`text-sm xl:text-[15px] font-medium whitespace-nowrap transition-colors px-3 py-1.5 rounded-full ${
              isActive("/diseases")
                ? "text-beeyield-gold bg-white/10"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            Bee Health
          </Link>

          <Link
            to="/pollination-solutions"
            className={`text-sm xl:text-[15px] font-medium whitespace-nowrap transition-colors px-3 py-1.5 rounded-full ${
              isActive("/pollination-solutions")
                ? "text-beeyield-gold bg-white/10"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            Investors
          </Link>

          <Link
            to="/shop"
            onPrefetch={prefetchShop}
            className={`text-sm xl:text-[15px] font-medium whitespace-nowrap transition-colors px-3 py-1.5 rounded-full ${
              isActive("/shop")
                ? "text-beeyield-gold bg-white/10"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            Shop
          </Link>
        </div>

        {/* Right side - Dashboard, Cart, Verify & Menu (all devices) */}
        <div className="flex items-center space-x-1.5 sm:space-x-2.5">
          <Link
            to="/beeyield-dashboard"
            className="p-2 hover:bg-white/10 rounded-full transition-all active:scale-95 group flex items-center justify-center"
            title="BeeYield Dashboard"
          >
            <Shield className="h-[18px] w-[18px] sm:h-5 sm:w-5 text-white/85 group-hover:text-beeyield-gold transition-colors" />
          </Link>

          <button
            onClick={toggleCart}
            className="p-2 hover:bg-white/10 rounded-full transition-all active:scale-95 group relative"
            aria-label="View shopping cart"
          >
            <ShoppingBag className="h-[18px] w-[18px] sm:h-5 sm:w-5 text-white/85 group-hover:text-beeyield-gold transition-colors" />
            {getTotalItems() > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-gradient-to-br from-beeyield-orange to-beeyield-gold text-[#17210d] text-[10px] font-black h-4 w-4 sm:h-5 sm:w-5 flex items-center justify-center rounded-full shadow-lg">
                {getTotalItems()}
              </span>
            )}
          </button>

          <Button
            variant="default"
            size="sm"
            className="bg-beeyield-gold hover:bg-[#f7da59] text-[#17210d] font-bold px-4 sm:px-5 text-xs sm:text-sm h-8 sm:h-9 transition-all active:scale-95 rounded-full shadow-sm hover:shadow-md uppercase tracking-wider"
            asChild
          >
            <Link to="/traceability">
              Verify
            </Link>
          </Button>

          {/* Navigation Directory Dropdown (Desktop / Laptop) */}
          <div className="hidden lg:block relative z-[200]">
            <DropdownMenu>
              <DropdownMenuTrigger
                className="p-2 hover:bg-white/10 rounded-full transition-all active:scale-95 text-white/85 hover:text-white outline-none flex items-center"
                aria-label="Navigation Menu"
                title="Navigation Menu"
              >
                <Menu className="h-5 w-5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={12}
                className="w-64 flex flex-col p-3.5 bg-[#1b2410]/95 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl z-[100] gap-1 max-h-[85vh] overflow-y-auto text-white"
              >
                <div className="px-3 py-1 mb-0.5">
                  <span className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em]">Main Navigation</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {[
                    { label: 'Pollination Intelligence', to: '/crops-we-pollinate' },
                    { label: 'In Land', to: '/in-land-pollination' },
                    { label: 'In Hive', to: '/precision-pollination' },
                    { label: 'Bee Health', to: '/diseases' },
                    { label: 'Investors', to: '/pollination-solutions' },
                    { label: 'Shop', to: '/shop' },
                  ].map((item) => (
                    <DropdownMenuItem key={item.to} asChild className="focus:bg-white/10 focus:text-white rounded-xl transition-colors">
                      <Link
                        to={item.to}
                        className={`w-full cursor-pointer px-3 py-2 text-[13px] font-medium transition-colors rounded-xl ${
                          isActive(item.to)
                            ? "text-beeyield-gold bg-white/10"
                            : "text-white/90 hover:text-white hover:bg-white/10"
                        }`}
                      >
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </div>

                <div className="px-3 py-1 mt-2.5 mb-0.5 border-t border-white/10 pt-3">
                  <span className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em]">Company</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {[
                    { label: 'Our Story', to: '/about' },
                    { label: 'Bee Learn', to: '/learn' },
                    { label: 'Blogs', to: '/blogs' },
                    { label: 'Careers', to: '/careers' },
                    { label: 'Commitment', to: '/commitment' },
                    { label: 'Contact', to: '/contact' },
                    { label: 'ESG', to: '/esg' },
                    { label: 'Impact', to: '/impact' },
                    { label: 'Media', to: '/media' },
                    { label: 'Team', to: '/team' },
                    { label: 'Panda Miti', to: '/panda-miti' },
                  ].map((item) => (
                    <DropdownMenuItem key={item.to} asChild className="focus:bg-white/10 focus:text-white rounded-xl transition-colors">
                      <Link
                        to={item.to}
                        className={`w-full cursor-pointer px-3 py-1.5 text-[12px] font-medium transition-colors rounded-xl ${
                          isActive(item.to)
                            ? "text-beeyield-gold bg-white/10"
                            : "text-white/75 hover:text-white hover:bg-white/10"
                        }`}
                      >
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-label="Toggle menu"
            className="p-2 hover:bg-white/10 rounded-full transition-all active:scale-95 lg:hidden text-white"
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
            className="pointer-events-auto fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setIsMenuOpen(false)}
          />

          {/* Menu Panel */}
          <div className="pointer-events-auto fixed right-3 sm:right-5 top-[4.75rem] z-50 w-[calc(100%-1.5rem)] sm:w-80 max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-3xl bg-[#1b2410]/98 backdrop-blur-2xl border border-white/15 p-4 sm:p-6 shadow-2xl animate-in fade-in slide-in-from-top-2 lg:hidden text-white">
            {/* Main Navigation Section */}
            <div className="flex flex-col space-y-1 pb-4 border-b border-white/10">
              <span className="text-[10px] uppercase tracking-wider text-white/50 px-3 py-1 font-bold">Main Navigation</span>
              <Link
                to="/crops-we-pollinate"
                onClick={() => setIsMenuOpen(false)}
                className={`text-sm font-semibold hover:bg-white/10 rounded-xl px-3 py-2.5 transition-colors ${isActive("/crops-we-pollinate") ? "text-beeyield-gold bg-white/10" : "text-white"}`}
              >
                Pollination Intelligence
              </Link>

              <div className="flex flex-col space-y-1 px-2 border-l-2 border-beeyield-gold/40 ml-4 my-1">
                <Link
                  to="/in-land-pollination"
                  onClick={() => setIsMenuOpen(false)}
                  className={`text-sm font-medium hover:bg-white/10 rounded-xl px-3 py-2 transition-colors ${isActive("/in-land-pollination") ? "text-beeyield-gold bg-white/10" : "text-white/85"}`}
                >
                  In Land
                </Link>
                <Link
                  to="/precision-pollination"
                  onClick={() => setIsMenuOpen(false)}
                  className={`text-sm font-medium hover:bg-white/10 rounded-xl px-3 py-2 transition-colors ${isActive("/precision-pollination") ? "text-beeyield-gold bg-white/10" : "text-white/85"}`}
                >
                  In Hive
                </Link>
              </div>

              <Link
                to="/diseases"
                onClick={() => setIsMenuOpen(false)}
                className={`text-sm font-semibold hover:bg-white/10 rounded-xl px-3 py-2.5 transition-colors ${isActive("/diseases") ? "text-beeyield-gold bg-white/10" : "text-white"}`}
              >
                Bee Health
              </Link>
              <Link
                to="/pollination-solutions"
                onClick={() => setIsMenuOpen(false)}
                className={`text-sm font-semibold hover:bg-white/10 rounded-xl px-3 py-2.5 transition-colors ${isActive("/pollination-solutions") ? "text-beeyield-gold bg-white/10" : "text-white"}`}
              >
                Investors
              </Link>
              <Link
                to="/shop"
                onPrefetch={prefetchShop}
                onClick={() => setIsMenuOpen(false)}
                className={`text-sm font-semibold hover:bg-white/10 rounded-xl px-3 py-2.5 transition-colors ${isActive("/shop") ? "text-beeyield-gold bg-white/10" : "text-white"}`}
              >
                Shop
              </Link>
            </div>

            {/* Dashboard Link */}
            <div className="flex flex-col space-y-1 py-4 border-b border-white/10">
              <span className="text-[10px] uppercase tracking-wider text-white/50 px-3 py-1 font-bold">Portal</span>
              <Link
                to="/beeyield-dashboard"
                onClick={() => setIsMenuOpen(false)}
                className={`text-sm font-bold hover:bg-white/15 rounded-xl px-3 py-3 transition-all bg-white/10 text-white border border-beeyield-gold/40 flex items-center justify-between shadow-sm ${isActive("/beeyield-dashboard") ? "ring-2 ring-beeyield-gold text-beeyield-gold" : ""}`}
              >
                Dashboard
                <Shield className="h-4 w-4 text-beeyield-gold" />
              </Link>
            </div>

            {/* Company Directory */}
            <div className="flex flex-col space-y-1 pt-4">
              <span className="text-[10px] uppercase tracking-wider text-white/50 px-3 py-1 font-bold">Company</span>
              {[
                { label: 'Our Story', to: '/about' },
                { label: 'Bee Learn', to: '/learn' },
                { label: 'Impact', to: '/impact' },
                { label: 'ESG', to: '/esg' },
                { label: 'Commitment', to: '/commitment' },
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
                  className={`text-sm font-medium hover:bg-white/10 rounded-lg px-3 py-2 transition-colors ${isActive(item.to) ? "text-beeyield-gold bg-white/10" : "text-white/80 hover:text-white"}`}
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
