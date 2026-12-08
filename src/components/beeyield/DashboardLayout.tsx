import React, { useState, useMemo } from 'react';
import GlassSidebar from './GlassSidebar';
import { NavItem } from './DashboardSidebar';
import DashboardHeader from './DashboardHeader';
import QuickActionModal from './QuickActionModal';
import FirstStepsBanner from './FirstStepsBanner';
import ToolSidebar, { type ToolGroup } from './lovable_ai/ToolSidebar';
import { useAuth } from '@/contexts/AuthContext';
import { OfflineStatusBanner } from '@/components/common/OfflineStatusBanner';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';
import {
    Home, Compass, Hexagon, Heart, ClipboardList, CheckSquare, AudioLines, Bug, MapPin,
    Calculator, Layers, Package, BarChart3, Target, Flower2, Sprout,
    Plane, HeartPulse, Info, Download, Plug, Cpu, LifeBuoy,
    Settings, LogIn, LogOut, Tag, FileBarChart, Navigation, Camera
} from 'lucide-react';

export type DeviceMode = 'auto' | 'phone' | 'pad' | 'laptop';

interface DashboardLayoutProps {
    children: React.ReactNode;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: NavItem[];
    isAdmin?: boolean;
    hideHeader?: boolean;
    hideSidebar?: boolean;
    hideBanner?: boolean;
}

