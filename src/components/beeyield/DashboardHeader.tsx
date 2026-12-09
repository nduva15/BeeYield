import React from "react";
import { cn } from "@/lib/utils";
import {
  Home,
  LogIn,
  Calendar,
  Calculator,
  Sprout,
  Flower2,
  Target,
  Box,
  CheckSquare,
  Compass,
  Layers,
  Search,
  Bell,
  Settings,
  ChevronDown,
  Plus,
  LogOut,
  Sun,
  Moon,
  Activity,
  ShieldCheck,
  Hexagon,
  Command,
  Menu,
  Lock,
  Unlock,
  LayoutGrid,
  ClipboardList,
  Award,
  MapPin,
  Navigation,
  Bot,
  Brain,
  Heart,
  Volume2,
  Bug,
  Sparkles,
  Gauge,
  Cpu,
  Scale,
  Zap,
  Puzzle,
  LifeBuoy,
  Plane,
  HeartPulse,
  Info,
  Download,
  Plug,
  Package,
  AudioLines,
  BarChart3,
  Tag,
  Camera,
  Globe,
} from "lucide-react";
import { NavItem } from "./DashboardSidebar";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUnits } from "@/contexts/UnitContext";
import RegionalPreferencesCard from "./RegionalPreferencesCard";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import AvatarPickerDialog from "./AvatarPickerDialog";
import { subscribeToAvatarSync, getCachedAvatar } from "@/services/avatarSyncService";
import { useTheme } from "@/contexts/ThemeContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { beeyieldService, SensorAlert } from "@/services/beeyieldService";
import { formatDistanceToNow } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import AddApiaryModal from "@/components/AddApiaryModal";
import { AddHiveModal } from "@/components/AddHiveModal";
import NewRecordModal from "./NewRecordModal";
import { FieldTimezoneIndicator } from "@/components/telemetry/FieldTimezoneIndicator";
import { toast } from "sonner";
import {
  CEBA_NOTIS_EVENT,
  type CebaBriefingPreference,
  type CebaNotification,
  getCebaBriefingPreference,
  getCebaNotifications,
  markAllCebaNotificationsRead,
  markCebaNotificationRead,
  runCebaDailyBriefing,
  setCebaBriefingPreference,
} from "@/services/cebaDailyBriefingService";
import { buildNotificationCebaPrompt } from "@/lib/cebaNotificationPrompt";


interface DashboardHeaderProps {
  onTabChange: (tab: string, message?: string, action?: string) => void;
  onLogout: () => void;
  activeTab: string;
  onQuickAction?: () => void;
  navItems?: NavItem[];
  onToggleMobileSidebar?: () => void;
  deviceMode?: "auto" | "phone" | "pad" | "laptop";
  onDeviceModeChange?: (mode: "auto" | "phone" | "pad" | "laptop") => void;
  onToggleToolsDrawer?: () => void;
  isToolsDrawerOpen?: boolean;
}

