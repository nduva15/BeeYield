import React from 'react';
import ErrorBoundary, { isChunkLoadError, triggerFreshChunkReload } from '@/components/beeyield/ErrorBoundary';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { BEEYIELD_NAV_GROUPS, resolveCanonicalTab } from '@/config/beeyieldNavigation';
import { BeeYieldWorkspaceProvider } from '@/contexts/BeeYieldWorkspaceContext';
import { useApiaries, useHives } from '@/hooks/useApiaries';
import { useDevices } from '@/hooks/useDevices';
import { useSensorReadings } from '@/hooks/useSensorReadings';
import {
    Home,
    Loader2,
    Lock as LockIcon,
    SlidersHorizontal,
    Sprout,
} from "lucide-react";
import { ViewModeProvider, useViewMode } from '@/contexts/ViewModeContext';
import { toast } from 'sonner';
import { trackEvent, trackPageView } from '@/lib/analytics';
import DashboardLayout from '@/components/beeyield/DashboardLayout';
import DashboardSwahiliTranslator from '@/components/beeyield/DashboardSwahiliTranslator';
import { NavItem } from '@/components/beeyield/DashboardSidebar';
import { useLanguage } from '@/contexts/LanguageContext';
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { useSettings } from '@/contexts/SettingsContext';
import { isSoleAdminEmail } from '@/config/constants';
import { ShopAccountBeeYieldNotice } from '@/components/auth/ProtectedRoute';
import {
    clearBeeYieldPendingOnboarding,
    getBeeYieldOnboardingProfile,
    getBeeYieldPendingOnboarding,
    isBeeYieldNewSignup,
} from '@/lib/beeyieldOnboarding';

// View Imports (Canonical single-tool-per-capability, all lazy-loaded with chunk-retry)
import { BeeYieldOnboardingStep } from '@/lib/beeyieldOnboarding';

const failedLazyResetters = new Set<() => void>();

function resetFailedLazyImports() {
    failedLazyResetters.forEach((reset) => reset());
    failedLazyResetters.clear();
}

function lazyWithRetry<T extends React.ComponentType<any>>(
    importer: () => Promise<{ default: T }>
): React.FC<React.ComponentProps<T>> {
    const load = async (): Promise<{ default: T }> => {
        const retryDelays = [300, 800];
        let lastErr: unknown;
        for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
            try {
                const mod = await importer();
                if (!mod || !mod.default) {
                    throw new Error('Failed to fetch dynamically imported module: missing default export');
                }
                try {
                    sessionStorage.removeItem('beeyield_chunk_reload_at');
                } catch {
                    // ignore storage errors
                }
                return mod;
            } catch (err) {
                lastErr = err;
                if (!isChunkLoadError(err) || attempt === retryDelays.length) {
                    break;
                }
                await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
            }
        }

        if (isChunkLoadError(lastErr)) {
            const tabHint =
                typeof window !== 'undefined'
                    ? new URLSearchParams(window.location.search).get('tab') || undefined
                    : undefined;
            if (triggerFreshChunkReload(tabHint)) {
                return new Promise(() => {});
            }
        }

        failedLazyResetters.add(reset);
        throw lastErr;
    };

    let LazyComp = React.lazy(load);
    const reset = () => {
        LazyComp = React.lazy(load);
    };

    const RetryableLazy: React.FC<React.ComponentProps<T>> = (props) => <LazyComp {...props} />;
    return RetryableLazy;
}

const BeeYieldOnboardingWizard = lazyWithRetry(() => import('@/components/beeyield/BeeYieldOnboardingWizard'));
const WeatherToolView = lazyWithRetry(() => import('@/components/beeyield/WeatherToolView'));
const DashboardHomeView = lazyWithRetry(() => import('@/components/beeyield/DashboardHomeView'));
const ForageZonesPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/ForageZonesPage'));
const LovableBeeYieldAI = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/LovableIndex'));
const PollinationEngine = lazyWithRetry(() => import('@/components/beeyield/PollinationEngine'));
const HpaOptimizer = lazyWithRetry(() => import('@/components/beeyield/HpaOptimizer'));
const PollinationReports = lazyWithRetry(() => import('@/pages/pollination/PollinationReports'));
const MyPlacesView = lazyWithRetry(() => import('@/components/beeyield/MyPlacesView'));
const BeeYieldHivesView = lazyWithRetry(() => import('@/components/beeyield/BeeYieldHivesView'));
const FlightMapView = lazyWithRetry(() => import('@/components/beeyield/FlightMapView'));
const SoundAnalysis = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/SoundAnalysis'));
const ReportsExportsView = lazyWithRetry(() => import('@/components/beeyield/ReportsExportsView'));
const LabelGeneratorView = lazyWithRetry(() => import('@/components/beeyield/LabelGeneratorView'));

