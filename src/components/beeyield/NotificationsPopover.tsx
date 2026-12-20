import React, { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Clock,
  CloudSun,
  Flower2,
  MapPin,
  MessageCircle,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { SensorAlert } from "@/services/beeyieldService";
import {
  type CebaBriefingPreference,
  type CebaNotification,
  dismissCebaNotification,
  markAllCebaNotificationsRead,
  markCebaNotificationRead,
  setCebaBriefingPreference,
} from "@/services/cebaDailyBriefingService";
import {
  buildNotificationCebaPrompt,
  extractNotificationDirectives,
  resolveNotificationAction,
} from "@/lib/cebaNotificationPrompt";
import { TOOL_CATALOG, type CebaToolId } from "@/lib/cebaToolLinks";
import { useViewMode } from "@/contexts/ViewModeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { sanitizeFarmerText } from "@/lib/plainEnglish";
import { humanizeAlertMetric } from "@/lib/beekeeper-playbook";

interface NotificationsPopoverProps {
  cebaNotis: CebaNotification[];
  setCebaNotis: React.Dispatch<React.SetStateAction<CebaNotification[]>>;
  alerts: SensorAlert[];
  effectiveUserId: string;
  briefingPref: CebaBriefingPreference;
  setBriefingPref: React.Dispatch<React.SetStateAction<CebaBriefingPreference>>;
  runningBriefing: boolean;
  onRunBriefingNow: () => Promise<void>;
  onTabChange: (tab: string, message?: string, action?: string) => void;
}

type FilterTab = "all" | "unread" | "sensors";

interface UnifiedItem {
  id: string;
  source: "ceba" | "sensor";
  title: string;
  summary: string;
  severity: "critical" | "warning" | "info";
  categoryLabel: string;
  categoryKey: string;
  createdAt: string;
  read: boolean;
  hiveLabel?: string;
  metric?: string;
  apiaryName?: string;
  apiaryCount?: number;
  hiveCount?: number;
  weather?: CebaNotification["weather"];
  directives: string[];
  relatedTools?: Array<{ tab: string; label: string }>;
  rawDetails?: string;
}

const CANONICAL_DASHBOARD_TABS = new Set<string>([
  ...Object.values(TOOL_CATALOG).map((t) => t.dashboardTab),
  "alerts",
  "whatsapp",
  "assistant",
]);

function normalizeRelatedTools(
  tools?: Array<{ tab: string; label: string }>
): Array<{ tab: string; label: string }> {
  if (!Array.isArray(tools) || tools.length === 0) return [];
  const seen = new Set<string>();
  const normalized: Array<{ tab: string; label: string }> = [];
  for (const entry of tools) {
    const rawTab = typeof entry?.tab === "string" ? entry.tab.trim() : "";
    if (!rawTab) continue;
    const catalogTool = Object.prototype.hasOwnProperty.call(TOOL_CATALOG, rawTab)
      ? TOOL_CATALOG[rawTab as CebaToolId]
      : undefined;
    const resolvedTab = catalogTool ? catalogTool.dashboardTab : rawTab;
    if (!CANONICAL_DASHBOARD_TABS.has(resolvedTab) || seen.has(resolvedTab)) {
      continue;
    }
    const label =
      (typeof entry?.label === "string" && entry.label.trim()) ||
      catalogTool?.label ||
      resolvedTab;
    seen.add(resolvedTab);
    normalized.push({ tab: resolvedTab, label });
  }
  return normalized;
}

function normalizeLabel(text: string): string {
  return text
    .replace(/\b1\s+Apiaries\b/g, "1 Apiary")
    .replace(/\b1\s+apiaries\b/g, "1 apiary")
    .replace(/\b1\s+Hives\b/g, "1 Hive")
    .replace(/\b1\s+hives\b/g, "1 hive");
}

function formatCategoryLabel(category?: string): string {
  switch (category) {
    case "daily-briefing":
      return "Daily Brief";
    case "weather-wind":
      return "Weather & Flight";
    case "bloom-spray":
      return "Bloom & Spray";
    case "hive-alert":
      return "Colony Signal";
    case "sensor-alert":
      return "Sensor Alert";
    default:
      return "Update";
  }
}

function getSeverityStyles(severity: "critical" | "warning" | "info") {
  if (severity === "critical") {
    return {
      iconBg: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-800/60",
      pill: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300",
      dot: "bg-rose-500",
      label: "Critical",
    };
  }
  if (severity === "warning") {
    return {
      iconBg: "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:ring-amber-800/60",
      pill: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300",
      dot: "bg-amber-500",
      label: "Attention",
    };
  }
  return {
    iconBg: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-800/60",
    pill: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300",
    dot: "bg-emerald-500",
    label: "Update",
  };
}

function ItemIcon({ item }: { item: UnifiedItem }) {
  if (item.severity === "critical") return <ShieldAlert className="w-4 h-4" />;
  if (item.categoryKey === "weather-wind") return <CloudSun className="w-4 h-4" />;
  if (item.categoryKey === "bloom-spray") return <Flower2 className="w-4 h-4" />;
  if (item.source === "sensor") return <Radio className="w-4 h-4" />;
  if (item.summary.toLowerCase().includes("coordinate")) return <MapPin className="w-4 h-4" />;
  if (item.severity === "warning") return <AlertTriangle className="w-4 h-4" />;
  return <Bell className="w-4 h-4" />;
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = memo(({
  cebaNotis,
  setCebaNotis,
  alerts,
  effectiveUserId,
  briefingPref,
  setBriefingPref,
  runningBriefing,
  onRunBriefingNow,
  onTabChange,
}) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const { isFieldView, isProView } = useViewMode();
  const { language } = useLanguage();
  const isSw = (language || "").toLowerCase().startsWith("sw");
  const locale: "en" | "sw" = isSw ? "sw" : "en";
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const cancelScheduled = useCallback(() => {
    if (raf1Ref.current !== null) {
      window.cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancelScheduled, [cancelScheduled]);

  const scheduleAfterPaint = useCallback(
    (action: () => void) => {
      cancelScheduled();
      const run = () => {
        timerRef.current = null;
        startTransition(action);
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        raf1Ref.current = window.requestAnimationFrame(() => {
          raf1Ref.current = null;
          raf2Ref.current = window.requestAnimationFrame(() => {
            raf2Ref.current = null;
            timerRef.current = window.setTimeout(run, 0);
          });
        });
      } else {
        timerRef.current = window.setTimeout(run, 0);
      }
    },
    [cancelScheduled],
  );

  const handleOpenChange = useCallback(
    (next: boolean) => {
      scheduleAfterPaint(() => {
        setOpen(next);
        if (!next) setSelectedId(null);
      });
    },
    [scheduleAfterPaint],
  );

  const unreadCount = useMemo(
    () => cebaNotis.reduce((count, n) => count + (n.read ? 0 : 1), 0) + alerts.length,
    [cebaNotis, alerts.length]
  );

  const items: UnifiedItem[] = useMemo(() => {
    if (!open) return [];
    const cleanText = (text: string) =>
      isFieldView ? sanitizeFarmerText(normalizeLabel(text)) : normalizeLabel(text);

    const cebaMapped: UnifiedItem[] = cebaNotis.map((n) => ({
      id: n.id,
      source: "ceba",
      title: cleanText(n.title),
      summary: cleanText(n.summary),
      severity: n.severity === "critical" ? "critical" : n.severity === "warning" ? "warning" : "info",
      categoryLabel: formatCategoryLabel(n.category),
      categoryKey: n.category,
      createdAt: n.created_at,
      read: n.read,
      apiaryName: n.apiaryName,
      apiaryCount: n.apiaryCount,
      hiveCount: n.hiveCount,
      weather: n.weather,
      directives: extractNotificationDirectives(n.directives, n.markdownReport).map((d) =>
        isFieldView ? sanitizeFarmerText(d) : d
      ),
      relatedTools: normalizeRelatedTools(n.relatedTools),
      rawDetails: n.markdownReport,
    }));

    const sensorMapped: UnifiedItem[] = alerts.map((a) => {
      const hiveLabel = (a as any).hive_label || (a as any).hive_id;
      const metric = (a as any).alert_type || (a as any).metric;
      const metricPlain = metric ? humanizeAlertMetric(String(metric), locale) : "";
      const fieldTitle =
        a.severity === "critical"
          ? metricPlain
            ? `${metricPlain} — ${isSw ? "Hatua ya Haraka" : "Action Needed"}`
            : isSw
              ? "Tahadhari Muhimu ya Mzinga"
              : "Urgent Hive Alert"
          : metricPlain
            ? metricPlain
            : isSw
              ? "Tahadhari ya Mzinga"
              : "Hive Sensor Alert";

      return {
        id: `sensor-${a.id}`,
        source: "sensor",
        title: isFieldView
          ? fieldTitle
          : a.severity === "critical"
            ? "Critical Sensor Alert"
            : "Hive Sensor Alert",
        summary: cleanText(a.message),
        severity: a.severity === "critical" ? "critical" : "warning",
        categoryLabel: isFieldView && metricPlain ? metricPlain : "Sensor Alert",
        categoryKey: "sensor-alert",
        createdAt: a.created_at,
        read: false,
        hiveLabel,
        metric,
        directives: [
          hiveLabel
            ? isSw
              ? `Kagua hali ya ${hiveLabel} na vipimo vya karibuni kwenye Afya ya Mzinga.`
              : `Inspect ${hiveLabel} vitals and recent readings in Hive Health.`
            : isSw
              ? "Fungua Afya ya Mzinga kuthibitisha vipimo vya kundi hili."
              : "Open Hive Health to verify the affected colony's sensor readings.",
          isSw
            ? "Angalia joto la mabuu, unyevu na uzito kabla ya kufungua mzinga."
            : "Check brood temperature, humidity, and weight trend before opening the hive.",
        ],
      };
    });

    return [...cebaMapped, ...sensorMapped].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [open, cebaNotis, alerts, isFieldView, isSw, locale]);

  const sensorCount = alerts.length;

  const filteredItems = useMemo(() => {
    if (!open) return [];
    if (filter === "unread") return items.filter((i) => !i.read);
    if (filter === "sensors") return items.filter((i) => i.source === "sensor");
    return items;
  }, [open, items, filter]);

  const selectedItem = useMemo(
    () => (open && selectedId ? items.find((i) => i.id === selectedId) || null : null),
    [open, items, selectedId]
  );

  const handleOpenItem = (item: UnifiedItem) => {
    startTransition(() => {
      setSelectedId(item.id);
    });
    if (item.source === "ceba" && !item.read && effectiveUserId) {
      window.setTimeout(() => {
        startTransition(() => {
          setCebaNotis(markCebaNotificationRead(effectiveUserId, item.id));
        });
      }, 0);
    }
  };

  const handleDismiss = (e: React.MouseEvent, item: UnifiedItem) => {
    e.stopPropagation();
    if (item.source === "ceba" && effectiveUserId) {
      window.setTimeout(() => {
        startTransition(() => {
          setCebaNotis(dismissCebaNotification(effectiveUserId, item.id));
          if (selectedId === item.id) setSelectedId(null);
        });
      }, 0);
    }
  };

  const resolvePrimaryAction = (item: UnifiedItem): { tab: string; label: string } => {
    if (item.relatedTools && item.relatedTools.length > 0) {
      return item.relatedTools[0];
    }
    return resolveNotificationAction({
      title: item.title,
      message: item.summary,
      category: item.categoryKey,
      hiveLabel: item.hiveLabel,
      metric: item.metric,
    });
  };

  const handleNavigateToTab = (tab: string) => {
    startTransition(() => {
      setOpen(false);
      setSelectedId(null);
      onTabChange(tab);
    });
  };

  const handleDirectAction = (item: UnifiedItem) => {
    const action = resolvePrimaryAction(item);
    handleNavigateToTab(action.tab);
  };

  const handleAskCeba = (item: UnifiedItem) => {
    const concisePrompt = buildNotificationCebaPrompt({
      title: item.title,
      message: item.summary,
      severity: item.severity,
      category: item.categoryKey,
      hiveLabel: item.hiveLabel,
      metric: item.metric,
    });
    startTransition(() => {
      setOpen(false);
      setSelectedId(null);
      onTabChange("assistant", concisePrompt, "notification-assist");
    });
  };

  return (
    <Popover
      open={open}
      onOpenChange={handleOpenChange}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "relative h-9 w-9 sm:h-10 sm:w-10 rounded-xl sm:rounded-2xl flex items-center justify-center transition-colors duration-150 shrink-0 touch-manipulation cursor-pointer border",
            open
              ? "bg-stone-900 text-white border-stone-900 dark:bg-white dark:text-stone-900 dark:border-white shadow-sm"
              : "bg-white/90 dark:bg-stone-900/90 border-stone-200/90 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:border-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/80 shadow-xs"
          )}
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell className="w-4 h-4 pointer-events-none" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-noti text-xs font-bold tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-stone-950 shadow-xs pointer-events-none">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={10}
        collisionPadding={10}
        className="font-noti w-[min(calc(100vw-20px),420px)] p-0 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#161513] text-stone-900 dark:text-stone-100 shadow-[0_24px_60px_-16px_rgba(20,30,22,0.18)] overflow-hidden z-[120]"
      >
        {!open ? null : selectedItem ? (
          /* ── DETAIL VIEW (In-Place, No Ceba Chat Hijack) ── */
          <div className="flex flex-col max-h-[520px]">
            <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2 bg-[#FAF9F6] dark:bg-stone-900/40">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All notifications
              </button>
              <span className="text-xs font-mono tabular-nums text-stone-400">
                {formatDistanceToNow(new Date(selectedItem.createdAt), { addSuffix: true })}
              </span>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar">
              {/* Badges + Title */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold",
                      getSeverityStyles(selectedItem.severity).pill
                    )}
                  >
                    <span className={cn("w-1.5 h-1.5 rounded-full", getSeverityStyles(selectedItem.severity).dot)} />
                    {getSeverityStyles(selectedItem.severity).label}
                  </span>
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    {selectedItem.categoryLabel}
                  </span>
                  {selectedItem.metric && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-medium">
                      {humanizeAlertMetric(selectedItem.metric, locale)}
                      {isProView && (
                        <span className="ml-1 font-mono text-[10px] text-stone-400">
                          ({selectedItem.metric})
                        </span>
                      )}
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold tracking-[-0.015em] text-stone-900 dark:text-white leading-snug">
                  {selectedItem.title}
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {selectedItem.summary}
                </p>
              </div>

              {/* Lead with plain-language What to do today in Field View */}
              {isFieldView && selectedItem.directives.length > 0 && (
                <div className="space-y-2 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    {isSw ? "Hatua za kufanya leo" : "What to do today"}
                  </p>
                  <ul className="space-y-1.5">
                    {selectedItem.directives.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-[12.5px] text-stone-800 dark:text-stone-200 leading-relaxed"
                      >
                        <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Structured Metrics Strip */}
              {(selectedItem.apiaryCount !== undefined || selectedItem.weather) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {selectedItem.apiaryCount !== undefined && (
                    <div className="rounded-xl bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
                      <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Apiaries</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5">
                        {selectedItem.apiaryCount}
                      </p>
                    </div>
                  )}
                  {selectedItem.hiveCount !== undefined && (
                    <div className="rounded-xl bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
                      <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Hives</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5">
                        {selectedItem.hiveCount}
                      </p>
                    </div>
                  )}
                  {selectedItem.weather ? (
                    <div className="rounded-xl bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
                      <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Flight</p>
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                        {selectedItem.weather.flightStatus}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 px-3 py-2">
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400 uppercase tracking-wider">Weather</p>
                      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 mt-1">
                        Needs GPS
                      </p>
                    </div>
                  )}
                </div>
              )}

              {selectedItem.weather && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800 px-3 py-2">
                    <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Temp</p>
                    <p className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5">
                      {selectedItem.weather.tempC ?? "—"}°C
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800 px-3 py-2">
                    <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Wind</p>
                    <p className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5">
                      {selectedItem.weather.windKmh ?? "—"} km/h
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800 px-3 py-2">
                    <p className="text-xs font-medium text-stone-400 uppercase tracking-wider">Humidity</p>
                    <p className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5">
                      {selectedItem.weather.humidityPct ?? "—"}%
                    </p>
                  </div>
                </div>
              )}

              {/* Recommended Actions List (Pro View placement below metrics) */}
              {!isFieldView && selectedItem.directives.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                    Recommended today
                  </p>
                  <ul className="space-y-1.5">
                    {selectedItem.directives.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-[12.5px] text-stone-700 dark:text-stone-300 leading-relaxed rounded-xl bg-stone-50/80 dark:bg-stone-900/50 px-3 py-2 border border-stone-100 dark:border-stone-800/80"
                      >
                        <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 text-xs font-bold font-mono flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Related Tool Action Chips */}
              {selectedItem.relatedTools && selectedItem.relatedTools.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                    Related tools
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedItem.relatedTools.map((tool) => (
                      <button
                        key={tool.tab}
                        type="button"
                        onClick={() => handleNavigateToTab(tool.tab)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <span>{tool.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Direct Action Footer */}
            <div className="p-3.5 border-t border-stone-100 dark:border-stone-800 bg-[#FAF9F6] dark:bg-stone-900/40 flex items-center gap-2">
              {(() => {
                const directAction = resolvePrimaryAction(selectedItem);
                return (
                  <button
                    type="button"
                    onClick={() => handleDirectAction(selectedItem)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                  >
                    <span>{directAction.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => handleAskCeba(selectedItem)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                title="Open a short question in Ceba AI"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Ask Ceba</span>
              </button>
            </div>
          </div>
        ) : (
          /* ── LIST VIEW ── */
          <div className="flex flex-col">
            {/* Minimal Editorial Header */}
            <div className="px-4 pt-4 pb-3 border-b border-stone-100 dark:border-stone-800/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold tracking-[-0.02em] text-stone-900 dark:text-white">
                    Notifications
                  </h3>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 text-xs font-semibold tabular-nums">
                      {unreadCount} new
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {unreadCount > 0 && effectiveUserId && (
                    <button
                      type="button"
                      onClick={() => {
                        window.setTimeout(() => {
                          startTransition(() => {
                            setCebaNotis(markAllCebaNotificationsRead(effectiveUserId));
                          });
                        }, 0);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-stone-500 hover:text-stone-900 hover:bg-stone-100 dark:text-stone-400 dark:hover:text-white dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      title="Mark all as read"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Read all</span>
                    </button>
                  )}
                  {effectiveUserId && (
                    <button
                      type="button"
                      onClick={() => startTransition(() => setShowSchedule((s) => !s))}
                      className={cn(
                        "p-1.5 rounded-lg transition-colors cursor-pointer",
                        showSchedule
                          ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900"
                          : "text-stone-500 hover:text-stone-900 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
                      )}
                      title={`Daily brief schedule (${briefingPref.time})`}
                      aria-label="Configure daily brief schedule"
                    >
                      <Clock className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 bg-stone-100/80 dark:bg-stone-900 p-1 rounded-xl">
                {(
                  [
                    { key: "all", label: "All", count: items.length },
                    { key: "unread", label: "Unread", count: unreadCount },
                    { key: "sensors", label: "Sensors", count: sensorCount },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => startTransition(() => setFilter(tab.key))}
                    className={cn(
                      "flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer",
                      filter === tab.key
                        ? "bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-xs"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span className="text-xs font-mono tabular-nums opacity-70">
                        {tab.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Collapsible Daily Brief Schedule Strip */}
              {effectiveUserId && showSchedule && (
                <div className="px-3 py-2 rounded-xl bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11.5px] font-medium text-stone-600 dark:text-stone-300">
                    <span>Daily brief</span>
                    <input
                      type="time"
                      value={briefingPref.time}
                      onChange={(e) => {
                        const next = setCebaBriefingPreference(effectiveUserId, {
                          time: e.target.value,
                          enabled: true,
                        });
                        setBriefingPref(next);
                        toast.success(`Daily brief scheduled for ${next.time}`);
                      }}
                      className="bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg px-2 py-0.5 text-[11.5px] font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void onRunBriefingNow()}
                    disabled={runningBriefing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw className={cn("w-3 h-3", runningBriefing && "animate-spin")} />
                    <span>{runningBriefing ? "Updating" : "Refresh"}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Notification Feed */}
            <div className="max-h-[340px] overflow-y-auto custom-scrollbar divide-y divide-stone-100 dark:divide-stone-800/70 [contain:layout_style]">
              {filteredItems.map((item) => {
                const sev = getSeverityStyles(item.severity);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleOpenItem(item)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        handleOpenItem(item);
                      }
                    }}
                    className={cn(
                      "group relative px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer text-left outline-none focus-visible:bg-stone-50 dark:focus-visible:bg-stone-900/60",
                      item.read
                        ? "bg-white dark:bg-transparent hover:bg-[#FAF9F6] dark:hover:bg-stone-900/50"
                        : "bg-emerald-50/25 dark:bg-emerald-950/10 hover:bg-emerald-50/50 dark:hover:bg-stone-900/60"
                    )}
                  >
                    {/* Tinted Icon Chip */}
                    <div className={cn("w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5", sev.iconBg)}>
                      <ItemIcon item={item} />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={cn(
                            "text-sm tracking-[-0.01em] leading-snug line-clamp-1",
                            item.read
                              ? "font-semibold text-stone-700 dark:text-stone-200"
                              : "font-bold text-stone-900 dark:text-white"
                          )}
                        >
                          {item.title}
                        </p>
                        {!item.read && (
                          <span className={cn("w-2 h-2 rounded-full shrink-0 mt-1.5", sev.dot)} />
                        )}
                      </div>

                      <p className="text-[12px] text-stone-600 dark:text-stone-400 leading-[1.45] line-clamp-2">
                        {item.summary}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-stone-400">
                          <span className="font-medium text-stone-500 dark:text-stone-400">
                            {item.categoryLabel}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5">
                          Details <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>

                    {/* Subtle Dismiss on Hover */}
                    {item.source === "ceba" && effectiveUserId && (
                      <button
                        type="button"
                        onClick={(ev) => handleDismiss(ev, item)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:text-stone-200 dark:hover:bg-stone-800 transition-opacity cursor-pointer shrink-0"
                        aria-label="Dismiss notification"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {filteredItems.length === 0 && (
                <div className="py-10 px-6 text-center space-y-2">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <Check className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                    {filter === "unread" ? "You're all caught up" : "All systems optimal"}
                  </p>
                  <p className="text-[12px] text-stone-500 dark:text-stone-400 max-w-[240px] mx-auto leading-relaxed">
                    {filter === "unread"
                      ? "No unread colony alerts or daily briefings right now."
                      : "Refresh your daily brief anytime for live weather and colony checks."}
                  </p>
                  {effectiveUserId && filter === "all" && (
                    <button
                      type="button"
                      onClick={() => void onRunBriefingNow()}
                      disabled={runningBriefing}
                      className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <RefreshCw className={cn("w-3 h-3", runningBriefing && "animate-spin")} />
                      <span>{runningBriefing ? "Refreshing..." : "Refresh daily brief"}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Clean Footer */}
            <div className="px-4 py-2.5 border-t border-stone-100 dark:border-stone-800/80 bg-[#FAF9F6] dark:bg-stone-900/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onTabChange("alerts");
                  }}
                  className="text-[11.5px] font-semibold text-stone-600 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-emerald-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Alert rules &amp; history</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onTabChange("whatsapp");
                  }}
                  className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>WhatsApp</span>
                </button>
              </div>
              {effectiveUserId && !showSchedule && (
                <button
                  type="button"
                  onClick={() => void onRunBriefingNow()}
                  disabled={runningBriefing}
                  className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn("w-3 h-3", runningBriefing && "animate-spin")} />
                  <span>{runningBriefing ? "Refreshing..." : "Refresh brief"}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
});

NotificationsPopover.displayName = "NotificationsPopover";

export default NotificationsPopover;
