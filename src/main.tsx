import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { Buffer } from 'buffer';
import { initPrefetch } from './prefetch'
import { registerWebMcpTools } from './lib/webmcp'
import { ensureFavicons } from './lib/favicon'
import { PRIVATE_ADMIN_PATH } from './config/constants'

// Global Vite preload error recovery for deployments
if (typeof window !== 'undefined') {
    globalThis.Buffer = Buffer;
    ensureFavicons();
    initPrefetch();
    registerWebMcpTools();

    let reloadTriggered = false;
    const triggerFreshDeploymentReload = (reason: string, detail?: unknown): boolean => {
        if (reloadTriggered) return true;
        const lastReload = Number(sessionStorage.getItem('vite_preload_reload_time') || '0');
        const now = Date.now();
        if (now - lastReload > 8000) {
            reloadTriggered = true;
            sessionStorage.setItem('vite_preload_reload_time', String(now));
            console.warn(`[Deployment Sync] ${reason}. Reloading fresh bundle...`, detail);
            try {
                const nextUrl = new URL(window.location.href);
                nextUrl.searchParams.set('_v', String(now));
                window.location.replace(nextUrl.toString());
            } catch {
                window.location.reload();
            }
            return true;
        }
        console.error(`[Deployment Sync] ${reason} persisted after reload:`, detail);
        return false;
    };

    window.addEventListener('vite:preloadError', (event) => {
        // Only preventDefault when a full reload is actually triggered; otherwise let Vite
        // reject the dynamic import so lazyWithRetry / ErrorBoundary handle it cleanly
        // instead of resolving `undefined` into React.lazy ("reading 'default'").
        if (triggerFreshDeploymentReload('Vite preload dynamic import error', event)) {
            event.preventDefault();
        }
    });
}

import ScrollToTop from './components/ScrollToTop'
import { BeeYieldQueryProvider } from './components/QueryClientProvider'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAnalytics } from '@/hooks/useAnalytics'
import { trackScrollDepth } from '@/lib/analytics'
import { useEffect } from 'react'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { CartProvider } from '@/contexts/CartContext'
import { WishlistProvider } from '@/contexts/WishlistContext'
import { AuthProvider } from '@/contexts/AuthContext'
import { SettingsProvider } from '@/contexts/SettingsContext'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { UnitProvider } from '@/contexts/UnitContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import Layout from '@/components/Layout'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import ErrorBoundary from '@/components/beeyield/ErrorBoundary'
import '@/index.css'

const forceFreshPageLoad = () => {
    try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', String(Date.now()));
        window.location.replace(nextUrl.toString());
    } catch {
        window.location.reload();
    }
};

const retryLazyImport = <T extends { default: React.ComponentType<any> }>(
    loader: () => Promise<T>
) => {
    const loadChecked = async (): Promise<T> => {
        const mod = await loader();
        if (!mod || !mod.default) {
            throw new Error('Failed to fetch dynamically imported module: missing default export');
        }
        return mod;
    };

    return loadChecked().catch(async (error) => {
        const isChunkError =
            error?.message?.includes('dynamically imported module') ||
            error?.message?.includes('Failed to fetch dynamically imported module') ||
            error?.message?.includes('Loading chunk') ||
            error?.message?.includes('Loading CSS chunk') ||
            (error?.message?.includes('Failed to fetch') && error?.message?.includes('.js'));

        if (isChunkError) {
            const lastReload = Number(sessionStorage.getItem('last_chunk_reload') || '0');
            const now = Date.now();
            if (now - lastReload > 10000) {
                sessionStorage.setItem('last_chunk_reload', String(now));
                console.warn('Vite chunk load failed (likely new deployment). Reloading fresh bundle...', error);
                forceFreshPageLoad();
                return new Promise(() => {}) as Promise<T>;
            }
        }

        await new Promise((resolve) => setTimeout(resolve, 400));
        return loadChecked().catch((retryErr) => {
            const isRetryChunkError =
                retryErr?.message?.includes('dynamically imported module') ||
                retryErr?.message?.includes('Failed to fetch dynamically imported module') ||
                retryErr?.message?.includes('Loading chunk') ||
                (retryErr?.message?.includes('Failed to fetch') && retryErr?.message?.includes('.js'));

            if (isRetryChunkError) {
                const lastReload = Number(sessionStorage.getItem('last_chunk_reload') || '0');
                const now = Date.now();
                if (now - lastReload > 10000) {
                    sessionStorage.setItem('last_chunk_reload', String(now));
                    forceFreshPageLoad();
                    return new Promise(() => {}) as Promise<T>;
                }
            }
            throw retryErr;
        });
    });
};