const PollinationCharts = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/PollinationCharts'));
const BloomPhenologyEmbed = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/BloomPhenology'));
const AlertsPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/AlertsPage'));

const HivePlacementMap = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/HivePlacementMap'));
const PrecisionDrilldown = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/PrecisionDrilldown'));
const PollinationCalcs = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/PollinationCalcs'));
const VarroaSimulator = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/VarroaSimulator'));
const YieldProjection = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/YieldProjection'));
const HiveHealthDashboard = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/HiveHealthDashboard'));
const SupportPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/SupportPage'));
const SettingsPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/SettingsPage'));
const InspectionsPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/InspectionsPage'));
const TasksPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/TasksPage'));
const HarvestsPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/HarvestsPage'));
const IntegrationsPage = lazyWithRetry(() => import('@/components/beeyield/lovable_ai/IntegrationsPage'));
const BeeVisionCVLab = lazyWithRetry(() => import('@/components/beeyield/BeeVisionCVLab'));
const WhatsAppHubView = lazyWithRetry(() => import('@/components/beeyield/WhatsAppHubView'));

type AuthMode = 'login' | 'register' | 'forgot-password';

const TOOL_LOADING_FALLBACK = (
    <div className="w-full min-h-[320px] rounded-2xl border border-border bg-card/60 p-8 flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        <p className="text-xs font-medium">Loading tool workspace...</p>
    </div>
);