const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  onTabChange,
  onLogout,
  activeTab,
  onQuickAction,
  navItems = [],
  onToggleMobileSidebar,
  deviceMode = "auto",
  onDeviceModeChange,
  onToggleToolsDrawer,
  isToolsDrawerOpen = false,
}) => {
  const { user, beeyieldUser } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { tempUnitLabel, weightUnitLabel } = useUnits();
  const { theme, setTheme } = useTheme();
  const [alerts, setAlerts] = React.useState<SensorAlert[]>([]);
  const [dropdownQuery, setDropdownQuery] = React.useState("");
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = React.useState(false);
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = React.useState(false);
  const [isAddApiaryOpen, setIsAddApiaryOpen] = React.useState(false);
  const [isAddHiveOpen, setIsAddHiveOpen] = React.useState(false);
  const [isNewRecordModalOpen, setIsNewRecordModalOpen] = React.useState(false);
  const [newRecordInitialTab, setNewRecordInitialTab] = React.useState<"apiary" | "hive">("hive");

  React.useEffect(() => {
    let isScrolled = false;
    const handleScroll = () => {
      const nextScrolled = window.scrollY > 20;
      if (nextScrolled !== isScrolled) {
        isScrolled = nextScrolled;
        setScrolled(nextScrolled);
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });

    const fetchAlerts = async () => {
      const data = await beeyieldService.getSensorAlerts(false, 5);
      setAlerts(data);
    };
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 300000);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      clearInterval(interval);
    };
  }, []);

  const activeUser = beeyieldUser || user;
  const userFullName =
    activeUser?.user_metadata?.full_name || activeUser?.user_metadata?.name || "";
  const userEmail = activeUser?.email || "";
  const userName = (userFullName || userEmail?.split("@")[0] || "Beekeeper").split(" ")[0];
  const effectiveUserId = activeUser?.id || "";

  const [cebaNotis, setCebaNotis] = React.useState<CebaNotification[]>([]);
  const [briefingPref, setBriefingPref] = React.useState<CebaBriefingPreference>({ enabled: true, time: "07:00" });
  const [runningBriefing, setRunningBriefing] = React.useState(false);

  React.useEffect(() => {
    if (!effectiveUserId) {
      setCebaNotis([]);
      return;
    }

    const syncLocal = () => {
      setCebaNotis(getCebaNotifications(effectiveUserId));
      setBriefingPref(getCebaBriefingPreference(effectiveUserId));
    };
    syncLocal();

    const checkDailyBriefing = async () => {
      const created = await runCebaDailyBriefing(effectiveUserId, { farmerName: userName });
      if (created) {
        setCebaNotis(getCebaNotifications(effectiveUserId));
        toast.info(`CEBA AI Daily Update: ${created.summary}`);
      }
    };

    void checkDailyBriefing();
    const timer = window.setInterval(() => {
      void checkDailyBriefing();
    }, 60000);

    window.addEventListener(CEBA_NOTIS_EVENT, syncLocal);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(CEBA_NOTIS_EVENT, syncLocal);
    };
  }, [effectiveUserId, userName]);

  const handleRunBriefingNow = async () => {
    if (!effectiveUserId || runningBriefing) return;
    setRunningBriefing(true);
    try {
      const created = await runCebaDailyBriefing(effectiveUserId, { force: true, farmerName: userName });
      if (created) {
        setCebaNotis(getCebaNotifications(effectiveUserId));
        toast.success("CEBA AI apiary & weather briefing added to notifications");
      }
    } catch {
      toast.error("Could not generate CEBA AI update");
    } finally {
      setRunningBriefing(false);
    }
  };

  const unreadCebaCount = React.useMemo(
    () => cebaNotis.filter((n) => !n.read).length,
    [cebaNotis]
  );
  const totalBadgeCount = unreadCebaCount + alerts.length;

  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(() => {
    return (
      activeUser?.user_metadata?.avatar_url ||
      activeUser?.user_metadata?.picture ||
      (effectiveUserId ? getCachedAvatar(effectiveUserId) : null)
    );
  });

  // Automated cross-device and cross-tab avatar sync (strictly scoped to effectiveUserId)
  React.useEffect(() => {
    if (!effectiveUserId) return;
    const unsubscribe = subscribeToAvatarSync(effectiveUserId, (newUrl) => {
      setAvatarUrl(newUrl);
    });
    return () => {
      unsubscribe();
    };
  }, [effectiveUserId]);

  React.useEffect(() => {
    const directUrl =
      activeUser?.user_metadata?.avatar_url ||
      activeUser?.user_metadata?.picture ||
      (effectiveUserId ? getCachedAvatar(effectiveUserId) : null);
    setAvatarUrl(directUrl || null);
  }, [
    activeUser?.user_metadata?.avatar_url,
    activeUser?.user_metadata?.picture,
    effectiveUserId,
  ]);

  const navCategories = React.useMemo(
    () => [
      {
        title: "APIARY OPERATIONS",
        items: [
          { id: "home", label: "Dashboard Home", icon: Home },
          { id: "beeyield", label: "Hives & Colonies", icon: Hexagon },
          { id: "assistant", label: "Ceba AI", icon: Hexagon },
          { id: "apiaries-weather", label: "Apiaries & Live Weather", icon: Compass },
          { id: "hive-health", label: "Hive Health Dashboard", icon: HeartPulse },
          { id: "inspections", label: "Inspections & Diagnostics", icon: ClipboardList },
          { id: "tasks", label: "My Tasks & Schedules", icon: CheckSquare },
          { id: "sound-analysis", label: "Acoustic Audit (Sound Analysis)", icon: AudioLines },
          { id: "sensor-alerts", label: "Alerts", icon: Bug },
          { id: "site-map", label: "Hive Placement Map", icon: MapPin },
          { id: "feeding-schedule", label: "Feeding Schedule Timeline", icon: Calculator },
          { id: "apiary-sizing", label: "Apiary & Equipment Sizing", icon: Layers },
        ],
      },
      {
        title: "YIELD & POLLINATION",
        items: [
          { id: "harvests", label: "Harvest Logs & Verification", icon: Package },
          { id: "harvest-calculator", label: "Harvest Calculator", icon: Calculator },
          { id: "yield-projection", label: "Honey Yield Projection", icon: BarChart3 },
          { id: "precision-drilldown", label: "Precision Pollination Drilldown", icon: Target },
          { id: "pollination-planning-ai", label: "Pollination Planning", icon: Target },
          { id: "pollination-calcs", label: "Pollination Calcs", icon: Calculator },
          { id: "pollination-analytics", label: "Pollination Data & Charts", icon: BarChart3 },
          { id: "pollination-lookup", label: "Stocking Density Lookup", icon: Flower2 },
          { id: "moa-view", label: "MOA — Multi-Objective View", icon: Layers },
          { id: "moa-compare", label: "MOA Run Comparison", icon: Layers },
        ],
      },
      {
        title: "BLOOM & FLIGHT",
        items: [
          { id: "bloom-phenology", label: "Bloom Phenology", icon: Sprout },
          { id: "flight-tracker", label: "Bee Flight & Activity Tracker", icon: Plane },
          { id: "flight-map", label: "Flight Map (Live Aerial Range)", icon: Navigation },
          { id: "vpm-counter", label: "Activity Counter (IoT Synced)", icon: Camera },
          { id: "bfh-forecast", label: "Bee Activity Forecaster", icon: BarChart3 },
          { id: "florage-page", label: "Florage Database", icon: Sprout },
          { id: "forage-zones", label: "Forage Zones & Floral Resources", icon: Flower2 },
        ],
      },
      {
        title: "KNOWLEDGE & REFERENCE",
        items: [
          { id: "reports-exports", label: "Reports & Exports", icon: BarChart3 },
          { id: "bee-diseases", label: "Bee Diseases (Editable)", icon: HeartPulse },
          { id: "varroa-simulator", label: "Varroa Simulator", icon: HeartPulse },
          { id: "beeyield-calculators", label: "Beeyield Calculators", icon: Calculator },
          { id: "knowledge-search", label: "Knowledge Base Search", icon: Info },
          { id: "dataset-import", label: "Dataset Import & Re-index", icon: Download },
        ],
      },
      {
        title: "BUSINESS & DEVICES",
        items: [
          { id: "label-generator", label: "Label Generator & QR Codes", icon: Tag },
          { id: "integrations", label: "Integrations (Shopify, QuickBooks, eTIMS)", icon: Plug },
          { id: "measurement-tools", label: "My Devices, USB, Bluetooth & Online", icon: Cpu },
          { id: "support", label: "Support & Tickets", icon: LifeBuoy },
          { id: "settings", label: "Settings — Control Center", icon: Settings },
          { id: "auth", label: "Sign in / Sign up", icon: LogIn },
        ],
      },
    ],
    [],
  );

  const filteredCategories = React.useMemo(() => {
    const q = dropdownQuery.trim().toLowerCase();
    if (!q) return navCategories;
    return navCategories
      .map((c) => ({
        ...c,
        items: c.items.filter((i) => i.label.toLowerCase().includes(q)),
      }))
      .filter((c) => c.items.length > 0);
  }, [navCategories, dropdownQuery]);

  const currentItem =
    navCategories
      .flatMap((c) => c.items)
      .find(
        (i) =>
          i.id === activeTab ||
          ((activeTab === "beeyield" || activeTab === "hives") &&
            (i.id === "beeyield" || i.id === "hives")),
      ) || navItems.find((i) => i.id === activeTab);
  const CurrentIcon =
    currentItem?.icon ||
    (activeTab === "home"
      ? Home
      : activeTab === "beeyield" || activeTab === "hives"
        ? Hexagon
        : Sparkles);
  const currentLabel =
    currentItem?.label ||
    (activeTab === "home"
      ? "Dashboard Home"
      : activeTab === "beeyield" || activeTab === "hives"
        ? "Hives & Colonies"
        : activeTab.replace(/-/g, " "));

  const handleTabSelect = React.useCallback(
    (tabId: string) => {
      setDropdownOpen(false);
      requestAnimationFrame(() => {
        React.startTransition(() => {
          onTabChange(tabId);
        });
      });
    },
    [onTabChange],
  );

  return (
    <header
      className={cn(
        "h-14 sm:h-16 sticky top-0 z-40 w-full max-w-full flex items-center justify-between gap-1.5 sm:gap-2.5 px-2 sm:px-4 md:px-6 transition-all duration-300",
        "bg-white/95 dark:bg-[#100e0b]/95 backdrop-blur-md border-b border-stone-200/90 dark:border-stone-800 shadow-xs",
      )}
    >
      {/* Left: Mobile Sidebar Trigger & View Directory Dropdown */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 sm:flex-initial touch-manipulation">
        {/* Mobile Menu Button - Opens ToolSidebar / Mobile Drawer */}
        {(onToggleMobileSidebar || onToggleToolsDrawer) && (
          <button
            type="button"
            onClick={() => {
              if (onToggleMobileSidebar) {
                onToggleMobileSidebar();
              } else if (onToggleToolsDrawer) {
                onToggleToolsDrawer();
              }
            }}
            className="lg:hidden h-9 w-9 sm:h-10 sm:w-10 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform duration-150 group shadow-xs shrink-0 active:scale-95 touch-manipulation cursor-pointer"
            aria-label="Open BeeYield Dashboard Menu"
            title="Open BeeYield Dashboard Menu"
          >
            <Menu className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 dark:text-amber-400 group-hover:scale-105 transition-transform pointer-events-none select-none" />
          </button>
        )}

        {/* Directory Views Dropdown - Compact on phone so all right icons stay visible */}
        <DropdownMenu open={dropdownOpen} onOpenChange={setDropdownOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1.5 sm:gap-2.5 h-9 sm:h-10 px-2 sm:px-3.5 min-w-0 max-w-full bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl transition-all group outline-none shadow-xs text-stone-900 dark:text-white active:scale-95 touch-manipulation cursor-pointer"
              title="Ceba AI Tools & Views Directory"
              aria-label="Ceba AI Tools & Views Directory"
            >
              <div className="w-6 h-6 rounded-lg bg-amber-500/10 dark:bg-amber-500/20 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <CurrentIcon className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold tracking-tight text-stone-900 dark:text-white flex items-center gap-1 sm:gap-1.5 leading-none min-w-0">
                <span className="truncate max-w-[90px] xs:max-w-[120px] sm:max-w-[180px] pointer-events-none select-none">
                  {currentLabel}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0" />
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={8}
            collisionPadding={8}
            className="w-[min(calc(100vw-16px),340px)] sm:w-84 max-h-[75vh] overflow-y-auto rounded-3xl border border-stone-200/90 dark:border-stone-800 p-3 shadow-2xl bg-white/98 dark:bg-[#181512]/98 backdrop-blur-2xl text-stone-900 dark:text-stone-100 z-[120] custom-scrollbar ring-1 ring-black/5 dark:ring-white/5 animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 touch-pan-y"
          >
            {/* Search tools input */}
            <div className="p-1 mb-2.5 border-b border-stone-100 dark:border-stone-800/80">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={dropdownQuery}
                  onChange={(e) => setDropdownQuery(e.target.value)}
                  placeholder="Search tools & views..."
                  aria-label="Search tools & views"
                  className="w-full bg-stone-100/80 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 dark:text-white placeholder:text-stone-400 outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/30 transition-all"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              </div>
            </div>

            {filteredCategories.length === 0 ? (
              <p className="px-3 py-4 text-xs text-stone-400 text-center">
                No view matches “{dropdownQuery}”.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredCategories.map((category) => (
                  <div key={category.title} className="space-y-1">
                    <p className="px-2.5 mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
                      {category.title}
                    </p>
                    <div className="space-y-0.5">
                      {category.items.map((item) => {
                        const ItemIcon = item.icon;
                        const isActive =
                          activeTab === item.id ||
                          ((activeTab === "beeyield" || activeTab === "hives") &&
                            (item.id === "beeyield" || item.id === "hives"));
                        return (
                          <DropdownMenuItem
                            key={item.id}
                            onSelect={() => handleTabSelect(item.id)}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs cursor-pointer transition-all touch-manipulation",
                              isActive
                                ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold border border-amber-500/30 shadow-xs"
                                : "text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70 hover:text-stone-950 dark:hover:text-white active:bg-amber-500/10",
                            )}
                          >
                            <ItemIcon className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400 pointer-events-none" />
                            <span className="truncate flex-1 font-medium select-none pointer-events-none">
                              {item.label}
                            </span>
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 pointer-events-none" />
                            )}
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
      </div>

      {/* Right: Search, Quick Action, Alerts, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Search Bar (Desktop) */}
        <div className="relative hidden xl:flex items-center gap-2 px-3 py-1.5 bg-stone-100/80 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 rounded-2xl w-48 group-focus-within/search:w-64 transition-all group/search">
          <Search className="w-4 h-4 text-stone-400 group-focus-within/search:text-amber-500 transition-colors" />
          <input
            type="text"
            placeholder="Search..."
            className="bg-transparent border-none outline-none text-xs text-stone-900 dark:text-white placeholder:text-stone-400 w-full"
          />
          <kbd className="hidden md:inline text-[10px] text-stone-400 bg-stone-200/60 dark:bg-stone-800 px-1.5 py-0.5 rounded border border-stone-300/60 dark:border-stone-700">
            ⌘K
          </kbd>
        </div>

        {/* Field Orchard Solar Timezone */}
        <div className="hidden lg:block">
          <FieldTimezoneIndicator />
        </div>

        {/* Quick Action: New Record Button (Pops out New Record Modal with Add Hives and Add Apiary forms) */}

        <button
          type="button"
          onClick={() => {
            setNewRecordInitialTab("hive");
            if (onQuickAction) {
              onQuickAction();
            } else {
              setIsNewRecordModalOpen(true);
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:h-10 sm:px-4 rounded-xl sm:rounded-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:shadow-md transition-all duration-150 active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/30 touch-manipulation shrink-0"
          aria-label="Create new record"
          title="Create new record (Add Hive Colony or Add Apiary Site)"
        >
          <Plus className="w-4 h-4 pointer-events-none stroke-[2.5]" />
          <span className="hidden sm:inline pointer-events-none select-none">New Record</span>
        </button>

        {/* Notifications Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="relative h-9 w-9 sm:h-10 sm:w-10 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl flex items-center justify-center transition-colors group shadow-xs shrink-0 touch-manipulation cursor-pointer"
              aria-label="View Alerts & Notifications"
              title="View Alerts & Notifications"
            >
              <Bell className="w-4 h-4 text-stone-600 dark:text-stone-300 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors" />
              {totalBadgeCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm">
                  {totalBadgeCount > 9 ? "9+" : totalBadgeCount}
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            collisionPadding={8}
            className="w-[min(calc(100vw-16px),400px)] rounded-3xl border border-stone-200/90 dark:border-stone-800 p-3 shadow-2xl bg-white/98 dark:bg-[#181512]/98 backdrop-blur-md text-stone-900 dark:text-stone-100 z-[120] animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 ring-1 ring-black/5 dark:ring-white/5"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-orange-500/10 rounded-2xl mb-2.5 border border-amber-500/25 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white">
                    CEBA AI Updates &amp; Alerts
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                    {totalBadgeCount} unread · Daily at {briefingPref.time}
                  </p>
                </div>
              </div>
              {unreadCebaCount > 0 && effectiveUserId && (
                <button
                  type="button"
                  onClick={() => setCebaNotis(markAllCebaNotificationsRead(effectiveUserId))}
                  className="text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:underline shrink-0"
                >
                  Mark read
                </button>
              )}
            </div>

            {/* Daily Briefing Time & Manual Trigger Bar */}
            {effectiveUserId && (
              <div className="mb-2.5 px-3 py-2 rounded-2xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800 flex items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 font-medium">
                  <span>Daily weather/hive brief:</span>
                  <input
                    type="time"
                    value={briefingPref.time}
                    onChange={(e) => {
                      const next = setCebaBriefingPreference(effectiveUserId, { time: e.target.value, enabled: true });
                      setBriefingPref(next);
                      toast.success(`Daily CEBA AI briefing set for ${next.time}`);
                    }}
                    className="bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg px-1.5 py-0.5 text-[11px] font-mono font-semibold text-stone-900 dark:text-stone-100"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleRunBriefingNow()}
                  disabled={runningBriefing}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] disabled:opacity-50 transition-colors shrink-0"
                >
                  {runningBriefing ? "Running..." : "Run Now"}
                </button>
              </div>
            )}

            <div className="space-y-1.5 max-h-80 overflow-y-auto custom-scrollbar">
              {cebaNotis.map((n) => (
                <DropdownMenuItem
                  key={n.id}
                  onSelect={() => {
                    if (effectiveUserId) {
                      setCebaNotis(markCebaNotificationRead(effectiveUserId, n.id));
                    }
                    const prompt = buildNotificationCebaPrompt({
                      title: n.title,
                      message: n.summary,
                      details: (n as any).full_briefing || (n as any).body || n.summary,
                      severity: n.severity,
                      category: n.category,
                      createdAt: n.created_at,
                    });
                    onTabChange("assistant", prompt, "notification-assist");
                  }}
                  className={cn(
                    "flex items-start gap-3 px-3.5 py-3 rounded-2xl transition-colors cursor-pointer border",
                    n.read
                      ? "border-transparent hover:bg-stone-50 dark:hover:bg-stone-800/60"
                      : "bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-800/40 hover:bg-amber-50 dark:hover:bg-stone-800/80"
                  )}
                >
                  <div
                    className={cn(
                      "w-2 h-2 rounded-full mt-1.5 flex-shrink-0",
                      n.severity === "critical"
                        ? "bg-red-500"
                        : n.severity === "warning"
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    )}
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                        {n.title}
                      </p>
                      {!n.read && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300 line-clamp-2">
                      {n.summary}
                    </p>
                    <span className="block text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })} · Run in CEBA AI for help →
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}

              {alerts.map((n) => (
                <DropdownMenuItem
                  key={n.id}
                  onSelect={() => {
                    const prompt = buildNotificationCebaPrompt({
                      title: n.severity === "critical" ? "Critical Sensor Alert" : "Hive Sensor Alert",
                      message: n.message,
                      severity: n.severity,
                      category: "sensor-alert",
                      hiveLabel: (n as any).hive_label || (n as any).hive_id,
                      metric: (n as any).alert_type || (n as any).metric,
                      createdAt: n.created_at,
                    });
                    onTabChange("assistant", prompt, "notification-assist");
                  }}
                  className="flex items-start gap-3 px-3.5 py-3 rounded-2xl hover:bg-amber-50/80 dark:hover:bg-stone-800/80 transition-colors cursor-pointer border border-transparent hover:border-amber-200/60 dark:hover:border-stone-700/60"
                >
                  <div
                    className={cn(
                      "w-2 h-2 rounded-full mt-1.5 flex-shrink-0",
                      n.severity === "critical" ? "bg-red-500" : "bg-amber-500",
                    )}
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {n.message}
                    </p>
                    <span className="block text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })} · Run in CEBA AI for help →
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}

              {cebaNotis.length === 0 && alerts.length === 0 && (
                <div className="py-8 text-center space-y-1.5">
                  <Activity className="w-8 h-8 text-stone-400/60 mx-auto mb-1" />
                  <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
                    All Systems Optimal
                  </p>
                  <p className="text-[10px] text-stone-400">
                    Click &ldquo;Run Now&rdquo; for an instant CEBA AI weather &amp; hive update.
                  </p>
                </div>
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Profile Avatar Dropdown (Ultra-Polished Premium UI/UX) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1 sm:gap-2.5 h-9 sm:h-10 pl-1 pr-1.5 sm:pl-1.5 sm:pr-3 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl transition-colors group shadow-xs shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-500/30 touch-manipulation cursor-pointer"
              aria-label="User profile and account settings"
            >
              <div className="relative">
                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 p-[1.5px] flex items-center justify-center flex-shrink-0 overflow-hidden group-hover:scale-105 transition-transform shadow-xs">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={userName}
                      className="w-full h-full object-cover rounded-[10px]"
                    />
                  ) : (
                    <div className="w-full h-full rounded-[10px] flex items-center justify-center bg-amber-500 text-white font-black text-[11px]">
                      {userName.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1.5 ring-white dark:ring-stone-900 animate-pulse" />
              </div>
              <span className="hidden md:block text-xs font-bold text-stone-800 dark:text-stone-200 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors truncate max-w-[100px] pointer-events-none select-none">
                {userName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0" />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="end"
            sideOffset={8}
            collisionPadding={8}
            className="w-[min(calc(100vw-16px),320px)] rounded-3xl border border-stone-200/90 dark:border-stone-800 p-2.5 shadow-2xl bg-white/98 dark:bg-[#181512]/98 backdrop-blur-md text-stone-900 dark:text-stone-100 z-[120] animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 ring-1 ring-black/5 dark:ring-white/5"
          >
            {/* User Identity Header Card */}
            <div className="p-3 mb-2 rounded-2xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 dark:border-amber-500/15">
              <div className="flex items-center gap-3">
                <div
                  onSelect={() => {
                    requestAnimationFrame(() => {
                      React.startTransition(() => {
                        setIsAvatarPickerOpen(true);
                      });
                    });
                  }}
                  className="relative group/avatar cursor-pointer"
                  title="Click to change avatar or upload photo"
                >
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-400 p-0.5 shadow-sm overflow-hidden group-hover/avatar:ring-2 group-hover/avatar:ring-amber-500 transition-all">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={userName}
                        className="w-full h-full rounded-[14px] object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-[14px] bg-amber-500 flex items-center justify-center text-white font-black text-sm">
                        {userName.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center transition-opacity text-white">
                    <Camera className="w-3.5 h-3.5" />
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#181512]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white truncate">
                      {userFullName || userName}
                    </p>
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider">
                      Owner
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                    {userEmail || "Verified Apiary Owner"}
                  </p>
                </div>
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="space-y-1">
              {/* Choose / Change Avatar Button */}
              <DropdownMenuItem
                onSelect={() => {
                  requestAnimationFrame(() => {
                    React.startTransition(() => {
                      setIsAvatarPickerOpen(true);
                    });
                  });
                }}
                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-amber-900 dark:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 focus:bg-amber-500/20 dark:focus:bg-amber-500/25 group font-semibold border border-amber-500/20"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                  <Camera className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-stone-900 dark:text-white text-xs flex items-center gap-1.5">
                    Change Avatar / Photo
                    <Sparkles className="w-3 h-3 text-amber-500" />
                  </p>
                  <p className="text-[10px] text-amber-700 dark:text-amber-300 truncate">
                    Choose avatar or upload portrait
                  </p>
                </div>
              </DropdownMenuItem>

              {/* Language, Temperature & Weight Units Modal Trigger */}
              <DropdownMenuItem
                onClick={() => setIsPreferencesModalOpen(true)}
                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 dark:focus:bg-amber-500/15 group"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-stone-900 dark:text-white text-xs">
                    Language & Units
                  </p>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    {language} • {tempUnitLabel} • {weightUnitLabel}
                  </p>
                </div>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleTabSelect("settings")}
                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 dark:focus:bg-amber-500/15 group"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Settings className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-stone-900 dark:text-white text-xs">
                    Settings & Profile
                  </p>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    Apiary controls & security
                  </p>
                </div>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleTabSelect("apiaries-weather")}
                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 dark:focus:bg-amber-500/15 group"
              >
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-stone-900 dark:text-white text-xs">
                    Apiaries & Live Weather
                  </p>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    Location microclimates & hives
                  </p>
                </div>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleTabSelect("support")}
                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 dark:focus:bg-amber-500/15 group"
              >
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <LifeBuoy className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-stone-900 dark:text-white text-xs">
                    {t("nav_support") || "Support & Tickets"}
                  </p>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    Documentation & help desk
                  </p>
                </div>
              </DropdownMenuItem>

              {/* Quick Appearance / Theme Toggle item */}
              <div className="px-3 py-2 text-xs flex items-center justify-between rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800/80 my-1">
                <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400 flex items-center gap-2">
                  {theme === "dark" ? (
                    <Moon className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  Appearance
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTheme(theme === "dark" ? "light" : "dark");
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 shadow-xs hover:border-amber-400 transition-all flex items-center gap-1 cursor-pointer"
                >
                  {theme === "dark" ? "🌙 Dark Mode" : "☀️ Light Mode"}
                </button>
              </div>
            </div>

            <Separator className="my-1.5 bg-stone-200/80 dark:bg-stone-800" />

            {/* Sign Out Item */}
            <DropdownMenuItem
              onClick={onLogout}
              className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus:bg-rose-50 dark:focus:bg-rose-950/40 group font-semibold"
            >
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <LogOut className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-rose-600 dark:text-rose-400 text-xs">Sign Out</p>
                <p className="text-[10px] text-rose-500/80 dark:text-rose-400/70 truncate">
                  End active session securely
                </p>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Avatar Picker / Photo Upload Dialog */}
      <AvatarPickerDialog
        isOpen={isAvatarPickerOpen}
        onClose={() => setIsAvatarPickerOpen(false)}
        currentAvatarUrl={avatarUrl}
        userName={userFullName || userName}
        userId={user?.id}
      />

      {/* Pop-out New Record Modal (Apiaries and Hives matching Inspections UI/UX) */}
      {!onQuickAction && isNewRecordModalOpen && (
        <NewRecordModal
          isOpen={isNewRecordModalOpen}
          initialTab={newRecordInitialTab}
          onClose={() => setIsNewRecordModalOpen(false)}
        />
      )}

      {/* Pop-out Add Apiary Modal */}
      {isAddApiaryOpen && (
        <AddApiaryModal
          isOpen={isAddApiaryOpen}
          onClose={() => setIsAddApiaryOpen(false)}
          onSwitchToHive={() => {
            setIsAddApiaryOpen(false);
            setIsAddHiveOpen(true);
          }}
        />
      )}

      {/* Pop-out Add Hive Modal */}
      {isAddHiveOpen && (
        <AddHiveModal
          isOpen={isAddHiveOpen}
          onClose={() => setIsAddHiveOpen(false)}
          onSwitchToApiary={() => {
            setIsAddHiveOpen(false);
            setIsAddApiaryOpen(true);
          }}
        />
      )}

      {/* Quick Regional Preferences Dialog (Language, Temp Unit, Weight Unit) */}
      <Dialog open={isPreferencesModalOpen} onOpenChange={setIsPreferencesModalOpen}>
        <DialogContent className="sm:max-w-md p-0 bg-transparent border-none shadow-none">
          <RegionalPreferencesCard />
        </DialogContent>
      </Dialog>
    </header>
  );
};

export default DashboardHeader;