// All pages are lazy-loaded with automatic deployment chunk-retry
const PollinationServices = lazy(() => retryLazyImport(() => import('@/pages/PollinationServices')))
const Honey = lazy(() => retryLazyImport(() => import('@/pages/HoneyLanding')))
const Shop = lazy(() => retryLazyImport(() => import('@/pages/Shop')))
const Contact = lazy(() => retryLazyImport(() => import('@/pages/Contact')))
const Traceability = lazy(() => retryLazyImport(() => import('@/pages/Traceability')))

// Secondary/Private pages remain lazy-loaded
const Checkout = lazy(() => retryLazyImport(() => import('@/pages/Checkout')))
const Blogs = lazy(() => retryLazyImport(() => import('@/pages/Blogs')))
const BlogPost = lazy(() => retryLazyImport(() => import('@/pages/BlogPost')))
const Team = lazy(() => retryLazyImport(() => import('@/pages/Team')))
const Careers = lazy(() => retryLazyImport(() => import('@/pages/Careers')))
const Impact = lazy(() => retryLazyImport(() => import('@/pages/Impact')))
const ESG = lazy(() => retryLazyImport(() => import('@/pages/ESG')))
const Tools = lazy(() => retryLazyImport(() => import('@/pages/Tools')))
const OurStory = lazy(() => retryLazyImport(() => import('@/pages/OurStory')))
const PandaMiti = lazy(() => retryLazyImport(() => import('@/pages/PandaMiti').then((m: any) => ({ default: m.default || m.PandaMitiPage || m.PandaMiti }))))