const DashboardViewModeBar: React.FC = () => {
    const { setViewMode, isFieldView, isProView } = useViewMode();
    const { language } = useLanguage();
    const isSw = (language || '').toLowerCase().startsWith('sw');

    return (
        <div
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border/80 bg-white/95 dark:bg-card/95 px-3.5 py-2 shadow-xs"
            role="region"
            aria-label={isSw ? 'Chaguo la muonekano wa dashibodi' : 'Dashboard view mode'}
        >
            <div className="flex items-center gap-2 min-w-0">
                <span
                    className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${
                        isFieldView
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-[#1B9157] dark:text-emerald-400'
                            : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
                    }`}
                >
                    {isFieldView ? (
                        <Sprout className="w-3.5 h-3.5" />
                    ) : (
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                    )}
                </span>
                <p className="text-xs text-muted-foreground truncate">
                    <span className="font-semibold text-foreground">
                        {isFieldView
                            ? isSw
                                ? 'Muonekano wa Shamba'
                                : 'Field View'
                            : isSw
                              ? 'Muonekano wa Kiufundi'
                              : 'Pro View'}
                    </span>
                    <span className="hidden sm:inline">
                        {' · '}
                        {isFieldView
                            ? isSw
                                ? 'Mwongozo rahisi wa hatua na orodha za ukaguzi'
                                : 'Plain-language guidance, urgency windows & checklists'
                            : isSw
                              ? 'Vipimo kamili vya kisayansi, sauti (DSP) na mfumo'
                              : 'Full scientific metrics, acoustic DSP & diagnostics'}
                    </span>
                </p>
            </div>

            <div
                role="group"
                aria-label={isSw ? 'Badilisha kati ya Muonekano wa Shamba na Kiufundi' : 'Switch between Field View and Pro View'}
                className="inline-flex items-center p-0.5 rounded-xl bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 shrink-0"
            >
                <button
                    type="button"
                    aria-pressed={isFieldView}
                    onClick={() => setViewMode('field')}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        isFieldView
                            ? 'bg-[#1B9157] text-white shadow-xs'
                            : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                    }`}
                >
                    <Sprout className="w-3.5 h-3.5 shrink-0" />
                    <span>{isSw ? 'Shamba' : 'Field View'}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={isProView}
                    onClick={() => setViewMode('pro')}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        isProView
                            ? 'bg-stone-900 dark:bg-amber-500 text-white dark:text-stone-950 shadow-xs'
                            : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                    }`}
                >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>{isSw ? 'Kiufundi' : 'Pro View'}</span>
                </button>
            </div>
        </div>
    );
};

const BeeYieldDashboard: React.FC = () => {
    const {
        loading: authLoading,
        signOut,
        beeyieldUser,
        beeyieldSession,
        shopUser,
        shopSession,
        beeyieldAccess,
        beeyieldAccessLoading,
        refreshBeeYieldAccess,
    } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useLanguage();
    const { moduleFlags } = useSettings();
    const effectiveUser = beeyieldUser;
    const effectiveEmail = beeyieldUser?.email;

    const isDirectAiRoute = location.pathname === '/beeyield-ai' || location.pathname === '/assistant';
    const [activeTab, setActiveTab] = React.useState(() => {
        const paramTab = searchParams.get('tab');
        if (paramTab) return resolveCanonicalTab(paramTab);
        return isDirectAiRoute ? 'assistant' : 'home';
    });
    const [toolRetryKey, setToolRetryKey] = React.useState(0);
    const [aiInitialMessage, setAiInitialMessage] = React.useState<string | null>(null);
    const [viewParams, setViewParams] = React.useState<{ message?: string, action?: string } | null>(null);
    const [dashboardOpenedAt] = React.useState(() => Date.now());

    const { data: rawApiaries, isLoading: apiariesLoading, refetch: refetchApiaries } = useApiaries();
    const { data: rawHives, isLoading: hivesLoading, refetch: refetchHives } = useHives();
    const { data: rawDevices, isLoading: devicesLoading, refetch: refetchDevices } = useDevices();
    const { data: rawReadings, isLoading: readingsLoading } = useSensorReadings(undefined, 24 * 7);

    const { apiaries, hives, devices, readings } = React.useMemo(() => ({
        apiaries: rawApiaries || [],
        hives: rawHives || [],
        devices: rawDevices || [],
        readings: rawReadings || [],
    }), [rawApiaries, rawHives, rawDevices, rawReadings]);

    const loading = apiariesLoading || hivesLoading || devicesLoading || readingsLoading;
    
    const [onboardingFinishedLocally, setOnboardingFinishedLocally] = React.useState(false);

    const hasCompletedOnboarding = React.useMemo(() => {
        if (onboardingFinishedLocally) return true;
        if (!effectiveUser?.id) return false;
        return (
            effectiveUser.user_metadata?.onboarding_completed === true ||
            localStorage.getItem(`beeyield_onboarding_completed_${effectiveUser.id}`) === 'true' ||
            localStorage.getItem(`beeyield_onboarding_dismissed_${effectiveUser.id}`) === 'true'
        );
    }, [effectiveUser?.id, effectiveUser?.user_metadata?.onboarding_completed, onboardingFinishedLocally]);

    const pendingOnboarding = React.useMemo(
        () => getBeeYieldPendingOnboarding(effectiveEmail),
        [effectiveEmail]
    );

    // 6-step new-user onboarding sequence:
    // 1. profile (Name, phone, details)
    // 2. role (Farmer / Apiarist + where they heard about BeeYield)
    // 3. apiary -> 4. hive -> 5. harvest (Harvests & Batches) -> 6. device (IoT Device)
    const onboardingStep = React.useMemo<BeeYieldOnboardingStep | null>(() => {
        if (authLoading || loading) return null;
        if (!effectiveUser) return null;
        if (hasCompletedOnboarding) return null;

        if (!isBeeYieldNewSignup(effectiveUser, effectiveEmail)) {
            return null;
        }

        // If user has an active step persisted in pendingOnboarding, honor it so the wizard flows step-by-step
        if (pendingOnboarding?.step) {
            return pendingOnboarding.step;
        }

        // Otherwise start at profile if details/role are not completed yet
        const savedProfile = getBeeYieldOnboardingProfile(effectiveUser.id);
        if (!savedProfile && !effectiveUser.user_metadata?.onboarding_profile_completed) {
            return 'profile';
        }
        if (apiaries.length === 0) return 'apiary';
        if (hives.length === 0) return 'hive';
        return 'harvest';
    }, [authLoading, loading, effectiveUser, effectiveEmail, hasCompletedOnboarding, apiaries.length, hives.length, pendingOnboarding]);

    const activeTabRef = React.useRef(activeTab);
    const urlSyncTimerRef = React.useRef<number | null>(null);
    const tabSwitchRafRef = React.useRef<number | null>(null);
    const tabSwitchTimerRef = React.useRef<number | null>(null);

    React.useEffect(() => () => {
        if (urlSyncTimerRef.current !== null) {
            window.clearTimeout(urlSyncTimerRef.current);
            urlSyncTimerRef.current = null;
        }
        if (tabSwitchRafRef.current !== null) {
            window.cancelAnimationFrame(tabSwitchRafRef.current);
            tabSwitchRafRef.current = null;
        }
        if (tabSwitchTimerRef.current !== null) {
            window.clearTimeout(tabSwitchTimerRef.current);
            tabSwitchTimerRef.current = null;
        }
    }, []);

    React.useEffect(() => {
        activeTabRef.current = activeTab;
        const tabTitle = activeTab === 'home' ? 'BeeYield Dashboard | BeeYield' : `BeeYield Dashboard — ${activeTab} | BeeYield`;
        document.title = tabTitle;
        const report = () => {
            trackPageView(`/beeyield-dashboard?tab=${activeTab}`, tabTitle);
            trackEvent('dashboard_tab_view', { dashboard: 'beeyield', tab: activeTab });
        };
        if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
            const idleId = window.requestIdleCallback(report, { timeout: 2000 });
            return () => window.cancelIdleCallback(idleId);
        }
        const timerId = window.setTimeout(report, 0);
        return () => window.clearTimeout(timerId);
    }, [activeTab]);

    const handleTabChange = React.useCallback((tab: string, message?: string, action?: string) => {
        const canonical = resolveCanonicalTab(tab);
        if (canonical === 'about') {
            navigate('/about');
            return;
        }
        if (canonical === 'blogs') {
            navigate('/blogs');
            return;
        }
        if (canonical === 'auth') {
            navigate('/beeyield-login');
            return;
        }
        activeTabRef.current = canonical;

        if (tabSwitchRafRef.current !== null) {
            window.cancelAnimationFrame(tabSwitchRafRef.current);
            tabSwitchRafRef.current = null;
        }
        if (tabSwitchTimerRef.current !== null) {
            window.clearTimeout(tabSwitchTimerRef.current);
            tabSwitchTimerRef.current = null;
        }

        const commitTabSwitch = () => {
            React.startTransition(() => {
                if (canonical === 'assistant' && message) {
                    setAiInitialMessage(message);
                }
                if (message || action) {
                    setViewParams({ message, action });
                } else {
                    setViewParams((prev) => (prev === null ? prev : null));
                }
                setActiveTab(canonical);
            });
        };

        if (
            typeof window !== 'undefined' &&
            typeof window.requestAnimationFrame === 'function' &&
            (typeof document === 'undefined' || document.visibilityState !== 'hidden')
        ) {
            tabSwitchRafRef.current = window.requestAnimationFrame(() => {
                tabSwitchRafRef.current = null;
                tabSwitchTimerRef.current = window.setTimeout(() => {
                    tabSwitchTimerRef.current = null;
                    commitTabSwitch();
                }, 0);
            });
        } else {
            tabSwitchTimerRef.current = window.setTimeout(() => {
                tabSwitchTimerRef.current = null;
                commitTabSwitch();
            }, 0);
        }

        if (urlSyncTimerRef.current !== null) {
            window.clearTimeout(urlSyncTimerRef.current);
        }
        urlSyncTimerRef.current = window.setTimeout(() => {
            urlSyncTimerRef.current = null;
            React.startTransition(() => {
                setSearchParams(
                    (prev) => {
                        const next = new URLSearchParams(prev);
                        if (canonical === 'home') {
                            next.delete('tab');
                        } else {
                            next.set('tab', canonical);
                        }
                        next.delete('message');
                        next.delete('action');
                        return next;
                    },
                    { replace: false },
                );
            });
        }, 250);
    }, [navigate, setSearchParams]);

    const handleLogout = React.useCallback(async () => {
        await signOut('beeyield');
        navigate('/shop');
        toast.success(t('disconnected_success'));
    }, [signOut, navigate, t]);

    const refreshTelemetryData = React.useCallback(async () => {}, []);

    React.useEffect(() => {
        const tab = searchParams.get('tab');
        const message = searchParams.get('message');
        const action = searchParams.get('action');
        const resolved = tab ? resolveCanonicalTab(tab) : (isDirectAiRoute ? 'assistant' : 'home');
        if (resolved === activeTabRef.current && !message && !action) {
            return;
        }
        activeTabRef.current = resolved;
        React.startTransition(() => {
            setActiveTab((prev) => (prev === resolved ? prev : resolved));
            if (message || action) {
                setViewParams({ message: message || undefined, action: action || undefined });
            }
            if (message) {
                setAiInitialMessage(message);
            }
        });
    }, [searchParams, isDirectAiRoute]);

    React.useEffect(() => {
        if (authLoading || loading || !effectiveUser) return;
        const pendingState = getBeeYieldPendingOnboarding(effectiveEmail);
        if (!pendingState) return;
        if (!isBeeYieldNewSignup(effectiveUser, effectiveEmail)) {
            clearBeeYieldPendingOnboarding();
        }
    }, [authLoading, loading, effectiveEmail, effectiveUser]);

    const navItems: NavItem[] = React.useMemo(
        () =>
            BEEYIELD_NAV_GROUPS.map((group) => ({
                id: group.id,
                label: group.label,
                icon: group.items[0]?.icon || Home,
                submenuItems: group.items.map((item) => ({
                    id: item.id,
                    label: item.label,
                    icon: item.icon,
                })),
            })),
        [],
    );

    const handleToolErrorReset = React.useCallback(() => {
        resetFailedLazyImports();
        setToolRetryKey((k) => k + 1);
    }, []);

    const renderContent = () => {
        if (onboardingStep) {
            return (
                <ErrorBoundary onReset={handleToolErrorReset}>
                    <React.Suspense fallback={TOOL_LOADING_FALLBACK}>
                        <BeeYieldOnboardingWizard
                        step={onboardingStep}
                        apiaries={apiaries}
                        hives={hives}
                        devices={devices}
                        onComplete={async () => {
                            setOnboardingFinishedLocally(true);
                            clearBeeYieldPendingOnboarding();
                            if (effectiveUser?.id) {
                                localStorage.setItem(`beeyield_onboarding_completed_${effectiveUser.id}`, 'true');
                            }
                            await Promise.all([
                                refetchApiaries(),
                                refetchHives(),
                                refetchDevices(),
                            ]);
                            handleTabChange('home');
                        }}
                        onRefreshData={async () => {
                            await Promise.all([
                                refetchApiaries(),
                                refetchHives(),
                                refetchDevices(),
                            ]);
                        }}
                    />
                    </React.Suspense>
                </ErrorBoundary>
            );
        }
        return (
            <ErrorBoundary resetKey={`${activeTab}-${toolRetryKey}`} onReset={handleToolErrorReset}>
                <div data-beeyield-dashboard="true" className="w-full max-w-full">
                    <React.Suspense fallback={TOOL_LOADING_FALLBACK}>
                        {renderBaseContent()}
                    </React.Suspense>
                </div>
            </ErrorBoundary>
        );
    };

    const renderEmbedded = (component: React.ReactNode) => (
        <div className="w-full max-w-full mx-auto space-y-4 sm:space-y-6 pb-12 sm:pb-20 px-0 sm:px-2 beeyield-embedded-tool overflow-x-auto">
            {component}
        </div>
    );

    const renderBaseContent = () => {
        switch (activeTab) {
            case 'dashboard':
            case 'home': return <DashboardHomeView devices={devices} readings={readings} apiaries={apiaries} onTabChange={handleTabChange} />;
            case 'assistant':
            case 'agro-intelligence': return (
                <LovableBeeYieldAI
                    embedded={true}
                    initialMessage={aiInitialMessage || viewParams?.message}
                    onInitialMessageConsumed={() => { setAiInitialMessage(null); setViewParams(null); }}
                    onTabChange={handleTabChange}
                />
            );
            case 'whatsapp':
            case 'whatsapp-alerts':
            case 'whatsapp-ceba':
                return renderEmbedded(<WhatsAppHubView onTabChange={handleTabChange} embedded={true} />);
            // Pollination & Yield (Consolidated canonical tools + legacy aliases)
            case 'precision-pollination-folder':
            case 'precision-pollination-home':
            case 'pollination-planning':
            case 'pollination-planning-ai':
            case 'pollination-engine': return <PollinationEngine onTabChange={handleTabChange} embedded={true} />;
            case 'pollination-grid':
            case 'precision-drilldown':
            case 'precision-pollination-grid': return renderEmbedded(<PrecisionDrilldown isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} onOpenPlanning={() => handleTabChange('pollination-engine')} />);
            case 'pollination-calcs':
            case 'beeyield-calculators': return renderEmbedded(<PollinationCalcs isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'harvest-calculator':
            case 'bee-calculator':
            case 'yield-predict':
            case 'yield-projection': return renderEmbedded(<YieldProjection isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'activity-counter':
            case 'vpm-counter': return <FlightMapView onTabChange={handleTabChange} initialSection="counter" />;
            case 'activity-forecast':
            case 'bfh-forecast': return <FlightMapView onTabChange={handleTabChange} initialSection="forecast" />;
            case 'moa-viewer':
            case 'moa-view': return <PollinationEngine onTabChange={handleTabChange} embedded={true} initialSection="moa" />;
            case 'moa-compare': return <PollinationEngine onTabChange={handleTabChange} embedded={true} initialSection="moa-compare" />;
            case 'forage-zones':
            case 'forage-zones-page': return renderEmbedded(<ForageZonesPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);

            // Diagnostics AI (Consolidated: 1 Vision, 1 Sound, 1 Varroa, 1 Health Scorecard, 1 Health Guide)
            case 'beevision-lab':
            case 'image-analysis':
            case 'photo-triage':
            case 'photo-analysis':
                return renderEmbedded(
                    <BeeVisionCVLab
                        embedded={true}
                        hives={hives}
                        apiaries={apiaries}
                        onTabChange={handleTabChange}
                        onClose={() => handleTabChange('home')}
                    />
                );
            case 'sound':
            case 'sound-audit':
            case 'sound-analysis':
            case 'acoustic-spectral': return renderEmbedded(<SoundAnalysis isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'varroa':
            case 'varroa-simulator': return renderEmbedded(<VarroaSimulator isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'hive-health':
            case 'sensor-vitals': return renderEmbedded(<HiveHealthDashboard isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'about-beeyield-ai':
            case 'about-ai': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} initialTab="about" onTabChange={handleTabChange} />);
            case 'about':
            case 'blogs':
            case 'auth': return null;

            case 'site-map': return renderEmbedded(<HivePlacementMap isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'hpa-optimizer': return <HpaOptimizer embedded={true} />;
            case 'site-reports-tactical':
            case 'pollination-reports': return <PollinationReports />;
            case 'pollination-lookup': return renderEmbedded(<PollinationCharts isOpen={true} onClose={() => handleTabChange('home')} embedded={true} initialTab="stocking" />);
            case 'pollination-analytics': return renderEmbedded(<PollinationCharts isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'bloom-tracking':
            case 'bloom-phenology': return renderEmbedded(<BloomPhenologyEmbed isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'flight-map':
            case 'flight-mapping-tactical':
            case 'flight-tracker': return <FlightMapView onTabChange={handleTabChange} />;
            case 'sensor-alerts':
            case 'alerts': return renderEmbedded(<AlertsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'places':
            case 'apiaries':
            case 'apiaries-weather': return <MyPlacesView onTabChange={handleTabChange} initialParams={viewParams} onboardingMode={onboardingStep === 'apiary'} />;
            case 'weather':
            case 'live-weather':
            case 'weather-app':
            case 'agri-weather': return <WeatherToolView onTabChange={handleTabChange} />;
            case 'hives':
            case 'beeyield': return renderEmbedded(<BeeYieldHivesView onTabChange={handleTabChange} initialParams={viewParams} onboardingMode={onboardingStep === 'hive'} embedded={true} onClose={() => handleTabChange('home')} />);
            case 'inspections': return renderEmbedded(<InspectionsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'harvests-page':
            case 'harvests': return renderEmbedded(<HarvestsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'reports-exports': return <ReportsExportsView onTabChange={handleTabChange} />;
            case 'label-generator':
            case 'labels': return <LabelGeneratorView onTabChange={handleTabChange} />;
            case 'tasks':
            case 'task': return renderEmbedded(<TasksPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'integrations': return renderEmbedded(<IntegrationsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'support': return renderEmbedded(<SupportPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'preferences': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} initialTab="preferences" onTabChange={handleTabChange} />);
            case 'settings': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            default: return (
                <div className="flex flex-col items-center justify-center min-h-[400px] text-center p-8 bg-muted/30 rounded-2xl border border-dashed border-primary/20">
                    <h3 className="text-lg font-medium text-foreground">{navItems.find(i => i.id === activeTab)?.label || t('view_content')}</h3>
                    <p className="text-muted-foreground mt-1 max-w-sm font-medium">{t('under_development')}</p>
                </div>
            );
        }
    };

    const dashboardSeo = (
        <SEO
            title="BeeYield Dashboard"
            description="Monitor your apiaries, frames-per-acre pollination deployments, 24/7 IoT hive sensors, Bee Health AI checks, and honey harvests in BeeYield Dashboard."
            url="/beeyield-dashboard"
            noindex
        />
    );

    if (authLoading || beeyieldAccessLoading) return <BeeYieldPageShell className="bg-background flex flex-col items-center justify-center gap-4 p-0 md:p-0 -m-4 md:-m-6">{dashboardSeo}<img src="/logo.png" alt="Loading..." className="h-16 w-auto animate-pulse" /></BeeYieldPageShell>;

    const isBeeYieldActive = Boolean(beeyieldUser) && (isSoleAdminEmail(beeyieldUser?.email) || beeyieldAccess === true);

    if (!isBeeYieldActive) {
        if (beeyieldUser || shopUser) {
            return (
                <>
                    {dashboardSeo}
                    <ShopAccountBeeYieldNotice
                        email={beeyieldUser?.email || shopUser?.email}
                        accessToken={beeyieldSession?.access_token || shopSession?.access_token}
                        hasBeeYieldSession={Boolean(beeyieldUser)}
                        onActivated={async () => {
                            await refreshBeeYieldAccess();
                        }}
                    />
                </>
            );
        }

        return (
            <BeeYieldPageShell className="bg-background flex flex-col items-center justify-center p-8 font-sans text-foreground antialiased">
                {dashboardSeo}
                <div className="max-w-lg w-full text-center space-y-8">
                    <div className="w-20 h-20 rounded-3xl bg-card border border-border/40 flex items-center justify-center mx-auto shadow-sm">
                        <div className="flex flex-col text-center">
                            <span className="text-2xl font-bold text-foreground tracking-tighter leading-none">BeeYield <span className="text-primary">Dashboard</span></span>
                            <span className="text-[11px] font-bold text-primary mt-1 uppercase tracking-wide">Operational OS</span>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-foreground">Sign in to continue</h1>
                        <p className="text-sm text-muted-foreground font-medium leading-relaxed">You need an account to access the BeeYield Dashboard.</p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button onClick={() => navigate('/beeyield-login')} className="h-12 px-8 rounded-xl bg-beeyield-green text-foreground font-bold text-sm tracking-tight hover:bg-beeyield-green/90 transition-colors flex items-center justify-center gap-2"><LockIcon className="w-4 h-4" />Sign in</button>
                        <button onClick={() => navigate('/')} className="h-12 px-8 rounded-xl bg-card border border-border/40 text-foreground font-bold text-sm hover:bg-muted/50 transition-colors">Back home</button>
                    </div>
                </div>
            </BeeYieldPageShell>
        );
    }

    return (
        <ViewModeProvider>
            {dashboardSeo}
            <BeeYieldWorkspaceProvider
                apiaries={apiaries}
                hives={hives}
                devices={devices}
                readings={readings}
                activeTab={activeTab}
                userId={effectiveUser?.id}
            >
                <DashboardSwahiliTranslator>
                    <DashboardLayout activeTab={activeTab} onTabChange={handleTabChange} onLogout={handleLogout} navItems={navItems} hideHeader={!!onboardingStep} hideSidebar={true} hideBanner={!!onboardingStep}>
                        {!onboardingStep && <DashboardViewModeBar />}
                        {renderContent()}
                    </DashboardLayout>
                </DashboardSwahiliTranslator>
            </BeeYieldWorkspaceProvider>
        </ViewModeProvider>
    );
};

export default BeeYieldDashboard;
