import React from "react";
import { cn } from "@/lib/utils";
import {
  Home,
  LogIn,
  Calculator,
  Sprout,
  Flower2,
  Target,
  Check,
  CheckSquare,
  Compass,
  Search,
  Settings,
  ChevronDown,
  Plus,
  LogOut,
  Sun,
  Moon,
  Hexagon,
  Menu,
  ClipboardList,
  MapPin,
  Navigation,
  Bug,
  Sparkles,
  LifeBuoy,
  HeartPulse,
  Plug,
  Package,
  AudioLines,
  BarChart3,
  Tag,
  Camera,
  Globe,
  Wifi,
  WifiOff,
  ScanEye,
} from "lucide-react";
import { NavItem } from "./DashboardSidebar";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/contexts/LanguageContext";
import type { LanguageCode } from "@/lib/translations";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { beeyieldService, SensorAlert } from "@/services/beeyieldService";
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
  runCebaDailyBriefing,
} from "@/services/cebaDailyBriefingService";
import { NotificationsPopover } from "./NotificationsPopover";
import { findNavItem } from "@/config/beeyieldNavigation";
import { useBeeYieldWorkspace } from "@/contexts/BeeYieldWorkspaceContext";
import { DashboardCommandPalette } from "./DashboardCommandPalette";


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
  const [langMenuOpen, setLangMenuOpen] = React.useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);
  const handleDropdownOpenChange = React.useCallback((open: boolean) => {
    React.startTransition(() => setDropdownOpen(open));
  }, []);
  const handleLangMenuOpenChange = React.useCallback((open: boolean) => {
    React.startTransition(() => setLangMenuOpen(open));
  }, []);
  const handleProfileMenuOpenChange = React.useCallback((open: boolean) => {
    React.startTransition(() => setProfileMenuOpen(open));
  }, []);
  const [displayLang, setDisplayLang] = React.useState<LanguageCode>(language);
  const langTimerRef = React.useRef<number | null>(null);
  const langRafRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setDisplayLang(language);
  }, [language]);

  React.useEffect(() => {
    return () => {
      if (langRafRef.current !== null) window.cancelAnimationFrame(langRafRef.current);
      if (langTimerRef.current !== null) window.clearTimeout(langTimerRef.current);
    };
  }, []);

  const handleLanguageSwitch = React.useCallback(
    (code: LanguageCode, toastMsg?: string) => {
      if (code === displayLang && code === language) return;
      // Paint the active pill immediately on the click frame (<16ms)
      setDisplayLang(code);
      if (langRafRef.current !== null) window.cancelAnimationFrame(langRafRef.current);
      if (langTimerRef.current !== null) window.clearTimeout(langTimerRef.current);
      langRafRef.current = window.requestAnimationFrame(() => {
        langRafRef.current = null;
        langTimerRef.current = window.setTimeout(() => {
          langTimerRef.current = null;
          React.startTransition(() => {
            setLanguage(code);
          });
          if (toastMsg) toast.success(toastMsg);
        }, 0);
      });
    },
    [displayLang, language, setLanguage]
  );
  const [scrolled, setScrolled] = React.useState(false);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = React.useState(false);
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = React.useState(false);
  const [isAddApiaryOpen, setIsAddApiaryOpen] = React.useState(false);
  const [isAddHiveOpen, setIsAddHiveOpen] = React.useState(false);
  const [isNewRecordModalOpen, setIsNewRecordModalOpen] = React.useState(false);
  const [newRecordInitialTab, setNewRecordInitialTab] = React.useState<"apiary" | "hive">("hive");
  const [commandPaletteOpen, setCommandPaletteOpen] = React.useState(false);
  const workspace = useBeeYieldWorkspace();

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
    let idleId: number | null = null;
    let initTimer: number | null = null;
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(() => {
        void fetchAlerts();
      }, { timeout: 2000 });
    } else {
      initTimer = window.setTimeout(() => {
        void fetchAlerts();
      }, 250);
    }
    const interval = setInterval(fetchAlerts, 300000);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (initTimer !== null) {
        window.clearTimeout(initTimer);
      }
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

    let idleId: number | null = null;
    let initTimer: number | null = null;
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(() => {
        void checkDailyBriefing();
      }, { timeout: 2000 });
    } else {
      initTimer = window.setTimeout(() => {
        void checkDailyBriefing();
      }, 250);
    }
    const timer = window.setInterval(() => {
      void checkDailyBriefing();
    }, 60000);

    window.addEventListener(CEBA_NOTIS_EVENT, syncLocal);
    return () => {
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (initTimer !== null) {
        window.clearTimeout(initTimer);
      }
      window.clearInterval(timer);
      window.removeEventListener(CEBA_NOTIS_EVENT, syncLocal);
    };
  }, [effectiveUserId, userName]);

  const handleRunBriefingNow = React.useCallback(async () => {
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
  }, [effectiveUserId, runningBriefing, userName]);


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
        title: t("cat_apiary_ops"),
        items: [
          { id: "home", label: t("tool_home"), icon: Home },
          { id: "beeyield", label: t("tool_beeyield"), icon: Hexagon },
          { id: "assistant", label: t("tool_assistant"), icon: Hexagon },
          { id: "apiaries-weather", label: t("tool_apiaries_weather"), icon: Compass },
          { id: "hive-health", label: t("tool_hive_health"), icon: HeartPulse },
          { id: "inspections", label: t("tool_inspections"), icon: ClipboardList },
          { id: "tasks", label: t("tool_tasks"), icon: CheckSquare },
          { id: "beevision-lab", label: t("tool_beevision_lab"), icon: ScanEye },
          { id: "sound-analysis", label: t("tool_sound_analysis"), icon: AudioLines },
          { id: "sensor-alerts", label: t("tool_sensor_alerts"), icon: Bug },
          { id: "site-map", label: t("tool_site_map"), icon: MapPin },
        ],
      },
      {
        title: t("cat_yield_pollination"),
        items: [
          { id: "harvests", label: t("tool_harvests"), icon: Package },
          { id: "yield-projection", label: t("tool_yield_projection"), icon: BarChart3 },
          { id: "precision-drilldown", label: t("tool_precision_drilldown"), icon: Target },
          { id: "pollination-planning-ai", label: t("tool_pollination_planning"), icon: Target },
          { id: "pollination-calcs", label: t("tool_pollination_calcs"), icon: Calculator },
          { id: "pollination-analytics", label: t("tool_pollination_analytics"), icon: BarChart3 },
        ],
      },
      {
        title: t("cat_bloom_flight"),
        items: [
          { id: "bloom-phenology", label: t("tool_bloom_phenology"), icon: Sprout },
          { id: "flight-map", label: t("tool_flight_map"), icon: Navigation },
          { id: "forage-zones", label: t("tool_forage_zones"), icon: Flower2 },
        ],
      },
      {
        title: t("cat_knowledge"),
        items: [
          { id: "reports-exports", label: t("tool_reports_exports"), icon: BarChart3 },
          { id: "varroa-simulator", label: t("tool_varroa_simulator"), icon: HeartPulse },
        ],
      },
      {
        title: t("cat_business_devices"),
        items: [
          { id: "label-generator", label: t("tool_label_generator"), icon: Tag },
          { id: "integrations", label: t("tool_integrations"), icon: Plug },
          { id: "support", label: t("tool_support"), icon: LifeBuoy },
          { id: "settings", label: t("tool_settings"), icon: Settings },
          ...(!activeUser ? [{ id: "auth", label: t("tool_auth"), icon: LogIn }] : []),
        ],
      },
    ],
    [t, activeUser],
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
            (i.id === "beeyield" || i.id === "hives")) ||
          ((activeTab === "places" || activeTab === "apiaries" || activeTab === "apiaries-weather") &&
            i.id === "apiaries-weather"),
      ) ||
    findNavItem(activeTab) ||
    navItems.find((i) => i.id === activeTab);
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

  const tabSelectRaf1Ref = React.useRef<number | null>(null);
  const tabSelectRaf2Ref = React.useRef<number | null>(null);
  const tabSelectTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => () => {
    if (tabSelectRaf1Ref.current !== null) {
      window.cancelAnimationFrame(tabSelectRaf1Ref.current);
      tabSelectRaf1Ref.current = null;
    }
    if (tabSelectRaf2Ref.current !== null) {
      window.cancelAnimationFrame(tabSelectRaf2Ref.current);
      tabSelectRaf2Ref.current = null;
    }
    if (tabSelectTimerRef.current !== null) {
      window.clearTimeout(tabSelectTimerRef.current);
      tabSelectTimerRef.current = null;
    }
  }, []);

  const handleTabSelect = React.useCallback(
    (tabId: string) => {
      if (tabSelectRaf1Ref.current !== null) {
        window.cancelAnimationFrame(tabSelectRaf1Ref.current);
        tabSelectRaf1Ref.current = null;
      }
      if (tabSelectRaf2Ref.current !== null) {
        window.cancelAnimationFrame(tabSelectRaf2Ref.current);
        tabSelectRaf2Ref.current = null;
      }
      if (tabSelectTimerRef.current !== null) {
        window.clearTimeout(tabSelectTimerRef.current);
        tabSelectTimerRef.current = null;
      }
      setDropdownOpen(false);
      const run = () => {
        tabSelectTimerRef.current = null;
        React.startTransition(() => {
          onTabChange(tabId);
        });
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        tabSelectRaf1Ref.current = window.requestAnimationFrame(() => {
          tabSelectRaf1Ref.current = null;
          tabSelectRaf2Ref.current = window.requestAnimationFrame(() => {
            tabSelectRaf2Ref.current = null;
            tabSelectTimerRef.current = window.setTimeout(run, 16);
          });
        });
      } else {
        tabSelectTimerRef.current = window.setTimeout(run, 16);
      }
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
        <DropdownMenu modal={false} open={dropdownOpen} onOpenChange={handleDropdownOpenChange}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1.5 sm:gap-2.5 h-9 sm:h-10 px-2 sm:px-3.5 min-w-0 max-w-full bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl transition-colors group outline-none shadow-xs text-stone-900 dark:text-white active:scale-95 touch-manipulation cursor-pointer"
              title="Ceba AI Tools & Views Directory"
              aria-label="Ceba AI Tools & Views Directory"
            >
              <div className="w-6 h-6 rounded-lg bg-amber-500/10 dark:bg-amber-500/20 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 pointer-events-none">
                <CurrentIcon className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold tracking-tight text-stone-900 dark:text-white flex items-center gap-1 sm:gap-1.5 leading-none min-w-0 pointer-events-none">
                <span className="truncate max-w-[90px] xs:max-w-[120px] sm:max-w-[180px] select-none">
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
            className="w-[min(calc(100vw-16px),340px)] sm:w-84 max-h-[75vh] overflow-y-auto rounded-2xl border border-stone-200/90 dark:border-stone-800 p-3 shadow-2xl bg-white dark:bg-[#181512] text-stone-900 dark:text-stone-100 z-[120] custom-scrollbar ring-1 ring-black/5 dark:ring-white/5 touch-pan-y"
          >
            {dropdownOpen && (
              <>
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
                      className="w-full bg-stone-100/80 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 dark:text-white placeholder:text-stone-400 outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/30 transition-colors"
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
                        <p className="px-2.5 mb-1 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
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
                                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs cursor-pointer transition-colors touch-manipulation",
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
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Right: Workspace Apiary/Hive Switcher, Command Palette, AI/Sync Status, Quick Action, Alerts, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Global Active Apiary & Hive Context Switcher */}
        {workspace && workspace.apiaries.length > 0 && (
          <div className="hidden md:flex items-center gap-1.5 h-9 sm:h-10 bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 rounded-xl px-2.5">
            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <select
              aria-label="Active workspace apiary"
              value={workspace.selectedApiaryId}
              onChange={(e) => workspace.setSelectedApiaryId(e.target.value)}
              className="bg-transparent text-xs font-semibold text-stone-800 dark:text-stone-100 outline-none max-w-[130px] truncate cursor-pointer"
            >
              {workspace.apiaries.map((ap) => (
                <option key={ap.id} value={ap.id} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                  {ap.name}
                </option>
              ))}
            </select>
            {workspace.apiaryHives.length > 0 && (
              <>
                <span className="text-stone-300 dark:text-stone-700 text-xs">/</span>
                <select
                  aria-label="Active workspace hive"
                  value={workspace.selectedHiveId}
                  onChange={(e) => workspace.setSelectedHiveId(e.target.value)}
                  className="bg-transparent text-xs font-medium text-stone-600 dark:text-stone-300 outline-none max-w-[100px] truncate cursor-pointer"
                >
                  <option value="" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                    All Hives ({workspace.apiaryHives.length})
                  </option>
                  {workspace.apiaryHives.map((h) => (
                    <option key={h.id} value={h.id} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                      {h.hive_code || (h as { name?: string }).name || h.id}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}

        {/* Live AI & Field Sync Health Pill */}
        {workspace && (
          <button
            type="button"
            onClick={() => handleTabSelect("hive-health")}
            className={cn(
              "hidden 2xl:inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
              !workspace.online
                ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
                : workspace.systemStatus?.vision.onnx_deployed || workspace.systemStatus?.acoustic.checkpoint_loaded
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15",
            )}
            title="Open Hive Health & AI Telemetry"
          >
            {workspace.online ? (
              <Wifi className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {!workspace.online
                ? "Offline"
                : workspace.systemStatus?.vision.onnx_deployed
                  ? "CEBA AI Live"
                  : "AI Ready"}
            </span>
          </button>
        )}

        {/* Command Palette Trigger (Desktop ⌘K) */}
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="hidden xl:flex items-center gap-2 h-10 px-3 bg-stone-100/80 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 rounded-xl w-44 transition-all text-left cursor-pointer"
          aria-label="Open Command Palette"
          title="Jump to any tool, apiary, or hive (Ctrl+K)"
        >
          <Search className="w-4 h-4 text-stone-400 shrink-0" />
          <span className="text-xs text-stone-400 flex-1 truncate">Quick jump...</span>
          <kbd className="text-xs font-mono text-stone-500 bg-stone-200/70 dark:bg-stone-800 px-1.5 py-0.5 rounded border border-stone-300/60 dark:border-stone-700">
            ⌘K
          </kbd>
        </button>

        {/* Field Orchard Solar Timezone */}
        <div className="hidden lg:block">
          <FieldTimezoneIndicator />
        </div>

        {/* Quick Language Switcher: English / Kiswahili / Suomi (Finnish) */}
        <DropdownMenu modal={false} open={langMenuOpen} onOpenChange={handleLangMenuOpenChange}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="hidden sm:inline-flex items-center gap-1 h-9 sm:h-10 px-2.5 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 hover:border-amber-400 dark:hover:border-amber-500/50 text-xs font-bold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer shrink-0"
              aria-label="Switch dashboard language"
              title="Switch language (English / Kiswahili / Suomi)"
            >
              <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{language}</span>
              <ChevronDown className="w-3 h-3 text-stone-400 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44 p-1.5 rounded-xl">
            {(
              [
                { code: "EN", label: "English", sub: "English", toastMsg: "Language switched to English (EN)" },
                { code: "SW", label: "Kiswahili", sub: "Swahili", toastMsg: "Lugha imebadilishwa: Kiswahili (SW)" },
                { code: "FI", label: "Suomi", sub: "Finnish", toastMsg: "Kieli vaihdettu: Suomi (FI)" },
              ] as const
            ).map((opt) => (
              <DropdownMenuItem
                key={opt.code}
                onClick={() => {
                  handleLanguageSwitch(opt.code, opt.toastMsg);
                }}
                className={cn(
                  "flex items-center justify-between px-2.5 py-2 rounded-lg text-xs cursor-pointer",
                  language === opt.code && "bg-amber-500/15 font-bold text-amber-800 dark:text-amber-300",
                )}
              >
                <span>
                  {opt.label}{" "}
                  <span className="text-[11px] text-muted-foreground font-normal">({opt.sub})</span>
                </span>
                {language === opt.code && <Check className="w-3.5 h-3.5 text-amber-600" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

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
          className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:h-10 sm:px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] active:bg-[#12663c] text-white text-xs sm:text-sm font-semibold shadow-xs hover:shadow-md transition-all duration-150 active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1B9157]/30 touch-manipulation shrink-0"
          aria-label="Create new record"
          title="Create new record (Add Hive Colony or Add Apiary Site)"
        >
          <Plus className="w-4 h-4 pointer-events-none stroke-[2.5]" />
          <span className="hidden sm:inline pointer-events-none select-none">{t("new_record")}</span>
        </button>

        {/* Notifications Center */}
        {/* 1-Click English / Kiswahili Switcher */}
        <div
          data-no-translate="true"
          className="inline-flex items-center h-9 sm:h-10 p-0.5 rounded-xl bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 shrink-0"
          role="group"
          aria-label="Switch language between English and Kiswahili"
        >
          <button
            type="button"
            onClick={() => handleLanguageSwitch("EN")}
            className={cn(
              "h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer touch-manipulation select-none",
              displayLang !== "SW"
                ? "bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-xs"
                : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
            )}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => handleLanguageSwitch("SW")}
            className={cn(
              "h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer touch-manipulation select-none",
              displayLang === "SW"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
            )}
          >
            SW
          </button>
        </div>

        <NotificationsPopover
          cebaNotis={cebaNotis}
          setCebaNotis={setCebaNotis}
          alerts={alerts}
          effectiveUserId={effectiveUserId}
          briefingPref={briefingPref}
          setBriefingPref={setBriefingPref}
          runningBriefing={runningBriefing}
          onRunBriefingNow={handleRunBriefingNow}
          onTabChange={onTabChange}
        />

        {/* Profile Avatar Dropdown (Ultra-Polished Premium UI/UX) */}
        <DropdownMenu modal={false} open={profileMenuOpen} onOpenChange={handleProfileMenuOpenChange}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1 sm:gap-2.5 h-9 sm:h-10 pl-1 pr-1.5 sm:pl-1.5 sm:pr-3 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-xl sm:rounded-2xl transition-colors group shadow-xs shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-500/30 touch-manipulation cursor-pointer"
              aria-label="User profile and account settings"
            >
              <div className="relative pointer-events-none select-none">
                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 p-[1.5px] flex items-center justify-center flex-shrink-0 overflow-hidden group-hover:scale-105 transition-transform shadow-xs">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={userName}
                      decoding="async"
                      className="w-full h-full object-cover rounded-[10px] pointer-events-none select-none"
                    />
                  ) : (
                    <div className="w-full h-full rounded-[10px] flex items-center justify-center bg-amber-500 text-white font-bold text-xs">
                      {userName.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1.5 ring-white dark:ring-stone-900" />
              </div>
              <span className="hidden md:block text-xs font-bold text-stone-800 dark:text-stone-200 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors truncate max-w-[100px] pointer-events-none select-none">
                {userName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0 pointer-events-none" />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="end"
            sideOffset={8}
            collisionPadding={8}
            className="w-[min(calc(100vw-16px),320px)] rounded-2xl border border-stone-200/90 dark:border-stone-800 p-2.5 shadow-2xl bg-white dark:bg-[#181512] text-stone-900 dark:text-stone-100 z-[120] ring-1 ring-black/5 dark:ring-white/5"
          >
            {/* User Identity Header Card */}
            <div className="p-3 mb-2 rounded-2xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 dark:border-amber-500/15">
              <div className="flex items-center gap-3">
                <div
                  onClick={() => {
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
                        decoding="async"
                        className="w-full h-full rounded-[14px] object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-[14px] bg-amber-500 flex items-center justify-center text-white font-bold text-sm">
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
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold uppercase tracking-wider">
                      Owner
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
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
                  <p className="text-xs text-amber-700 dark:text-amber-300 truncate">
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
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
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
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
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
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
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
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    Documentation & help desk
                  </p>
                </div>
              </DropdownMenuItem>

              {/* Quick Appearance / Theme Toggle item */}
              <div className="px-3 py-2 text-xs flex items-center justify-between rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800/80 my-1">
                <span className="text-xs font-medium text-stone-600 dark:text-stone-400 flex items-center gap-2">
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
                  className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 shadow-xs hover:border-amber-400 transition-all flex items-center gap-1 cursor-pointer"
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
                <p className="text-xs text-rose-500/80 dark:text-rose-400/70 truncate">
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

      {/* Global Ctrl+K / Cmd+K Command Palette */}
      <DashboardCommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        activeTab={activeTab}
        onTabChange={onTabChange}
      />
    </header>
  );
};

const MemoDashboardHeader = React.memo(DashboardHeader);
MemoDashboardHeader.displayName = 'DashboardHeader';

export default MemoDashboardHeader;