const PrecisionPollination = lazy(() => retryLazyImport(() => import('@/pages/PrecisionPollination')))
const PollinationSolutions = lazy(() => retryLazyImport(() => import('@/pages/PollinationSolutions')))
const InLandPollination = lazy(() => retryLazyImport(() => import('@/pages/InLandPollinationPlatform')))
const CropsWePollinate = lazy(() => retryLazyImport(() => import('@/pages/CropsWePollinate')))
const CropPollinationGuide = lazy(() => retryLazyImport(() => import('@/pages/pseo/CropPollinationGuide')))
const CountyPollinationGuide = lazy(() => retryLazyImport(() => import('@/pages/pseo/CountyPollinationGuide')))
const FloralHoneyGuide = lazy(() => retryLazyImport(() => import('@/pages/pseo/FloralHoneyGuide')))
const PollinationRequest = lazy(() => retryLazyImport(() => import('@/pages/PollinationRequest')))
const Diseases = lazy(() => retryLazyImport(() => import('@/pages/Diseases')))
const DiseaseGuide = lazy(() => retryLazyImport(() => import('@/pages/pseo/DiseaseGuide')))
const TrustPage = lazy(() => retryLazyImport(() => import('@/pages/TrustPage')))
const Media = lazy(() => retryLazyImport(() => import('@/pages/Media')))
const BeeYieldDashboard = lazy(() => retryLazyImport(() => import('@/pages/BeeYieldDashboard')))
const BeeCalculatorSuite = lazy(() => retryLazyImport(() => import('@/pages/BeeCalculatorSuite')))
const AdminDashboard = lazy(() => retryLazyImport(() => import('@/pages/AdminDashboard')))
const ContentEditor = lazy(() => retryLazyImport(() => import('@/components/beeyield/ContentEditor')))
const AdminLogin = lazy(() => retryLazyImport(() => import('@/pages/AdminAuth')))
const ShopDashboard = lazy(() => retryLazyImport(() => import('@/pages/ShopDashboard')))
const AccountSettings = lazy(() => retryLazyImport(() => import('@/pages/AccountSettings')))
const UpdatePassword = lazy(() => retryLazyImport(() => import('@/pages/UpdatePassword')))
const ShopAuth = lazy(() => retryLazyImport(() => import('@/pages/ShopAuth')))
const ProfessionalAuth = lazy(() => retryLazyImport(() => import('@/pages/ProfessionalAuth')))
const AuthCallback = lazy(() => retryLazyImport(() => import('@/pages/AuthCallback')))
const VerifyEmail = lazy(() => retryLazyImport(() => import('@/pages/VerifyEmail')))
const NotFound = lazy(() => retryLazyImport(() => import('@/pages/NotFound')))
const Receipt = lazy(() => retryLazyImport(() => import('@/pages/Receipt')))
const Privacy = lazy(() => retryLazyImport(() => import('@/pages/Privacy')))
const Terms = lazy(() => retryLazyImport(() => import('@/pages/Terms')))
const IntegrationCallback = lazy(() => retryLazyImport(() => import('@/pages/IntegrationCallback')))
const SharedRun = lazy(() => retryLazyImport(() => import('@/pages/SharedRun')))
const OAuthConsent = lazy(() => retryLazyImport(() => import('@/pages/OAuthConsent')))
const Auth = lazy(() => retryLazyImport(() => import('@/pages/Auth')))
const WhatsAppOnboarding = lazy(() => retryLazyImport(() => import('@/pages/WhatsAppOnboarding')))
const FloatingWhatsAppCebaWidget = lazy(() => retryLazyImport(() => import('@/components/FloatingWhatsAppCebaWidget')))

import { PageLoader } from './components/PageLoader'

const ROUTE_TITLES: Record<string, string> = {
    '/beeyield-login': 'BeeYield Dashboard Sign In | BeeYield',
    '/beeyield-dashboard': 'BeeYield Dashboard | BeeYield',
    '/beeyield': 'BeeYield Dashboard | BeeYield',
    '/beeyield-ai': 'Ceba AI | BeeYield',
    '/assistant': 'Ceba AI | BeeYield',
    '/login': 'Shop Sign In | BeeYield',
    '/signup': 'Create Account | BeeYield',
    '/auth': 'Sign In | BeeYield',
    '/auth/callback': 'Signing In | BeeYield',
    '/auth/verify-email': 'Verify Email | BeeYield',
    '/verify-email': 'Verify Email | BeeYield',
    '/ceba': 'CEBA Admin | BeeYield',
    '/admin': 'CEBA Admin | BeeYield',
    '/ceba/login': 'CEBA Admin Sign In | BeeYield',
    '/admin/login': 'CEBA Admin Sign In | BeeYield',
    '/my-account': 'My Account | BeeYield',
    '/shop-dashboard': 'My Account | BeeYield',
    '/buyer-dashboard': 'My Account | BeeYield',
    '/account-settings': 'Account Settings | BeeYield',
    '/update-password': 'Update Password | BeeYield',
    '/oauth/consent': 'Authorize Access | BeeYield',
    '/whatsapp': 'Ceba AI on WhatsApp | BeeYield',
};

