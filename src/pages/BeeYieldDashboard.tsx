import React from 'react';
import ErrorBoundary from '@/components/beeyield/ErrorBoundary';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { beeyieldService, IoTDevice, SensorReading, Apiary, Hive } from '@/services/beeyieldService';
import { useApiaries, useHives } from '@/hooks/useApiaries';
import { useDevices } from '@/hooks/useDevices';
import { useSensorReadings } from '@/hooks/useSensorReadings';
import { useSensorAlerts } from '@/hooks/useSensorAlerts';
import { 
    LayoutGrid, MessageSquare, Box, LineChart, Signal, Bluetooth, Cpu, Usb, FileText, HelpCircle,
    Plus, Filter, SlidersHorizontal, MoreHorizontal, Battery, Wifi, Clock, AlertTriangle, CheckCircle2,
    X, ChevronDown, MapPin, Search, ClipboardList, Calculator, LifeBuoy, Settings,
    Hand, Map, TrendingUp, Volume2, Camera, BookOpen, Droplet, Flame, Zap, Building2, Home, PieChart,
    ArrowRightLeft, FileInput, Bot, Activity, Gauge, List, Layers, BarChart3, Upload, LayoutList, Hexagon, Puzzle,
    LogIn, UserPlus, Loader2, ArrowLeft, Shield, Lock as LockIcon, Bell, Banknote, Globe, Tag, ShieldCheck, Server,
    Navigation, FileBarChart, Brain, Crosshair, Scale, FileCheck, Bug, Calendar, Heart, Award, Sparkles, ScanEye
} from "lucide-react";
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { trackEvent, trackPageView } from '@/lib/analytics';
import DashboardLayout from '@/components/beeyield/DashboardLayout';
import { NavItem } from '@/components/beeyield/DashboardSidebar';
import { useLanguage } from '@/contexts/LanguageContext';
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { useSettings } from '@/contexts/SettingsContext';
import { SUPER_ADMIN_EMAIL } from '@/config/constants';
import {
    clearBeeYieldPendingOnboarding,
    getBeeYieldOnboardingProfile,
    getBeeYieldPendingOnboarding,
    isBeeYieldNewSignup,
} from '@/lib/beeyieldOnboarding';

