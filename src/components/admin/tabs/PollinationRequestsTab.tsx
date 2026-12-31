import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarCheck2,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Eye,
  Hexagon,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  Sprout,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  ADMIN_CARD_CLASS,
  ADMIN_DANGER_BTN_CLASS,
  ADMIN_PRIMARY_BTN_CLASS,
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

export interface PollinationRequestsTabProps {
  requests: any[];
  loading?: boolean;
  onRefresh: () => void;
  onUpdateStatus: (id: string, status: string) => Promise<void> | void;
  onDeleteRequest: (id: string) => Promise<void> | void;
}

const POLLINATION_STATUSES = [
  { id: "pending", label: "Pending" },
  { id: "contacted", label: "Contacted" },
  { id: "scheduled", label: "Scheduled" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
] as const;

function getGrowerName(req: any): string {
  const combined = [req?.first_name, req?.last_name].filter(Boolean).join(" ").trim();
  return String(
    req?.full_name || req?.farmer_name || req?.name || combined || "Unknown Grower"
  ).trim();
}

function getFarmName(req: any): string {
  return String(req?.farm_name || req?.company || "").trim();
}

function getCropType(req: any): string {
  return String(req?.crop_type || req?.crop || "Unspecified").trim();
}

function getAcres(req: any): number {
  const raw = req?.acres ?? req?.farm_size_acres ?? req?.farm_size ?? req?.acreage ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function getLocation(req: any): string {
  return (
    String(req?.farm_location || req?.location || "").trim() ||
    [req?.county, req?.region].filter(Boolean).join(", ") ||
    "—"
  );
}

function getStartDate(req: any): string | null {
  return req?.preferred_start_date || req?.contract_start_date || req?.start_date || null;
}

function getEndDate(req: any): string | null {
  return req?.contract_end_date || req?.end_date || null;
}

function getNotes(req: any): string {
  return String(req?.additional_info || req?.notes || req?.message || "").trim();
}

function getNormalizedStatus(req: any): string {
  const raw = String(req?.status || "pending").trim().toLowerCase();
  if (raw === "canceled" || raw === "rejected") return "cancelled";
  if (raw === "active" || raw === "confirmed" || raw === "approved") return "scheduled";
  if (
    raw === "pending" ||
    raw === "contacted" ||
    raw === "scheduled" ||
    raw === "completed" ||
    raw === "cancelled"
  ) {
    return raw;
  }
  return "pending";
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatAcres(acres: number): string {
  if (!acres) return "0";
  return Number.isInteger(acres)
    ? acres.toLocaleString()
    : acres.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

export const PollinationRequestsTab: React.FC<PollinationRequestsTabProps> = ({
  requests = [],
  loading = false,
  onRefresh,
  onUpdateStatus,
  onDeleteRequest,
}) => {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const safeRequests = useMemo(
    () => (Array.isArray(requests) ? requests : []),
    [requests]
  );

  const metrics = useMemo(() => {
    const counts = {
      all: safeRequests.length,
      pending: 0,
      contacted: 0,
      scheduled: 0,
      completed: 0,
      cancelled: 0,
    };
    let totalAcres = 0;

    for (const req of safeRequests) {
      const s = getNormalizedStatus(req) as keyof typeof counts;
      if (s in counts) counts[s] += 1;
      totalAcres += getAcres(req);
    }

    return { counts, totalAcres };
  }, [safeRequests]);

  const filteredRequests = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeRequests.filter((req) => {
      const s = getNormalizedStatus(req);
      if (statusFilter !== "all" && s !== statusFilter) return false;
      if (!q) return true;

      const haystack = [
        getGrowerName(req),
        getFarmName(req),
        req?.email,
        req?.phone,
        getCropType(req),
        getLocation(req),
        getNotes(req),
        s,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [safeRequests, query, statusFilter]);

  const handleStatusChange = async (req: any, nextStatus: string) => {
    const id = String(req?.id || "");
    if (!id) return;
    setUpdatingId(id);
    try {
      await onUpdateStatus(id, nextStatus);
      if (selectedRequest && String(selectedRequest.id) === id) {
        setSelectedRequest((prev: any) => (prev ? { ...prev, status: nextStatus } : prev));
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const targetId = String(pendingDelete.id);
      await onDeleteRequest(targetId);
      if (selectedRequest && String(selectedRequest.id) === targetId) {
        setSelectedRequest(null);
      }
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyEmail = async (email: string) => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      toast.success(`Copied ${email}`);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      toast.error("Failed to copy email");
    }
  };

  const handleExportCsv = () => {
    if (filteredRequests.length === 0) {
      toast.info("No pollination requests to export");
      return;
    }
    const headers = [
      "Grower",
      "Farm",
      "Email",
      "Phone",
      "Crop",
      "Acres",
      "Location",
      "Start Date",
      "Status",
      "Notes",
      "Created At",
    ];
    const rows = filteredRequests.map((req) => [
      getGrowerName(req),
      getFarmName(req),
      req?.email || "",
      req?.phone || "",
      getCropType(req),
      getAcres(req),
      getLocation(req),
      getStartDate(req) || "",
      getNormalizedStatus(req),
      getNotes(req),
      req?.created_at || "",
    ]);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`beeyield-pollination-requests-${dateStamp}.csv`, headers, rows);
    toast.success(`Exported ${filteredRequests.length} request${filteredRequests.length === 1 ? "" : "s"}`);
  };

  const activeDialogRecord = useMemo(() => {
    if (!selectedRequest) return null;
    const liveMatch = safeRequests.find(
      (r) => String(r?.id) === String(selectedRequest?.id)
    );
    return liveMatch || selectedRequest;
  }, [selectedRequest, safeRequests]);

  const hasActiveFilter = query.trim().length > 0 || statusFilter !== "all";

  return (
    <div className="space-y-6">
      <AdminSectionHeader
        title="Pollination Requests"
        subtitle="Track grower hive-placement requests, crop acreage coverage, and seasonal deployment status."
        badge={
          metrics.counts.pending > 0
            ? `${metrics.counts.pending} pending`
            : `${metrics.counts.all} total`
        }
        icon={Sprout}
        onRefresh={onRefresh}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRequests.length === 0}
            className={ADMIN_SECONDARY_BTN_CLASS}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpiCard
          label="Total Requests"
          value={metrics.counts.all.toLocaleString()}
          hint="All grower bookings"
          icon={ClipboardList}
          tone="neutral"
          onClick={() => setStatusFilter("all")}
        />
        <AdminKpiCard
          label="Pending Review"
          value={metrics.counts.pending.toLocaleString()}
          hint="Awaiting agronomy triage"
          icon={Clock}
          tone="amber"
          onClick={() => setStatusFilter("pending")}
        />
        <AdminKpiCard
          label="Scheduled / Active"
          value={metrics.counts.scheduled.toLocaleString()}
          hint={`${metrics.counts.completed} completed`}
          icon={CalendarCheck2}
          tone="emerald"
          onClick={() => setStatusFilter("scheduled")}
        />
        <AdminKpiCard
          label="Total Acres Requested"
          value={`${formatAcres(metrics.totalAcres)} ac`}
          hint="Combined pollination coverage"
          icon={Layers}
          tone="sky"
        />
      </div>

      {/* Search & Status Filters */}
      <AdminSearchToolbar
        query={query}
        onQueryChange={setQuery}
        placeholder="Search by grower, farm, crop, location, or contact..."
        filters={[
          { id: "all", label: "All", count: metrics.counts.all },
          { id: "pending", label: "Pending", count: metrics.counts.pending },
          { id: "contacted", label: "Contacted", count: metrics.counts.contacted },
          { id: "scheduled", label: "Scheduled", count: metrics.counts.scheduled },
          { id: "completed", label: "Completed", count: metrics.counts.completed },
          { id: "cancelled", label: "Cancelled", count: metrics.counts.cancelled },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        rightSlot={
          hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
              }}
              className="h-9 px-3 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Reset ({filteredRequests.length}/{metrics.counts.all})
            </button>
          ) : null
        }
      />

      {/* Requests Table / Cards */}
      <div className={cn(ADMIN_CARD_CLASS, "overflow-hidden")}>
        {loading && safeRequests.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3.5 border-b border-stone-100 dark:border-stone-800/80 last:border-0 animate-pulse"
              >
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-44 rounded-md bg-stone-200 dark:bg-stone-800" />
                  <div className="h-3 w-32 rounded-md bg-stone-100 dark:bg-stone-800/70" />
                </div>
                <div className="h-6 w-24 rounded-full bg-stone-100 dark:bg-stone-800" />
                <div className="h-6 w-28 rounded-md bg-stone-100 dark:bg-stone-800" />
                <div className="h-8 w-24 rounded-lg bg-stone-100 dark:bg-stone-800" />
              </div>
            ))}
          </div>
        ) : filteredRequests.length === 0 ? (
          <AdminEmptyState
            icon={Sprout}
            title={
              safeRequests.length === 0
                ? "No pollination requests yet"
                : "No pollination requests match your filter"
            }
            description={
              safeRequests.length === 0
                ? "Inbound grower bookings for crop pollination and colony placement will appear here."
                : "Try clearing your search query or switching to a different status filter."
            }
            action={
              safeRequests.length === 0 ? (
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
                    setStatusFilter("all");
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
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
                    <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Grower & Farm
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Crop & Acres
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Location
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Start Date
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Status
                    </th>
                    <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {filteredRequests.map((req, idx) => {
                    const id = String(req?.id || idx);
                    const grower = getGrowerName(req);
                    const farm = getFarmName(req);
                    const crop = getCropType(req);
                    const acres = getAcres(req);
                    const location = getLocation(req);
                    const startDate = getStartDate(req);
                    const endDate = getEndDate(req);
                    const status = getNormalizedStatus(req);
                    const isUpdating = updatingId === id;

                    return (
                      <tr
                        key={id}
                        onClick={() => setSelectedRequest(req)}
                        className="hover:bg-stone-50/90 dark:hover:bg-stone-900/50 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5 align-top">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                              {grower}
                            </p>
                            {farm && (
                              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                                {farm}
                              </p>
                            )}
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                              {[req?.email, req?.phone].filter(Boolean).join(" · ") || "No contact info"}
                            </p>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                              <Sprout className="w-3 h-3" />
                              {crop}
                            </span>
                            <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 tabular-nums pl-0.5">
                              {formatAcres(acres)} acres
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 max-w-[180px]">
                            <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="truncate">{location}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <p className="text-xs font-medium text-stone-800 dark:text-stone-200 tabular-nums">
                            {startDate ? formatDate(startDate) : formatDate(req?.created_at)}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                            {endDate
                              ? `Until ${formatDate(endDate)}`
                              : startDate
                              ? "Preferred start"
                              : "Submitted date"}
                          </p>
                        </td>

                        <td
                          className="py-3.5 px-4 align-top whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative inline-flex items-center">
                            <select
                              aria-label={`Status for ${grower}`}
                              value={status}
                              disabled={isUpdating}
                              onChange={(e) => handleStatusChange(req, e.target.value)}
                              className={cn(
                                "appearance-none h-8 pl-2.5 pr-7 rounded-full text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/20 transition-all disabled:opacity-60",
                                getAdminStatusBadgeClass(status)
                              )}
                            >
                              {POLLINATION_STATUSES.map((st) => (
                                <option
                                  key={st.id}
                                  value={st.id}
                                  className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                                >
                                  {st.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3 h-3 pointer-events-none absolute right-2.5 opacity-70" />
                          </div>
                        </td>

                        <td
                          className="py-3.5 px-5 align-top text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRequest(req)}
                              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Details</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(req)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                              title="Delete pollination request"
                              aria-label={`Delete pollination request from ${grower}`}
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

            {/* Mobile & Tablet Cards */}
            <div className="lg:hidden divide-y divide-stone-100 dark:divide-stone-800/80">
              {filteredRequests.map((req, idx) => {
                const id = String(req?.id || idx);
                const grower = getGrowerName(req);
                const farm = getFarmName(req);
                const crop = getCropType(req);
                const acres = getAcres(req);
                const location = getLocation(req);
                const startDate = getStartDate(req);
                const status = getNormalizedStatus(req);

                return (
                  <div
                    key={id}
                    onClick={() => setSelectedRequest(req)}
                    className="p-4 space-y-3 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {grower}
                        </p>
                        {farm && (
                          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                            {farm}
                          </p>
                        )}
                      </div>
                      <span
                        className={cn(
                          "inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize shrink-0",
                          getAdminStatusBadgeClass(status)
                        )}
                      >
                        {status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                        <Sprout className="w-3 h-3" />
                        {crop}
                      </span>
                      <span className="font-semibold text-stone-800 dark:text-stone-200 tabular-nums">
                        {formatAcres(acres)} acres
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{location}</span>
                      </span>
                      <span className="tabular-nums shrink-0">
                        {startDate ? formatDate(startDate) : formatDate(req?.created_at)}
                      </span>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="relative inline-flex items-center">
                        <select
                          aria-label={`Status for ${grower}`}
                          value={status}
                          disabled={updatingId === id}
                          onChange={(e) => handleStatusChange(req, e.target.value)}
                          className={cn(
                            "appearance-none h-8 pl-2.5 pr-7 rounded-lg text-xs font-semibold border cursor-pointer",
                            getAdminStatusBadgeClass(status)
                          )}
                        >
                          {POLLINATION_STATUSES.map((st) => (
                            <option
                              key={st.id}
                              value={st.id}
                              className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                            >
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3 h-3 pointer-events-none absolute right-2 opacity-70" />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRequest(req)}
                          className="h-8 px-3 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(req)}
                          className={cn(ADMIN_DANGER_BTN_CLASS, "h-8 px-2.5")}
                          aria-label={`Delete pollination request from ${grower}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Pollination Request Detail Radix Dialog */}
      <Dialog
        open={Boolean(activeDialogRecord)}
        onOpenChange={(open) => {
          if (!open) setSelectedRequest(null);
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210] text-stone-900 dark:text-stone-100 p-0 gap-0">
          {activeDialogRecord && (
            <>
              <DialogHeader className="p-6 pb-4 border-b border-stone-200/80 dark:border-stone-800 text-left">
                <div className="space-y-1 pr-6">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                      <Sprout className="w-3 h-3" />
                      {getCropType(activeDialogRecord)}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize",
                        getAdminStatusBadgeClass(getNormalizedStatus(activeDialogRecord))
                      )}
                    >
                      {getNormalizedStatus(activeDialogRecord)}
                    </span>
                  </div>
                  <DialogTitle className="text-lg font-bold text-stone-900 dark:text-stone-100 pt-1">
                    {getGrowerName(activeDialogRecord)}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-stone-500 dark:text-stone-400">
                    {getFarmName(activeDialogRecord)
                      ? `${getFarmName(activeDialogRecord)} · Submitted ${formatDate(activeDialogRecord.created_at)}`
                      : `Submitted ${formatDate(activeDialogRecord.created_at)}`}
                  </DialogDescription>
                </div>
              </DialogHeader>

              <div className="p-6 space-y-5">
                {/* Key Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Acreage
                    </p>
                    <p className="text-base font-bold text-stone-900 dark:text-stone-100 tabular-nums mt-0.5">
                      {formatAcres(getAcres(activeDialogRecord))} acres
                    </p>
                  </div>

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Preferred Start
                    </p>
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 tabular-nums mt-1 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{formatDate(getStartDate(activeDialogRecord))}</span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 col-span-2 sm:col-span-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      {activeDialogRecord.hives_requested ?? activeDialogRecord.hive_count
                        ? "Hives Requested"
                        : "End Date"}
                    </p>
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 tabular-nums mt-1 flex items-center gap-1.5">
                      {activeDialogRecord.hives_requested ?? activeDialogRecord.hive_count ? (
                        <>
                          <Hexagon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>
                            {activeDialogRecord.hives_requested ?? activeDialogRecord.hive_count} hives
                          </span>
                        </>
                      ) : (
                        <span>{formatDate(getEndDate(activeDialogRecord))}</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Contact & Location */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Email
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      {activeDialogRecord.email ? (
                        <a
                          href={`mailto:${activeDialogRecord.email}?subject=${encodeURIComponent(`BeeYield Pollination Service — ${getCropType(activeDialogRecord)}`)}`}
                          className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline truncate flex items-center gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{activeDialogRecord.email}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-stone-400">Not provided</span>
                      )}
                      {activeDialogRecord.email && (
                        <button
                          type="button"
                          onClick={() => handleCopyEmail(String(activeDialogRecord.email))}
                          className="p-1 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer shrink-0"
                          title="Copy email"
                        >
                          {copiedEmail ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Phone &amp; WhatsApp
                    </p>
                    {activeDialogRecord.phone ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:${activeDialogRecord.phone}`}
                          className="text-xs sm:text-sm font-mono font-medium text-stone-800 dark:text-stone-200 hover:underline flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span>{activeDialogRecord.phone}</span>
                        </a>
                        <a
                          href={`https://wa.me/${String(activeDialogRecord.phone).replace(/[^0-9]/g, "").replace(/^0/, "254")}?text=${encodeURIComponent(
                            `Hello ${activeDialogRecord.full_name || "Grower"}, this is BeeYield Kibwezi Agronomy following up on your pollination plan${(activeDialogRecord as any).quote_reference ? ` (${(activeDialogRecord as any).quote_reference})` : ""} for ${formatAcres(getAcres(activeDialogRecord))} acres of ${getCropType(activeDialogRecord)}.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#25D366] hover:bg-[#1FB858] text-white text-[11px] font-bold px-2.5 py-0.5"
                        >
                          WhatsApp Reply
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-stone-400">Not provided</span>
                    )}
                  </div>

                  {((activeDialogRecord as any).quote_reference || (activeDialogRecord as any).target_fpa || (activeDialogRecord as any).monitoring_tier) && (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 space-y-1 sm:col-span-2 text-xs text-emerald-950">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        Estimator Specification
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 font-medium">
                        {(activeDialogRecord as any).quote_reference && (
                          <span>Ref: <strong className="font-mono">{(activeDialogRecord as any).quote_reference}</strong></span>
                        )}
                        {(activeDialogRecord as any).target_fpa && (
                          <span>Target FPA: <strong>{(activeDialogRecord as any).target_fpa}</strong></span>
                        )}
                        {(activeDialogRecord as any).monitoring_tier && (
                          <span>Tier: <strong>{(activeDialogRecord as any).monitoring_tier}</strong></span>
                        )}
                        {(activeDialogRecord as any).pool_neighbours && (
                          <span className="text-amber-800 font-bold">Open to Neighbour Convoy Pool</span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1 sm:col-span-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Farm Location
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span>{getLocation(activeDialogRecord)}</span>
                    </p>
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Additional Notes & Site Requirements
                  </p>
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-4">
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap break-words">
                      {getNotes(activeDialogRecord) || "No additional notes provided by grower."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-5 pt-4 border-t border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="pollination-detail-status"
                    className="text-xs font-medium text-stone-500 dark:text-stone-400"
                  >
                    Status:
                  </label>
                  <div className="relative inline-flex items-center">
                    <select
                      id="pollination-detail-status"
                      value={getNormalizedStatus(activeDialogRecord)}
                      disabled={updatingId === String(activeDialogRecord.id)}
                      onChange={(e) => handleStatusChange(activeDialogRecord, e.target.value)}
                      className={cn(
                        "appearance-none h-9 pl-3 pr-8 rounded-xl text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-60",
                        getAdminStatusBadgeClass(getNormalizedStatus(activeDialogRecord))
                      )}
                    >
                      {POLLINATION_STATUSES.map((st) => (
                        <option
                          key={st.id}
                          value={st.id}
                          className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                        >
                          {st.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 pointer-events-none absolute right-2.5 opacity-70" />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(activeDialogRecord)}
                    className={ADMIN_DANGER_BTN_CLASS}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  {activeDialogRecord.email && (
                    <a
                      href={`mailto:${activeDialogRecord.email}?subject=${encodeURIComponent(`BeeYield Pollination Service — ${getCropType(activeDialogRecord)}`)}`}
                      className={cn(ADMIN_PRIMARY_BTN_CLASS, "h-9 px-3.5")}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Email Grower</span>
                    </a>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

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
              Delete Pollination Request
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 pt-1">
              Permanently delete the pollination request from{" "}
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {pendingDelete ? getGrowerName(pendingDelete) : "this grower"}
              </span>
              ? This action cannot be undone.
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
              <span>{deleting ? "Deleting..." : "Delete Request"}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