const ROUTE_DESCRIPTIONS: Record<string, string> = {
    '/beeyield-login': 'Sign in to your BeeYield Dashboard to monitor apiaries, in-hive IoT telemetry, BeeVision & BeeSound AI checks, harvests, and Ceba AI.',
    '/beeyield-dashboard': 'Monitor your apiaries, frames-per-acre pollination deployments, 24/7 IoT hive sensors, Bee Health AI checks, and honey harvests in BeeYield Dashboard.',
    '/beeyield': 'Access your BeeYield precision apiculture workspace for live hive telemetry, pollination planning, and colony health alerts.',
    '/beeyield-ai': 'Chat with Ceba AI Copilot for plain-language beekeeping, colony health, and precision pollination guidance grounded in live hive telemetry.',
    '/assistant': 'Open the Ceba AI beekeeping and precision pollination assistant for real-time hive diagnostics and IPM guidance.',
    '/login': 'Sign in to your BeeYield Shop account to manage pure traceable Kenyan raw honey orders, wishlist items, and delivery updates.',
    '/signup': 'Create a BeeYield Shop account to order QR-traceable raw Kenyan honey with M-Pesa or card checkout.',
    '/auth': 'Sign in or create an account to access BeeYield precision pollination tools and the traceable Kenyan honey store.',
    '/auth/callback': 'Completing secure sign-in to your BeeYield account.',
    '/auth/verify-email': 'Verify your email address to activate your BeeYield account.',
    '/verify-email': 'Verify your email address to activate your BeeYield account.',
    '/ceba': 'BeeYield CEBA administrative operations portal.',
    '/admin': 'BeeYield administrative operations portal.',
    '/ceba/login': 'Sign in to the BeeYield CEBA administration portal.',
    '/admin/login': 'Sign in to the BeeYield administration portal.',
    '/my-account': 'Track your BeeYield traceable Kenyan honey orders, QR batch receipts, saved addresses, and wishlist.',
    '/shop-dashboard': 'View order history, download honey invoices, and manage your BeeYield Shop customer account.',
    '/buyer-dashboard': 'Track purchases, receipts, and traceable honey deliveries in your BeeYield buyer dashboard.',
    '/account-settings': 'Manage your BeeYield profile, security settings, two-factor authentication, and linked workspace access.',
    '/update-password': 'Set a new password for your BeeYield account.',
    '/oauth/consent': 'Review and authorize external application access to your BeeYield account.',
    '/whatsapp': 'Connect Ceba AI on WhatsApp for 24/7 hive telemetry alerts, comb photo screening, and beekeeping support in English and Kiswahili.',
};

const AnalyticsTracker = () => {
    const location = useLocation();
    const { trackPageView } = useAnalytics();

    useEffect(() => {
        let routeTitle: string | undefined;
        let safeSearch = '';
        try {
            const hasMalformedPercentEncoding = /%(?![0-9A-Fa-f]{2})/.test(location.search);
            safeSearch = hasMalformedPercentEncoding ? '' : location.search;
            routeTitle = ROUTE_TITLES[location.pathname];
            if (routeTitle) document.title = routeTitle;
            const routeDesc = ROUTE_DESCRIPTIONS[location.pathname];
            if (routeDesc && typeof document !== 'undefined') {
                let metaDesc = document.head.querySelector('meta[name="description"]') as HTMLMetaElement | null;
                if (!metaDesc) {
                    metaDesc = document.createElement('meta');
                    metaDesc.setAttribute('name', 'description');
                    document.head.appendChild(metaDesc);
                }
                metaDesc.setAttribute('content', routeDesc);
            }
        } catch (e) {
            console.warn('[Analytics] Failed to prepare route metadata:', e);
        }

        const report = () => {
            try {
                trackPageView(location.pathname + safeSearch, routeTitle || document.title);
            } catch (e) {
                console.warn('[Analytics] Failed to track page view:', e);
            }
        };

        // Fire promptly after route paint so short organic visits are never dropped
        // waiting on a 2s requestIdleCallback deadline.
        let rafId = 0;
        const timerId = window.setTimeout(() => {
            if (typeof window.requestAnimationFrame === 'function') {
                rafId = window.requestAnimationFrame(report);
            } else {
                report();
            }
        }, 100);

        // Multi-threshold passive scroll-depth telemetry (25 / 50 / 75 / 90%) per route
        const milestones: Array<25 | 50 | 75 | 90> = [25, 50, 75, 90];
        const fired = new Set<number>();
        const pathKey = location.pathname;
        const onScroll = () => {
            const docEl = document.documentElement;
            const scrollable = docEl.scrollHeight - window.innerHeight;
            if (scrollable <= 120) return;
            const pct = Math.min(100, Math.round(((window.scrollY || docEl.scrollTop || 0) / scrollable) * 100));
            for (const m of milestones) {
                if (pct >= m && !fired.has(m)) {
                    fired.add(m);
                    trackScrollDepth(m, pathKey);
                }
            }
        };
        window.addEventListener('scroll', onScroll, { passive: true });

        return () => {
            window.clearTimeout(timerId);
            if (rafId && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(rafId);
            }
            window.removeEventListener('scroll', onScroll);
        };
    }, [location, trackPageView]);

    return null;
};