const DashboardLayout: React.FC<DashboardLayoutProps> = ({
    children,
    activeTab,
    onTabChange,
    onLogout,
    navItems,
    isAdmin = false,
    hideHeader = false,
    hideSidebar = true,
    hideBanner = false
}) => {
    const { user, beeyieldUser } = useAuth();
    const currentUser = user || beeyieldUser;
    const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
    const [toolsDrawerOpen, setToolsDrawerOpen] = useState(() => {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('beeyield_tools_rail_open');
            if (saved !== null) return saved === 'true';
            return window.innerWidth >= 1024;
        }
        return true;
    });

    const toggleToolsDrawer = () => {
        setToolsDrawerOpen(prev => {
            const next = !prev;
            if (typeof window !== 'undefined') {
                localStorage.setItem('beeyield_tools_rail_open', String(next));
            }
            return next;
        });
    };

    const toolGroups: ToolGroup[] = useMemo(() => [
        {
            label: "Apiary operations",
            items: [
                { id: 'home', label: "Dashboard Home", icon: Home, onClick: () => onTabChange('home') },
                { id: 'beeyield', label: "Hives & Colonies", icon: Hexagon, onClick: () => onTabChange('beeyield') },
                { id: 'assistant', label: "Ceba AI", icon: Hexagon, onClick: () => onTabChange('assistant') },
                { id: 'apiaries-weather', label: "Apiaries & Live Weather", icon: Compass, onClick: () => onTabChange('apiaries-weather') },
                { id: 'hive-health', label: "Hive Health Dashboard", icon: HeartPulse, onClick: () => onTabChange('hive-health') },
                { id: 'inspections', label: "Inspections & Diagnostics", icon: ClipboardList, onClick: () => onTabChange('inspections') },
                { id: 'tasks', label: "My Tasks & Schedules", icon: CheckSquare, onClick: () => onTabChange('tasks') },
                { id: 'sound-analysis', label: "Acoustic Audit (Sound Analysis)", icon: AudioLines, onClick: () => onTabChange('sound-analysis') },
                { id: 'sensor-alerts', label: "Alerts", icon: Bug, onClick: () => onTabChange('sensor-alerts') },
                { id: 'site-map', label: "Hive Placement Map", icon: MapPin, onClick: () => onTabChange('site-map') },
                { id: 'feeding-schedule', label: "Feeding Schedule Timeline", icon: Calculator, onClick: () => onTabChange('feeding-schedule') },
                { id: 'apiary-sizing', label: "Apiary & Equipment Sizing", icon: Layers, onClick: () => onTabChange('apiary-sizing') },
            ]
        },
        {
            label: "Yield & pollination",
            items: [
                { id: 'harvests', label: "Harvest Logs & Verification", icon: Package, onClick: () => onTabChange('harvests') },
                { id: 'harvest-calculator', label: "Harvest Calculator", icon: Calculator, onClick: () => onTabChange('harvest-calculator') },
                { id: 'yield-projection', label: "Honey Yield Projection", icon: BarChart3, onClick: () => onTabChange('yield-projection') },
                { id: 'precision-drilldown', label: "Precision Pollination Drilldown", icon: Target, onClick: () => onTabChange('precision-drilldown') },
                { id: 'pollination-planning-ai', label: "Pollination Planning", icon: Target, onClick: () => onTabChange('pollination-planning-ai') },
                { id: 'pollination-calcs', label: "Pollination Calcs", icon: Calculator, onClick: () => onTabChange('pollination-calcs') },
                { id: 'pollination-analytics', label: "Pollination Data & Charts", icon: BarChart3, onClick: () => onTabChange('pollination-analytics') },
                { id: 'pollination-lookup', label: "Stocking Density Lookup", icon: Flower2, onClick: () => onTabChange('pollination-lookup') },
                { id: 'moa-view', label: "MOA — Multi-Objective View", icon: Layers, onClick: () => onTabChange('moa-view') },
                { id: 'moa-compare', label: "MOA Run Comparison", icon: Layers, onClick: () => onTabChange('moa-compare') },
            ]
        },
        {
            label: "Bloom & flight",
            items: [
                { id: 'bloom-phenology', label: "Bloom Phenology", icon: Sprout, onClick: () => onTabChange('bloom-phenology') },
                { id: 'flight-tracker', label: "Bee Flight & Activity Tracker", icon: Plane, onClick: () => onTabChange('flight-tracker') },
                { id: 'flight-map', label: "Flight Map (Live Aerial Range)", icon: Navigation, onClick: () => onTabChange('flight-map') },
                { id: 'vpm-counter', label: "Activity Counter (IoT Synced)", icon: Camera, onClick: () => onTabChange('vpm-counter') },
                { id: 'bfh-forecast', label: "Bee Activity Forecaster", icon: BarChart3, onClick: () => onTabChange('bfh-forecast') },
                { id: 'florage-page', label: "Florage Database", icon: Sprout, onClick: () => onTabChange('florage-page') },
                { id: 'forage-zones', label: "Forage Zones & Floral Resources", icon: Flower2, onClick: () => onTabChange('forage-zones') },
            ]
        },
        {
            label: "Knowledge & reference",
            items: [
                { id: 'reports-exports', label: "Reports & Exports", icon: FileBarChart, onClick: () => onTabChange('reports-exports') },
                { id: 'bee-diseases', label: "Bee Diseases (Editable)", icon: HeartPulse, onClick: () => onTabChange('bee-diseases') },
                { id: 'varroa-simulator', label: "Varroa Simulator", icon: HeartPulse, onClick: () => onTabChange('varroa-simulator') },
                { id: 'beeyield-calculators', label: "Beeyield Calculators", icon: Calculator, onClick: () => onTabChange('beeyield-calculators') },
                { id: 'knowledge-search', label: "Knowledge Base Search", icon: Info, onClick: () => onTabChange('knowledge-search') },
                { id: 'dataset-import', label: "Dataset Import & Re-index", icon: Download, onClick: () => onTabChange('dataset-import') },
            ]
        },
        {
            label: "Business & devices",
            items: [
                { id: 'label-generator', label: "Label Generator & QR Codes", icon: Tag, onClick: () => onTabChange('label-generator') },
                { id: 'integrations', label: "Integrations (Shopify, QuickBooks, eTIMS)", icon: Plug, onClick: () => onTabChange('integrations') },
                { id: 'measurement-tools', label: "My Devices, USB, Bluetooth & Online", icon: Cpu, onClick: () => onTabChange('measurement-tools') },
                { id: 'support', label: "Support & Tickets", icon: LifeBuoy, onClick: () => onTabChange('support') },
                { id: 'settings', label: "Settings — Control Center", icon: Settings, onClick: () => onTabChange('settings') },
                currentUser ? {
                    label: `Sign out (${currentUser.email || 'Logged in'})`,
                    icon: LogOut,
                    onClick: onLogout,
                } : {
                    label: "Sign in / Sign up",
                    icon: LogIn,
                    onClick: () => onTabChange('auth'),
                },
            ]
        }
    ], [onTabChange, currentUser, onLogout]);

    return (
        <div className="flex h-[100dvh] min-h-[100dvh] w-full bg-background overflow-hidden font-sans text-foreground selection:bg-primary/30 selection:text-foreground">
            {/* Sidebar */}
            {!hideSidebar && (
                <GlassSidebar
                    activeTab={activeTab}
                    onTabChange={onTabChange}
                    onLogout={onLogout}
                    navItems={navItems}
                    mobileOpen={mobileSidebarOpen}
                    onMobileClose={() => setMobileSidebarOpen(false)}
                />
            )}

            {/* BeeYield AI ToolSidebar Rail matching companion 1:1 */}
            <ToolSidebar
                groups={toolGroups}
                open={toolsDrawerOpen}
                onClose={() => setToolsDrawerOpen(false)}
                activeTab={activeTab}
            />

            {/* Main content */}
            <main className={cn(
                "flex-1 flex flex-col h-full overflow-hidden relative transition-all duration-300",
                hideSidebar ? "md:pl-0" : "md:pl-[280px]"
            )}>
                {/* Offline Field Fallback Banner */}
                <OfflineStatusBanner />

                {!hideHeader && (
                    <DashboardHeader
                        onLogout={onLogout}
                        onTabChange={onTabChange}
                        activeTab={activeTab}
                        onQuickAction={() => setIsQuickActionOpen(true)}
                        navItems={navItems}
                        onToggleMobileSidebar={hideSidebar ? toggleToolsDrawer : () => setMobileSidebarOpen(prev => !prev)}
                        onToggleToolsDrawer={toggleToolsDrawer}
                    />
                )}

                <QuickActionModal
                    isOpen={isQuickActionOpen}
                    onClose={() => setIsQuickActionOpen(false)}
                    onSuccess={() => {}}
                />

                {/* Content Area - Naturally Responsive Fluid Viewport */}
                <div className="beeyield-dashboard-surface flex-1 overflow-y-auto overscroll-y-contain custom-scrollbar relative bg-muted/15 touch-pan-y">
                    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 md:px-7 py-3.5 sm:py-5 md:py-6 relative z-10 overflow-x-hidden">
                        {!isAdmin && !hideBanner && <FirstStepsBanner onTabChange={onTabChange} />}
                        <motion.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                            className="w-full max-w-full overflow-x-hidden space-y-5"
                        >
                            {children}
                        </motion.div>
                    </div>
                </div>
            </main>

            <style>{`
                .custom-scrollbar { -webkit-overflow-scrolling: touch; }
                .custom-scrollbar::-webkit-scrollbar { width: 5px; height: 5px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(120, 113, 108, 0.22); border-radius: 9999px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(120, 113, 108, 0.38); }

                /* Unified Data Table & Numeric Polish across all BeeYield Dashboard views */
                .beeyield-dashboard-surface table {
                    width: 100%;
                    border-collapse: separate;
                    border-spacing: 0;
                    font-variant-numeric: tabular-nums;
                }
                .beeyield-dashboard-surface thead th {
                    background: color-mix(in srgb, hsl(var(--muted)) 65%, transparent);
                    font-size: 11px;
                    font-weight: 700;
                    letter-spacing: 0.04em;
                    text-transform: uppercase;
                    color: hsl(var(--muted-foreground));
                    padding: 0.65rem 0.875rem;
                    border-bottom: 1px solid hsl(var(--border));
                    white-space: nowrap;
                }
                .beeyield-dashboard-surface tbody td {
                    padding: 0.7rem 0.875rem;
                    border-bottom: 1px solid color-mix(in srgb, hsl(var(--border)) 55%, transparent);
                    vertical-align: middle;
                }
                .beeyield-dashboard-surface tbody tr:last-child td {
                    border-bottom: none;
                }
                .beeyield-dashboard-surface tbody tr:nth-child(even) {
                    background: color-mix(in srgb, hsl(var(--muted)) 22%, transparent);
                }
                .beeyield-dashboard-surface tbody tr:hover {
                    background: color-mix(in srgb, #f59e0b 7%, transparent);
                }
            `}</style>
        </div>
    );
};

export default DashboardLayout;
