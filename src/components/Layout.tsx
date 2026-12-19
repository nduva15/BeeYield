import { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import CartDrawer from "./CartDrawer";
import { PartnersMarquee } from "./PartnersMarquee";
import { OfflineStatusBanner } from "./common/OfflineStatusBanner";

interface LayoutProps {
  children: ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const location = useLocation();
  const pathname = location.pathname;

  // "Dashboard" routes should not inherit the marketing site chrome (header/footer/marquee/cart).
  // This keeps all BeeYield/Admin/Shop dashboards consistent with their own home view.
  const standaloneExactPaths = new Set([
    '/buyer-dashboard',
    '/shop-dashboard',
    '/my-account',
    '/login',
    '/signup',
    '/auth',
    '/oauth/consent',
    '/beeyield-dashboard',
    '/beeyield-login',
    '/measurements',
    '/account-settings',
    '/update-password',
  ]);

  const standalonePrefixes = [
    '/admin',
    '/ceba',
    '/receipt/',
    '/auth/callback',
    '/integrations/callback',
    '/shared-run/',
    '/shared/',
    '/.lovable',
  ];

  const isStandalone =
    standaloneExactPaths.has(pathname) ||
    standalonePrefixes.some((prefix) => pathname.startsWith(prefix));

  // "Building a Global Network of Partners" only shows on these pages.
  const partnersPaths = new Set([

    '/ourstory',
    '/about',
    '/esg',
  ]);

  if (isStandalone) {
    return (
      <>
        <OfflineStatusBanner />
        <div className="animate-in fade-in duration-300">
          {children}
        </div>
      </>
    );
  }


  return (
    <div className="flex min-h-screen flex-col bg-[#F9F7F2] text-neutral-900" style={{ colorScheme: 'light only' }}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <OfflineStatusBanner />
      <CartDrawer />
      <Header />

      <main id="main-content" className="flex-1 overflow-x-hidden bg-[#F9F7F2] text-neutral-900 animate-in fade-in duration-500">
        {children}
      </main>



      {partnersPaths.has(pathname.replace(/\/+$/, "") || "/") && <PartnersMarquee />}
      <Footer />
    </div>
  );
};

export default Layout;