const container = document.getElementById('root')!
document.documentElement.removeAttribute('data-app-route')
const anyGlobal = globalThis as any
const root = anyGlobal.__honey_root ?? ReactDOM.createRoot(container)
anyGlobal.__honey_root = root

root.render(
    <React.StrictMode>
        <BeeYieldQueryProvider>
            <TooltipProvider>
                <BrowserRouter>
                    <AnalyticsTracker />
                    <AuthProvider>
                        <SettingsProvider>
                            <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
                                <LanguageProvider>
                                    <UnitProvider>
                                        <CartProvider>
                                            <WishlistProvider>
                                            <Toaster />
                                            <Sonner />
                                            <ScrollToTop />
                                            <Suspense fallback={null}>
                                                <FloatingWhatsAppCebaWidget />
                                            </Suspense>
                                            <Layout>
                                                <Suspense fallback={<PageLoader />}>
                                                    <Routes>
                                                        <Route path="/" element={<PollinationServices />} />
                                                        <Route path="/pollination-services" element={<PollinationServices />} />
                                                        <Route path="/contact" element={<Contact />} />
                                                        <Route path="/honey" element={<Honey />} />
                                                        <Route path="/shop" element={<Shop />} />
                                                        <Route path="/checkout" element={<Checkout />} />
                                                        <Route path="/blogs" element={<Blogs />} />
                                                        <Route path="/blogs/:slug" element={<BlogPost />} />
                                                        <Route path="/team" element={<Team />} />
                                                        <Route path="/careers" element={<Careers />} />
                                                        <Route path="/impact" element={<Impact />} />
                                                        <Route path="/panda-miti" element={<PandaMiti />} />
                                                        <Route path="/pandamiti" element={<Navigate to="/panda-miti" replace />} />
                                                        <Route path="/esg" element={<ESG />} />
                                                        <Route path="/commitment" element={<Navigate to="/esg" replace />} />
                                                        <Route path="/sdg" element={<Navigate to="/esg" replace />} />
                                                        <Route path="/technology" element={<Tools />} />
                                                        <Route path="/tools" element={<Navigate to="/technology" replace />} />
                                                        <Route path="/ourstory" element={<Navigate to="/about" replace />} />
                                                        <Route path="/our-story" element={<Navigate to="/about" replace />} />
                                                        <Route path="/about" element={<OurStory />} />

                                                        <Route path="/traceability" element={<Traceability />} />
                                                        <Route path="/trace" element={<Traceability />} />
                                                        <Route path="/trace/:code" element={<Traceability />} />
                                                        <Route path="/verify" element={<Traceability />} />
                                                        <Route path="/verify/:code" element={<Traceability />} />
                                                        <Route path="/precision-pollination" element={<PrecisionPollination />} />
                                                        <Route path="/pollination-solutions" element={<Navigate to="/partners" replace />} />
                                                        <Route path="/partners" element={<PollinationSolutions />} />
                                                        <Route path="/in-land-pollination" element={<InLandPollination />} />
                                                        <Route path="/crops-we-pollinate" element={<CropsWePollinate />} />
                                                        <Route path="/crops/:slug" element={<CropPollinationGuide />} />
                                                        <Route path="/pollination/:county" element={<CountyPollinationGuide />} />
                                                        <Route path="/honey/:floral" element={<FloralHoneyGuide />} />
                                                        <Route path="/pollination-request" element={<PollinationRequest />} />
                                                        <Route path="/diseases" element={<Diseases />} />
                                                        <Route path="/diseases/:slug" element={<DiseaseGuide />} />
                                                        {/* Objection-Crushing Trust Pages */}
                                                        <Route path="/is-beeyield-legit" element={<TrustPage route="/is-beeyield-legit" />} />
                                                        <Route path="/is-precision-pollination-worth-it" element={<TrustPage route="/is-precision-pollination-worth-it" />} />
                                                        <Route path="/does-pesticide-spraying-kill-rented-bees" element={<TrustPage route="/does-pesticide-spraying-kill-rented-bees" />} />
                                                        <Route path="/is-beeyield-honey-pure-or-adulterated" element={<TrustPage route="/is-beeyield-honey-pure-or-adulterated" />} />
                                                        <Route path="/is-bee-health-ai-accurate" element={<TrustPage route="/is-bee-health-ai-accurate" />} />
                                                        <Route path="/is-it-safe-to-share-farm-data" element={<TrustPage route="/is-it-safe-to-share-farm-data" />} />
                                                        <Route path="/cancel-and-refunds" element={<TrustPage route="/cancel-and-refunds" />} />
                                                        <Route path="/security-and-data" element={<TrustPage route="/security-and-data" />} />
                                                        <Route path="/reviews" element={<TrustPage route="/reviews" />} />
                                                        <Route path="/status" element={<TrustPage route="/status" />} />
                                                        <Route path="/research/methodology" element={<TrustPage route="/research/methodology" />} />
                                                        <Route path="/do-bees-increase-mango-yield" element={<TrustPage route="/do-bees-increase-mango-yield" />} />
                                                        <Route path="/how-many-hives-per-acre-do-i-need" element={<TrustPage route="/how-many-hives-per-acre-do-i-need" />} />
                                                        <Route path="/are-rented-bees-dangerous-to-workers" element={<TrustPage route="/are-rented-bees-dangerous-to-workers" />} />
                                                        <Route path="/how-much-does-precision-pollination-cost" element={<TrustPage route="/how-much-does-precision-pollination-cost" />} />
                                                        <Route path="/how-to-tell-if-honey-is-pure-in-kenya" element={<TrustPage route="/how-to-tell-if-honey-is-pure-in-kenya" />} />
                                                        <Route path="/is-raw-honey-safe-for-babies" element={<TrustPage route="/is-raw-honey-safe-for-babies" />} />
                                                        <Route path="/does-beekeeping-work-in-dry-areas" element={<TrustPage route="/does-beekeeping-work-in-dry-areas" />} />
                                                        <Route path="/is-beeyield-ceba-ai-free" element={<TrustPage route="/is-beeyield-ceba-ai-free" />} />
                                                        <Route path="/how-does-apisense-sensor-work" element={<TrustPage route="/how-does-apisense-sensor-work" />} />
                                                        <Route path="/does-beeyield-ship-honey-outside-nairobi" element={<TrustPage route="/does-beeyield-ship-honey-outside-nairobi" />} />
                                                        <Route path="/media" element={<Media />} />
                                                        <Route path="/whatsapp" element={<WhatsAppOnboarding />} />
                                                        <Route path="/shared-run/:id" element={<SharedRun />} />
                                                        <Route path="/shared/:id" element={<SharedRun />} />
                                                        <Route path="/oauth/consent" element={<OAuthConsent />} />
                                                        <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
                                                        <Route path="/auth" element={<Auth />} />

                                                        <Route path="/beeyield-dashboard" element={<ProtectedRoute requireBeeYield={true}><ErrorBoundary><BeeYieldDashboard /></ErrorBoundary></ProtectedRoute>} />
                                                        <Route path="/beeyield" element={<ProtectedRoute requireBeeYield={true}><ErrorBoundary><BeeYieldDashboard /></ErrorBoundary></ProtectedRoute>} />
                                                        <Route path="/beeyield-ai" element={<ProtectedRoute requireBeeYield={true}><ErrorBoundary><BeeYieldDashboard /></ErrorBoundary></ProtectedRoute>} />
                                                        <Route path="/assistant" element={<ProtectedRoute requireBeeYield={true}><ErrorBoundary><BeeYieldDashboard /></ErrorBoundary></ProtectedRoute>} />
                                                        <Route path="/bee-calculator" element={<ProtectedRoute requireBeeYield={true}><BeeCalculatorSuite /></ProtectedRoute>} />
                                                        <Route path="/calculator-suite" element={<ProtectedRoute requireBeeYield={true}><BeeCalculatorSuite /></ProtectedRoute>} />
                                                        {/* Private Admin Portal — mounted ONLY when VITE_PRIVATE_ADMIN_PATH is set in Vercel env */}
                                                        {PRIVATE_ADMIN_PATH && (
                                                            <>
                                                                <Route path={PRIVATE_ADMIN_PATH} element={<ProtectedRoute requireSoleAdmin><AdminDashboard /></ProtectedRoute>} />
                                                                <Route path={`${PRIVATE_ADMIN_PATH}/content/editor/:id`} element={<ProtectedRoute requireSoleAdmin><ContentEditor /></ProtectedRoute>} />
                                                                <Route path={`${PRIVATE_ADMIN_PATH}/login`} element={<AdminLogin />} />
                                                            </>
                                                        )}
                                                        <Route path="/my-account" element={<ProtectedRoute requireShop><ShopDashboard /></ProtectedRoute>} />
                                                        <Route path="/buyer-dashboard" element={<ProtectedRoute requireShop><ShopDashboard /></ProtectedRoute>} />
                                                        <Route path="/shop-dashboard" element={<ProtectedRoute requireShop><ShopDashboard /></ProtectedRoute>} />
                                                        <Route path="/account-settings" element={<ProtectedRoute><AccountSettings /></ProtectedRoute>} />
                                                        <Route path="/update-password" element={<UpdatePassword />} />
                                                        <Route path="/login" element={<ShopAuth />} />
                                                        <Route path="/signup" element={<ShopAuth />} />
                                                        <Route path="/beeyield-login" element={<ProfessionalAuth />} />
                                                        <Route path="/integrations/callback/:platform" element={<IntegrationCallback />} />
                                                        <Route path="/auth/callback" element={<AuthCallback />} />
                                                        <Route path="/auth/verify-email" element={<VerifyEmail />} />
                                                        <Route path="/verify-email" element={<VerifyEmail />} />
                                                        <Route path="/receipt/:orderId" element={<ProtectedRoute><Receipt /></ProtectedRoute>} />
                                                        <Route path="/privacy" element={<Privacy />} />
                                                        <Route path="/terms" element={<Terms />} />
                                                        <Route path="*" element={<NotFound />} />
                                                    </Routes>
                                                </Suspense>
                                            </Layout>
                                        </WishlistProvider>
                                    </CartProvider>
                                    </UnitProvider>
                                </LanguageProvider>
                            </ThemeProvider>
                        </SettingsProvider>
                    </AuthProvider>
                </BrowserRouter>
            </TooltipProvider>
        </BeeYieldQueryProvider>
    </React.StrictMode>
)
