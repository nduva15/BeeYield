import React from "react";
import type { LucideIcon } from "lucide-react";
import { RefreshCw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared modern BeeYield Admin UI primitives (Linear / Stripe / Vercel inspired).
 * Supports both crisp light mode (#F8F7F4 canvas, pure white cards) and dark mode cleanly.
 */

export const ADMIN_CARD_CLASS =
  "rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#141210] shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

export const ADMIN_INPUT_CLASS =
  "w-full h-10 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/90 px-3.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all";

export const ADMIN_PRIMARY_BTN_CLASS =
  "inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none";

export const ADMIN_SECONDARY_BTN_CLASS =
  "inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800/80 text-stone-800 dark:text-stone-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none";

export const ADMIN_DANGER_BTN_CLASS =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-transparent hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none";

export interface AdminSectionHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string | number;
  icon?: LucideIcon;
  onRefresh?: () => void;
  refreshing?: boolean;
  actions?: React.ReactNode;
  className?: string;
}

export const AdminSectionHeader: React.FC<AdminSectionHeaderProps> = ({
  title,
  subtitle,
  badge,
  icon: Icon,
  onRefresh,
  refreshing = false,
  actions,
  className,
}) => (
  <div
    className={cn(
      "flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1",
      className
    )}
  >
    <div className="flex items-start gap-3 min-w-0">
      {Icon && (
        <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            {title}
          </h2>
          {badge !== undefined && badge !== null && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30 tabular-nums">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
    </div>

    <div className="flex items-center gap-2 flex-wrap shrink-0">
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className={ADMIN_SECONDARY_BTN_CLASS}
          title="Sync live backend data"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin text-emerald-600")} />
          <span>Sync</span>
        </button>
      )}
      {actions}
    </div>
  </div>
);

export interface AdminKpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "emerald" | "amber" | "sky" | "rose" | "neutral";
  onClick?: () => void;
}

const TONE_MAP = {
  emerald:
    "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-500/30",
  amber:
    "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200/70 dark:border-amber-500/30",
  sky: "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-200/70 dark:border-sky-500/30",
  rose: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-200/70 dark:border-rose-500/30",
  neutral:
    "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200/80 dark:border-stone-700",
};

export const AdminKpiCard: React.FC<AdminKpiCardProps> = ({
  label,
  value,
  hint,
  icon: Icon,
  tone = "emerald",
  onClick,
}) => {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        ADMIN_CARD_CLASS,
        "p-4 sm:p-5 text-left transition-all flex flex-col justify-between gap-3 w-full",
        onClick &&
          "cursor-pointer hover:border-emerald-500/40 hover:shadow-sm active:scale-[0.99]"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400 truncate">
          {label}
        </span>
        <span
          className={cn(
            "w-8 h-8 rounded-xl border flex items-center justify-center shrink-0",
            TONE_MAP[tone]
          )}
        >
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums leading-none">
          {value}
        </div>
        {hint && (
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 truncate">
            {hint}
          </p>
        )}
      </div>
    </Tag>
  );
};

export interface AdminSearchToolbarProps {
  query: string;
  onQueryChange: (val: string) => void;
  placeholder?: string;
  filters?: Array<{ id: string; label: string; count?: number }>;
  activeFilter?: string;
  onFilterChange?: (id: string) => void;
  rightSlot?: React.ReactNode;
}

export const AdminSearchToolbar: React.FC<AdminSearchToolbarProps> = ({
  query,
  onQueryChange,
  placeholder = "Search...",
  filters,
  activeFilter,
  onFilterChange,
  rightSlot,
}) => (
  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
    <div className="relative flex-1 max-w-md">
      <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
      <input
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(ADMIN_INPUT_CLASS, "pl-10 pr-9")}
      />
      {query && (
        <button
          type="button"
          onClick={() => onQueryChange("")}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>

    <div className="flex items-center gap-2 flex-wrap">
      {filters && filters.length > 0 && onFilterChange && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {filters.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer",
                  active
                    ? "bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100 shadow-xs"
                    : "bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800"
                )}
              >
                <span>{f.label}</span>
                {f.count !== undefined && (
                  <span
                    className={cn(
                      "px-1.5 py-0.2 rounded-full text-[11px] tabular-nums",
                      active
                        ? "bg-white/20 dark:bg-stone-900/15"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400"
                    )}
                  >
                    {f.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {rightSlot}
    </div>
  </div>
);

export function getAdminStatusBadgeClass(status?: string): string {
  const s = String(status || "").toLowerCase().trim();
  switch (s) {
    case "active":
    case "paid":
    case "completed":
    case "delivered":
    case "verified":
    case "approved":
    case "replied":
    case "scheduled":
    case "hired":
    case "subscribed":
    case "success":
    case "settled":
      return "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30";
    case "new":
    case "pending":
    case "reviewing":
    case "in_review":
    case "contacted":
    case "interview":
      return "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30";
    case "processing":
    case "shipped":
    case "in_transit":
    case "dispatched":
    case "confirmed":
    case "read":
    case "shortlisted":
      return "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30";
    case "cancelled":
    case "canceled":
    case "failed":
    case "rejected":
    case "inactive":
    case "unsubscribed":
    case "error":
      return "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30";
    default:
      return "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200/80 dark:border-stone-700";
  }
}

export const AdminEmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon: Icon, title, description, action }) => (
  <div className="py-12 px-6 text-center space-y-3">
    <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700 flex items-center justify-center mx-auto text-stone-500 dark:text-stone-400">
      <Icon className="w-5 h-5" />
    </div>
    <div className="space-y-1 max-w-sm mx-auto">
      <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</p>
      <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">{description}</p>
    </div>
    {action && <div className="pt-1">{action}</div>}
  </div>
);

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const escape = (v: unknown) => {
    const str = v === null || v === undefined ? "" : String(v);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