// View Imports (All heavy dashboard tools lazy-loaded for fast initial load & smaller Vite chunks)
import { BeeYieldOnboardingStep } from '@/lib/beeyieldOnboarding';
const BeeYieldOnboardingWizard = React.lazy(() => import('@/components/beeyield/BeeYieldOnboardingWizard'));
const DashboardHomeView = React.lazy(() => import('@/components/beeyield/DashboardHomeView'));
const ApiariesPage = React.lazy(() => import('@/components/beeyield/lovable_ai/ApiariesPage'));
const MOACompare = React.lazy(() => import('@/components/beeyield/lovable_ai/MOACompare'));
const KnowledgeSearch = React.lazy(() => import('@/components/beeyield/lovable_ai/KnowledgeSearch'));
const ForageZonesPage = React.lazy(() => import('@/components/beeyield/lovable_ai/ForageZonesPage'));
const LovableBeeYieldAI = React.lazy(() => import('@/components/beeyield/lovable_ai/LovableIndex'));
const PollinationEngine = React.lazy(() => import('@/components/beeyield/PollinationEngine'));
const PrecisionPollinationView = React.lazy(() => import('@/components/beeyield/PrecisionPollinationView'));
const HpaOptimizer = React.lazy(() => import('@/components/beeyield/HpaOptimizer'));
const PollinationReports = React.lazy(() => import('@/pages/pollination/PollinationReports'));
const PollinationCalcs = React.lazy(() => import('@/components/beeyield/lovable_ai/PollinationCalcs'));
const SensorHealthView = React.lazy(() => import('@/components/beeyield/SensorHealthView'));
const MyPlacesView = React.lazy(() => import('@/components/beeyield/MyPlacesView'));
const BeeYieldHivesView = React.lazy(() => import('@/components/beeyield/BeeYieldHivesView'));
const FlightMapView = React.lazy(() => import('@/components/beeyield/FlightMapView'));
const MyNotesView = React.lazy(() => import('@/components/beeyield/MyNotesView'));
const MyRequestsView = React.lazy(() => import('@/components/beeyield/MyRequestsView'));
const BuyBeeYieldHubView = React.lazy(() => import('@/components/beeyield/BuyBeeYieldHubView'));
const MetersView = React.lazy(() => import('@/components/beeyield/MetersView'));
const SoundAnalysisView = React.lazy(() => import('@/components/beeyield/SoundAnalysisView'));
const SoundAnalysis = React.lazy(() => import('@/components/beeyield/lovable_ai/SoundAnalysis'));
const PhotoTriageView = React.lazy(() => import('@/components/beeyield/lovable_ai/PhotoTriageView'));
const AcousticSpectralView = React.lazy(() => import('@/components/beeyield/AcousticSpectralView'));
const HealthGuideView = React.lazy(() => import('@/components/beeyield/HealthGuideView'));
const ReportsExportsView = React.lazy(() => import('@/components/beeyield/ReportsExportsView'));
const LabelGeneratorView = React.lazy(() => import('@/components/beeyield/LabelGeneratorView'));
const PollinationPlanning = React.lazy(() => import('@/components/beeyield/lovable_ai/PollinationPlanning'));
const PollinationLookup = React.lazy(() => import('@/components/beeyield/lovable_ai/PollinationLookup'));
const PollinationCharts = React.lazy(() => import('@/components/beeyield/lovable_ai/PollinationCharts'));
const BeeDiseasesPage = React.lazy(() => import('@/components/beeyield/lovable_ai/BeeDiseasesPage'));
const BloomPhenologyEmbed = React.lazy(() => import('@/components/beeyield/lovable_ai/BloomPhenology'));
const FlightTrackerEmbed = React.lazy(() => import('@/components/beeyield/lovable_ai/BeeFlightTracker'));
const AlertsPage = React.lazy(() => import('@/components/beeyield/lovable_ai/AlertsPage'));
const HarvestCalculator = React.lazy(() => import('@/components/beeyield/lovable_ai/HarvestCalculator'));
const ActivityCounter = React.lazy(() => import('@/components/beeyield/lovable_ai/ActivityCounter'));
const ActivityForecaster = React.lazy(() => import('@/components/beeyield/lovable_ai/ActivityForecaster'));
const HivePlacementMap = React.lazy(() => import('@/components/beeyield/lovable_ai/HivePlacementMap'));
const PrecisionDrilldown = React.lazy(() => import('@/components/beeyield/lovable_ai/PrecisionDrilldown'));
const MOAView = React.lazy(() => import('@/components/beeyield/lovable_ai/MOAView'));
const FloragePage = React.lazy(() => import('@/components/beeyield/lovable_ai/FloragePage'));
const BeeyieldCalculators = React.lazy(() => import('@/components/beeyield/lovable_ai/BeeyieldCalculators'));
const VarroaSimulator = React.lazy(() => import('@/components/beeyield/lovable_ai/VarroaSimulator'));
const DatasetImport = React.lazy(() => import('@/components/beeyield/lovable_ai/DatasetImport'));
const FeedingSchedule = React.lazy(() => import('@/components/beeyield/lovable_ai/FeedingSchedule'));
const ApiarySizing = React.lazy(() => import('@/components/beeyield/lovable_ai/ApiarySizing'));
const YieldProjection = React.lazy(() => import('@/components/beeyield/lovable_ai/YieldProjection'));
const MeasurementDataTools = React.lazy(() => import('@/components/beeyield/lovable_ai/MeasurementDataTools'));
const HiveHealthDashboard = React.lazy(() => import('@/components/beeyield/lovable_ai/HiveHealthDashboard'));
const SupportPage = React.lazy(() => import('@/components/beeyield/lovable_ai/SupportPage'));
const SettingsPage = React.lazy(() => import('@/components/beeyield/lovable_ai/SettingsPage'));
const InspectionsPage = React.lazy(() => import('@/components/beeyield/lovable_ai/InspectionsPage'));
const TasksPage = React.lazy(() => import('@/components/beeyield/lovable_ai/TasksPage'));
const HarvestsPage = React.lazy(() => import('@/components/beeyield/lovable_ai/HarvestsPage'));
const IntegrationsPage = React.lazy(() => import('@/components/beeyield/lovable_ai/IntegrationsPage'));
const BeeVisionCVLab = React.lazy(() => import('@/components/beeyield/BeeVisionCVLab'));
const SystemDiagnosticsPanel = React.lazy(() => import('@/components/beeyield/SystemDiagnosticsPanel'));

