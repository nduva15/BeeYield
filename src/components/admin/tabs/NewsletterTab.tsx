import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Loader2,
  Mail,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  ADMIN_CARD_CLASS,
  ADMIN_DANGER_BTN_CLASS,
  ADMIN_SECONDARY_BTN_CLASS,
  AdminEmptyState,
  AdminKpiCard,
  AdminSearchToolbar,
  AdminSectionHeader,
  downloadCsvFile,
  getAdminStatusBadgeClass,
} from "@/components/admin/AdminUiPrimitives";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface NewsletterTabProps {
  subscribers: any[];
  loading?: boolean;
  onRefresh: () => void;
  onDeleteSubscriber: (id: string, email?: string) => Promise<void> | void;
}

const PRIORITY_SOURCES = ["footer", "impact_report", "esg_report"];

function normalizeSource(raw: unknown): string {
  const cleaned = String(raw || "footer")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  return cleaned || "footer";
}

function formatSourceLabel(source: string): string {
  switch (source) {
    case "footer":
      return "Footer";
    case "impact_report":
      return "Impact Report";
    case "esg_report":
      return "ESG Report";
    case "popup":
      return "Popup";
    case "checkout":
      return "Checkout";
    case "blog":
      return "Blog";
    default:
      return source
        .split(/[_-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
  }
}

function getSourceBadgeClass(source: string): string {
  if (source === "footer") {
    return "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200/80 dark:border-stone-700";
  }
  if (source.includes("impact") || source.includes("esg") || source.includes("report")) {
    return "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30";
  }
  return "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30";
}

function getSubscriberName(sub: any): string {
  const full = [sub?.first_name, sub?.last_name].filter(Boolean).join(" ").trim();
  return full || String(sub?.full_name || sub?.name || "").trim();
}

function getSubscriberStatus(sub: any): string {
  if (sub?.status) return String(sub.status).trim().toLowerCase();
  if (sub?.is_active === false || sub?.unsubscribed_at) return "unsubscribed";
  return "active";
}

function getSubscribedTimestamp(sub: any): string | null {
  return sub?.subscribed_at || sub?.created_at || null;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitials(email: string, name: string): string {
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }
  return (email || "S").slice(0, 2).toUpperCase();
}

export const NewsletterTab: React.FC<NewsletterTabProps> = ({
  subscribers = [],
  loading = false,
  onRefresh,
  onDeleteSubscriber,
}) => {
  const [query, setQuery] = useState("");
  const [activeSource, setActiveSource] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const safeSubscribers = useMemo(
    () => (Array.isArray(subscribers) ? subscribers : []),
    [subscribers]
  );

  const metrics = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let joinedLast7d = 0;
    let footerCount = 0;
    let reportCampaignCount = 0;
    const sourceCounts = new Map<string, number>();

    for (const sub of safeSubscribers) {
      const src = normalizeSource(sub?.source);
      sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);

      if (src === "footer") {
        footerCount += 1;
      } else {
        reportCampaignCount += 1;
      }

      const ts = getSubscribedTimestamp(sub);
      if (ts) {
        const ms = new Date(ts).getTime();
        if (!Number.isNaN(ms) && ms >= sevenDaysAgo) {
          joinedLast7d += 1;
        }
      }
    }

    return {
      total: safeSubscribers.length,
      joinedLast7d,
      footerCount,
      reportCampaignCount,
      sourceCounts,
    };
  }, [safeSubscribers]);

  const sourceFilters = useMemo(() => {
    const keys = Array.from(metrics.sourceCounts.keys());
    keys.sort((a, b) => {
      const ia = PRIORITY_SOURCES.indexOf(a);
      const ib = PRIORITY_SOURCES.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (metrics.sourceCounts.get(b) || 0) - (metrics.sourceCounts.get(a) || 0);
    });

    const filters: Array<{ id: string; label: string; count: number }> = [
      { id: "all", label: "All", count: metrics.total },
    ];

    for (const key of keys) {
      filters.push({
        id: key,
        label: formatSourceLabel(key),
        count: metrics.sourceCounts.get(key) || 0,
      });
    }

    return filters;
  }, [metrics]);

  const filteredSubscribers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeSubscribers.filter((sub) => {
      const src = normalizeSource(sub?.source);
      if (activeSource === "__reports__") {
        if (src === "footer") return false;
      } else if (activeSource !== "all" && src !== activeSource) {
        return false;
      }

      if (!q) return true;
      const email = String(sub?.email || "").toLowerCase();
      const name = getSubscriberName(sub).toLowerCase();
      const sourceLabel = formatSourceLabel(src).toLowerCase();
      return email.includes(q) || name.includes(q) || src.includes(q) || sourceLabel.includes(q);
    });
  }, [safeSubscribers, query, activeSource]);

  const handleCopyEmail = async (sub: any) => {
    const email = String(sub?.email || "").trim();
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      const key = String(sub?.id || email);
      setCopiedId(key);
      toast.success(`Copied ${email}`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      toast.error("Could not copy email to clipboard");
    }
  };

  const handleExportCsv = () => {
    if (filteredSubscribers.length === 0) {
      toast.info("No subscribers to export");
      return;
    }
    const headers = ["Email", "Name", "Source", "Status", "Subscribed At"];
    const rows = filteredSubscribers.map((sub) => [
      sub?.email || "",
      getSubscriberName(sub) || "Anonymous",
      formatSourceLabel(normalizeSource(sub?.source)),
      getSubscriberStatus(sub),
      getSubscribedTimestamp(sub) || "",
    ]);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`beeyield-newsletter-subscribers-${dateStamp}.csv`, headers, rows);
    toast.success(`Exported ${filteredSubscribers.length} subscriber${filteredSubscribers.length === 1 ? "" : "s"}`);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteSubscriber(String(pendingDelete.id), pendingDelete.email);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilter = query.trim().length > 0 || activeSource !== "all";

  return (
    <div className="space-y-6">
      <AdminSectionHeader
        title="Newsletter Subscribers"
        subtitle="Manage live email subscribers, track acquisition channels, and export audience segments."
        badge={`${metrics.total} live`}
        icon={Mail}
        onRefresh={onRefresh}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredSubscribers.length === 0}
            className={ADMIN_SECONDARY_BTN_CLASS}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpiCard
          label="Total Subscribers"
          value={metrics.total.toLocaleString()}
          hint="Verified active audience"
          icon={Users}
          tone="emerald"
          onClick={() => setActiveSource("all")}
        />
        <AdminKpiCard
          label="Joined Last 7 Days"
          value={metrics.joinedLast7d.toLocaleString()}
          hint={
            metrics.total > 0
              ? `${Math.round((metrics.joinedLast7d / metrics.total) * 100)}% of total list`
              : "Recent weekly growth"
          }
          icon={UserPlus}
          tone="sky"
        />
        <AdminKpiCard
          label="Footer Signups"
          value={metrics.footerCount.toLocaleString()}
          hint="Site-wide footer captures"
          icon={Globe}
          tone="neutral"
          onClick={() =>
            setActiveSource(metrics.sourceCounts.has("footer") ? "footer" : "all")
          }
        />
        <AdminKpiCard
          label="Report & Campaign Signups"
          value={metrics.reportCampaignCount.toLocaleString()}
          hint="Impact, ESG & campaign leads"
          icon={FileText}
          tone="amber"
          onClick={() =>
            setActiveSource(activeSource === "__reports__" ? "all" : "__reports__")
          }
        />
      </div>

      {/* Search & Source Filter Toolbar */}
      <AdminSearchToolbar
        query={query}
        onQueryChange={setQuery}
        placeholder="Search subscribers by email, name, or source..."
        filters={sourceFilters}
        activeFilter={activeSource === "__reports__" ? "" : activeSource}
        onFilterChange={(id) => setActiveSource(id)}
        rightSlot={
          hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveSource("all");
              }}
              className="h-9 px-3 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Reset ({filteredSubscribers.length}/{metrics.total})
            </button>
          ) : null
        }
      />

      {/* Main List Card */}
      <div className={cn(ADMIN_CARD_CLASS, "overflow-hidden")}>
        {loading && safeSubscribers.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3 border-b border-stone-100 dark:border-stone-800/80 last:border-0 animate-pulse"
              >
                <div className="flex items-center gap-3 flex-1">
                  <div className="w-9 h-9 rounded-full bg-stone-200 dark:bg-stone-800" />
                  <div className="space-y-2 flex-1 max-w-xs">
                    <div className="h-3.5 w-48 rounded-md bg-stone-200 dark:bg-stone-800" />
                    <div className="h-3 w-28 rounded-md bg-stone-100 dark:bg-stone-800/70" />
                  </div>
                </div>
                <div className="h-6 w-20 rounded-full bg-stone-100 dark:bg-stone-800" />
                <div className="h-6 w-16 rounded-full bg-stone-100 dark:bg-stone-800" />
              </div>
            ))}
          </div>
        ) : filteredSubscribers.length === 0 ? (
          <AdminEmptyState
            icon={Mail}
            title={
              safeSubscribers.length === 0
                ? "No newsletter subscribers yet"
                : "No subscribers match your filter"
            }
            description={
              safeSubscribers.length === 0
                ? "New email signups from the site footer, Impact Report, and ESG campaigns will appear here automatically."
                : "Try adjusting your search query or switching back to all acquisition sources."
            }
            action={
              safeSubscribers.length === 0 ? (
                <button
                  type="button"
                  onClick={onRefresh}
                  className={ADMIN_SECONDARY_BTN_CLASS}
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
                  <span>Sync live data</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveSource("all");
                  }}
                  className={ADMIN_SECONDARY_BTN_CLASS}
                >
                  Clear filters
                </button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
                    <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Subscriber
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Source
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Status
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Subscribed
                    </th>
                    <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {filteredSubscribers.map((sub, idx) => {
                    const rowKey = String(sub?.id || sub?.email || idx);
                    const email = String(sub?.email || "—");
                    const name = getSubscriberName(sub);
                    const src = normalizeSource(sub?.source);
                    const status = getSubscriberStatus(sub);
                    const ts = getSubscribedTimestamp(sub);
                    const isCopied = copiedId === rowKey;

                    return (
                      <tr
                        key={rowKey}
                        className="hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center shrink-0">
                              {getInitials(email, name)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {email}
                              </p>
                              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                                {name || "Anonymous subscriber"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={cn(
                              "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border",
                              getSourceBadgeClass(src)
                            )}
                          >
                            {formatSourceLabel(src)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize",
                              getAdminStatusBadgeClass(status)
                            )}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            {status === "active" ? "Active" : status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p className="text-xs font-medium text-stone-800 dark:text-stone-200 tabular-nums">
                            {formatDate(ts)}
                          </p>
                          {formatTime(ts) && (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                              {formatTime(ts)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyEmail(sub)}
                              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                              title="Copy email address"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{isCopied ? "Copied" : "Copy"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(sub)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                              title="Remove subscriber"
                              aria-label={`Remove subscriber ${email}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800/80">
              {filteredSubscribers.map((sub, idx) => {
                const rowKey = String(sub?.id || sub?.email || idx);
                const email = String(sub?.email || "—");
                const name = getSubscriberName(sub);
                const src = normalizeSource(sub?.source);
                const status = getSubscriberStatus(sub);
                const ts = getSubscribedTimestamp(sub);
                const isCopied = copiedId === rowKey;

                return (
                  <div key={rowKey} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center shrink-0">
                          {getInitials(email, name)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {email}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {name || "Anonymous subscriber"}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize shrink-0",
                          getAdminStatusBadgeClass(status)
                        )}
                      >
                        {status === "active" ? "Active" : status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={cn(
                          "inline-flex items-center px-2.5 py-0.5 rounded-full font-medium border",
                          getSourceBadgeClass(src)
                        )}
                      >
                        {formatSourceLabel(src)}
                      </span>
                      <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                        {formatDate(ts)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyEmail(sub)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{isCopied ? "Copied" : "Copy Email"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(sub)}
                        className={cn(ADMIN_DANGER_BTN_CLASS, "h-8 px-2.5")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210] text-stone-900 dark:text-stone-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-base font-bold text-stone-900 dark:text-stone-100">
              <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </span>
              Remove Subscriber
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 pt-1">
              Are you sure you want to permanently remove{" "}
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {pendingDelete?.email}
              </span>{" "}
              from the BeeYield mailing list? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
              className={ADMIN_SECONDARY_BTN_CLASS}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {deleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>{deleting ? "Removing..." : "Remove Subscriber"}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