type AuthMode = 'login' | 'register' | 'forgot-password';

const BeeYieldDashboard: React.FC = () => {
    const { user, loading: authLoading, signOut, beeyieldUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useLanguage();
    const { moduleFlags } = useSettings();
    const effectiveUser = beeyieldUser || user;
    const effectiveEmail = beeyieldUser?.email || user?.email;

    const isDirectAiRoute = location.pathname === '/beeyield-ai' || location.pathname === '/assistant';
    const [activeTab, setActiveTab] = React.useState(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get('tab') || (isDirectAiRoute ? 'assistant' : 'home');
    });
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
        [effectiveEmail, onboardingFinishedLocally]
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

    React.useEffect(() => {
        const tabTitle = activeTab === 'home' ? 'BeeYield Dashboard | BeeYield' : `BeeYield Dashboard — ${activeTab} | BeeYield`;
        document.title = tabTitle;
        trackPageView(`/beeyield-dashboard?tab=${activeTab}`, tabTitle);
        trackEvent('dashboard_tab_view', { dashboard: 'beeyield', tab: activeTab });
    }, [activeTab]);

    const [, startTabTransition] = React.useTransition();

    const handleTabChange = (tab: string, message?: string, action?: string) => {
        if (tab === 'assistant' && message) {
            setAiInitialMessage(message);
        }
        setViewParams({ message, action });
        startTabTransition(() => {
            setActiveTab(tab);
        });
    };

    const handleLogout = async () => {
        await signOut();
        navigate('/shop');
        toast.success(t('disconnected_success'));
    };

    const refreshTelemetryData = React.useCallback(async () => {}, []);

    React.useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const tab = params.get('tab');
        const message = params.get('message');
        const action = params.get('action');
        if (tab) {
            setActiveTab(tab);
            setViewParams({ message: message || undefined, action: action || undefined });
        }
        if (message) {
            setAiInitialMessage(message);
        }
    }, []);

    React.useEffect(() => {
        if (authLoading || loading || !effectiveUser) return;
        const pendingState = getBeeYieldPendingOnboarding(effectiveEmail);
        if (!pendingState) return;
        if (!isBeeYieldNewSignup(effectiveUser, effectiveEmail)) {
            clearBeeYieldPendingOnboarding();
        }
    }, [authLoading, loading, effectiveEmail, effectiveUser]);

    const navItems: NavItem[] = React.useMemo(() => [
        { id: 'home', label: 'Home', icon: Home },
        { id: 'assistant', label: 'Ceba AI', icon: Hexagon },
        {
            id: 'beeyield',
            label: 'Apiaries & Hives',
            icon: Hexagon,
            submenuItems: [
                { id: 'places', label: 'Apiaries', icon: MapPin },
                { id: 'hives', label: 'My Hives', icon: Hexagon },
                { id: 'inspections', label: 'Inspections', icon: Search },
                { id: 'harvests', label: 'Harvests', icon: Hand },
                { id: 'feeding-schedule', label: 'Feeding Schedule', icon: Calendar },
                { id: 'apiary-sizing', label: 'Apiary & Equipment Sizing', icon: Layers },
                { id: 'task', label: 'My Tasks', icon: ClipboardList },
                { id: 'notes', label: 'My Notes', icon: FileText },
            ]
        },
        {
            id: 'beevision-lab',
            label: 'Diagnostics AI',
            icon: ScanEye,
            submenuItems: [
                { id: 'beevision-lab', label: 'BeeVision CV Lab', icon: ScanEye },
                { id: 'image-analysis', label: 'Photo Triage', icon: Camera },
                { id: 'sound', label: 'Acoustic Monitor', icon: Volume2 },
                { id: 'varroa', label: 'Varroa Tracker & Sim', icon: TrendingUp },
                { id: 'hive-health', label: 'Hive Health Scorecard', icon: Heart },
                { id: 'sensor-alerts', label: 'Sensor Alerts', icon: Bell },
                { id: 'bee-diseases', label: 'Pathogen Database', icon: AlertTriangle },
                { id: 'health-guide', label: 'Health Guide', icon: BookOpen },
            ]
        },
        {
            id: 'precision-pollination-folder',
            label: 'Pollination & Yield',
            icon: Calculator,
            submenuItems: [
                {
                    title: 'Planning & Optimization',
                    items: [
                        { id: 'pollination-grid', label: 'Precision Pollination', icon: LayoutGrid },
                        { id: 'pollination-planning-ai', label: 'AI Pollination Plan', icon: Sparkles },
                        { id: 'pollination-engine', label: 'Pollination Planner', icon: Cpu },
                        { id: 'hpa-optimizer', label: 'Performance Optimizer', icon: Zap },
                        { id: 'beeyield-calculators', label: 'Calculator Hub', icon: Calculator },
                        { id: 'yield-projection', label: 'Honey Yield Projection', icon: BarChart3 },
                    ]
                },
                {
                    title: 'Maps, Forage & Phenology',
                    items: [
                        { id: 'site-map', label: 'Hive Placement Map', icon: MapPin },
                        { id: 'forage-zones', label: 'Forage Zones', icon: Crosshair },
                        { id: 'flight-map', label: 'Flight Map', icon: Navigation },
                        { id: 'bloom-tracking', label: 'Bloom Phenology', icon: Zap },
                        { id: 'florage-page', label: 'Forage Plant Library', icon: BookOpen },
                    ]
                },
                {
                    title: 'Analytics & Reports',
                    items: [
                        { id: 'pollination-analytics', label: 'Pollination Data', icon: BarChart3 },
                        { id: 'pollination-lookup', label: 'PSI Lookup', icon: Search },
                        { id: 'vpm-counter', label: 'Activity Counter', icon: Camera },
                        { id: 'bfh-forecast', label: 'Activity Forecast', icon: Zap },
                        { id: 'moa-view', label: 'MOA View', icon: Layers },
                        { id: 'site-reports-tactical', label: 'Pollination Reports', icon: FileBarChart },
                    ]
                },
            ]
        },
        { id: 'reports-exports', label: 'Reports & Exports', icon: FileBarChart },
        { id: 'label-generator', label: 'Labels & QR Codes', icon: Tag },
        { id: 'measurement-tools', label: 'Measurement Tools', icon: Activity },
        { id: 'dataset-import', label: 'Dataset Import', icon: FileInput },
        { id: 'requests', label: 'My Requests', icon: HelpCircle },
        { id: 'buy', label: 'Buy BeeYield Hub', icon: Cpu },
        {
            id: 'meters',
            label: 'Meters',
            icon: LayoutList,
            submenuItems: [
                { id: 'meters-dashboard', label: 'Dashboard', icon: Gauge },
                { id: 'meters-list', label: 'Meter List', icon: List },
                { id: 'meters-alarms', label: 'Alarms/Events', icon: Bell },
                { id: 'meters-payments', label: 'Payments', icon: Banknote },
                { id: 'meters-reports', label: 'Data Reports', icon: FileText },
                { id: 'meters-settings', label: 'Meter Configurations', icon: Settings },
            ]
        },
        { id: 'integrations', label: 'Integrations', icon: Puzzle },
        { id: 'system-diagnostics', label: 'System Diagnostics', icon: Server },
        { id: 'support', label: 'Support', icon: LifeBuoy },
        { id: 'preferences', label: 'Language & Units', icon: Globe },
        { id: 'settings', label: 'Settings', icon: Settings },
    ], []);

    const renderToolFallback = (
        <div className="w-full min-h-[320px] rounded-2xl border border-border bg-card/60 p-8 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
            <p className="text-xs font-medium">Loading tool workspace...</p>
        </div>
    );

    const renderContent = () => {
        if (onboardingStep) {
            return (
                <ErrorBoundary>
                    <React.Suspense fallback={renderToolFallback}>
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
            <ErrorBoundary>
                <React.Suspense fallback={renderToolFallback}>
                    {renderBaseContent()}
                </React.Suspense>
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
            case 'precision-pollination-folder':
            case 'precision-pollination-home': return <PrecisionPollinationView devices={devices} readings={readings} onTabChange={handleTabChange} activeSubPageOverride="home" />;
            case 'pollination-grid':
            case 'precision-drilldown':
            case 'precision-pollination-grid': return renderEmbedded(<PrecisionDrilldown isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'pollination-engine': return <PollinationEngine onTabChange={handleTabChange} />;
            case 'pollination-calcs': return renderEmbedded(<PollinationCalcs isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'harvest-calculator':
            case 'bee-calculator':
            case 'yield-predict': return renderEmbedded(<HarvestCalculator isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'activity-counter':
            case 'vpm-counter': return renderEmbedded(<ActivityCounter isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'activity-forecast':
            case 'bfh-forecast': return renderEmbedded(<ActivityForecaster isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'moa-viewer':
            case 'moa-view': return renderEmbedded(<MOAView isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'apiaries-weather':
            case 'apiaries': return renderEmbedded(<ApiariesPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'moa-compare': return renderEmbedded(<MOACompare isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'knowledge-search': return renderEmbedded(<KnowledgeSearch isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'forage-zones':
            case 'forage-zones-page': return renderEmbedded(<ForageZonesPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'sound-audit':
            case 'sound-analysis': return renderEmbedded(<SoundAnalysis isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'photo-triage':
            case 'photo-analysis': return renderEmbedded(<PhotoTriageView isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'beevision-lab':
                return renderEmbedded(
                    <BeeVisionCVLab
                        embedded={true}
                        hives={hives}
                        apiaries={apiaries}
                        onClose={() => handleTabChange('home')}
                    />
                );
            case 'system-diagnostics':
                return renderEmbedded(<SystemDiagnosticsPanel embedded={true} />);
            case 'about-beeyield-ai':
            case 'about-ai': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} initialTab="about" />);
            case 'about': navigate('/about'); return null;
            case 'blogs': navigate('/blogs'); return null;
            case 'auth': navigate('/beeyield-login'); return null;

            case 'florage-database':
            case 'florage-page': return renderEmbedded(<FloragePage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'site-map': return renderEmbedded(<HivePlacementMap isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'pollination-planning-ai': return renderEmbedded(<PollinationPlanning isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'pollination-planning': return <PollinationEngine onTabChange={handleTabChange} embedded={true} />;
            case 'hpa-optimizer': return <HpaOptimizer embedded={true} />;
            case 'pollination-lookup': return renderEmbedded(<PollinationLookup isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'pollination-analytics': return renderEmbedded(<PollinationCharts isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'bloom-tracking':
            case 'bloom-phenology': return renderEmbedded(<BloomPhenologyEmbed isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'flight-mapping-tactical':
            case 'flight-tracker': return renderEmbedded(<FlightTrackerEmbed isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'bee-diseases': return renderEmbedded(<BeeDiseasesPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'beeyield-calculators': return renderEmbedded(<BeeyieldCalculators isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'varroa-simulator': return renderEmbedded(<VarroaSimulator isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'dataset-import': return renderEmbedded(<DatasetImport isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'feeding-schedule': return renderEmbedded(<FeedingSchedule isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'apiary-sizing': return renderEmbedded(<ApiarySizing isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'yield-projection': return renderEmbedded(<YieldProjection isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'site-reports-tactical': return <PollinationReports />;
            case 'sensor-alerts':
            case 'alerts': return renderEmbedded(<AlertsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'hive-health': return renderEmbedded(<HiveHealthDashboard isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'sensor-vitals': return <SensorHealthView onTabChange={handleTabChange} />;
            case 'places': return <MyPlacesView onTabChange={handleTabChange} initialParams={viewParams} onboardingMode={onboardingStep === 'apiary'} />;
            case 'hives':
            case 'beeyield': return renderEmbedded(<BeeYieldHivesView onTabChange={handleTabChange} initialParams={viewParams} onboardingMode={onboardingStep === 'hive'} embedded={true} onClose={() => handleTabChange('home')} />);
            case 'inspections': return renderEmbedded(<InspectionsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'harvests-page':
            case 'harvests': return renderEmbedded(<HarvestsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'flight-map': return <FlightMapView />;

            case 'varroa': return renderEmbedded(<VarroaSimulator isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'acoustic-spectral': return <AcousticSpectralView onTabChange={handleTabChange} embedded={true} />;
            case 'sound': return <SoundAnalysisView onTabChange={handleTabChange} embedded={true} />;
            case 'image-analysis': return renderEmbedded(<PhotoTriageView isOpen={true} onClose={() => handleTabChange('home')} embedded={true} onTabChange={handleTabChange} />);
            case 'health-guide': return <HealthGuideView onTabChange={handleTabChange} initialParams={viewParams} />;
            case 'reports-exports': return <ReportsExportsView onTabChange={handleTabChange} />;
            case 'label-generator':
            case 'labels': return <LabelGeneratorView onTabChange={handleTabChange} />;
            case 'data':
            case 'devices':
            case 'online':
            case 'bluetooth':
            case 'usb':
            case 'measurement-tools': return renderEmbedded(<MeasurementDataTools isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'notes': return <MyNotesView onTabChange={handleTabChange} />;
            case 'requests': return <MyRequestsView onTabChange={handleTabChange} />;
            case 'tasks':
            case 'task': return renderEmbedded(<TasksPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'buy': return <BuyBeeYieldHubView onTabChange={handleTabChange} />;
            case 'meters': 
            case 'meters-dashboard':
            case 'meters-list':
            case 'meters-alarms':
            case 'meters-payments':
            case 'meters-reports':
            case 'meters-settings': return <MetersView onTabChange={handleTabChange} activeSubTab={activeTab} />;
            case 'integrations': return renderEmbedded(<IntegrationsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'support': return renderEmbedded(<SupportPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            case 'preferences': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} initialTab="preferences" />);
            case 'settings': return renderEmbedded(<SettingsPage isOpen={true} onClose={() => handleTabChange('home')} embedded={true} />);
            default: return (
                <div className="flex flex-col items-center justify-center min-h-[400px] text-center p-8 bg-muted/30 rounded-[2.5rem] border border-dashed border-primary/20">
                    <h3 className="text-lg font-medium text-foreground">{navItems.find(i => i.id === activeTab)?.label || t('view_content')}</h3>
                    <p className="text-muted-foreground mt-1 max-w-sm font-medium">{t('under_development')}</p>
                </div>
            );
        }
    };

    if (authLoading) return <BeeYieldPageShell className="bg-background flex flex-col items-center justify-center gap-4 p-0 md:p-0 -m-4 md:-m-6"><img src="/logo.png" alt="Loading..." className="h-16 w-auto animate-pulse" /></BeeYieldPageShell>;

    const isBeeYieldActive = Boolean(effectiveUser) || !!user?.user_metadata?.beeyield_active || ['info@beeyield.com', 'timothy@beeyield.com', 'timothynduva349@gmail.com', SUPER_ADMIN_EMAIL.toLowerCase()].includes(effectiveEmail?.toLowerCase() || '') || !!beeyieldUser;

    if (!effectiveUser || !isBeeYieldActive) {
        return (
            <BeeYieldPageShell className="bg-background flex flex-col items-center justify-center p-8 font-sans text-foreground antialiased">
                <div className="max-w-lg w-full text-center space-y-8">
                    <div className="w-20 h-20 rounded-3xl bg-card border border-border/40 flex items-center justify-center mx-auto shadow-sm">
                        <div className="flex flex-col text-center">
                            <span className="text-2xl font-bold text-foreground tracking-tighter leading-none">BeeYield <span className="text-primary">Dashboard</span></span>
                            <span className="text-[9px] font-bold text-primary mt-1 uppercase tracking-widest">Operational OS</span>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight text-foreground">Sign in to continue</h1>
                        <p className="text-sm text-muted-foreground font-medium leading-relaxed">You need an account to access the BeeYield Dashboard.</p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button onClick={() => navigate('/beeyield-login')} className="h-12 px-8 rounded-xl bg-beeyield-green text-foreground font-black text-sm tracking-tight hover:bg-beeyield-green/90 transition-colors flex items-center justify-center gap-2"><LockIcon className="w-4 h-4" />Sign in</button>
                        <button onClick={() => navigate('/')} className="h-12 px-8 rounded-xl bg-card border border-border/40 text-foreground font-bold text-sm hover:bg-muted/50 transition-colors">Back home</button>
                    </div>
                </div>
            </BeeYieldPageShell>
        );
    }

    return (
        <DashboardLayout activeTab={activeTab} onTabChange={handleTabChange} onLogout={handleLogout} navItems={navItems} hideHeader={!!onboardingStep} hideSidebar={true} hideBanner={!!onboardingStep}>
            {renderContent()}
        </DashboardLayout>
    );
};

export default BeeYieldDashboard;
