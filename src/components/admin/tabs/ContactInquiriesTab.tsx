import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Hexagon,
  Inbox,
  Leaf,
  Loader2,
  Mail,
  MailOpen,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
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

export interface ContactInquiriesTabProps {
  contacts: any[];
  loading?: boolean;
  onRefresh: () => void;
  onUpdateStatus: (id: string, status: string) => Promise<void> | void;
  onDeleteContact: (id: string) => Promise<void> | void;
}

const CONTACT_STATUSES = [
  { id: "new", label: "New" },
  { id: "read", label: "Read" },
  { id: "replied", label: "Replied" },
  { id: "archived", label: "Archived" },
] as const;

function getSenderName(c: any): string {
  const combined = [c?.first_name, c?.last_name].filter(Boolean).join(" ").trim();
  return String(c?.name || c?.full_name || combined || "Unknown Sender").trim();
}

function getLocation(c: any): string {
  return [c?.city, c?.state, c?.country].filter(Boolean).join(", ");
}

function getNormalizedStatus(c: any): string {
  const s = String(c?.status || "new").trim().toLowerCase();
  if (s === "new" || s === "read" || s === "replied" || s === "archived") return s;
  return "new";
}

function formatInquiryType(raw: unknown): string {
  const str = String(raw || "general").trim();
  if (!str) return "General";
  return str
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatDate(iso: unknown): string {
  if (!iso) return "—";
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso: unknown): string {
  if (!iso) return "—";
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ContactInquiriesTab: React.FC<ContactInquiriesTabProps> = ({
  contacts = [],
  loading = false,
  onRefresh,
  onUpdateStatus,
  onDeleteContact,
}) => {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const safeContacts = useMemo(
    () => (Array.isArray(contacts) ? contacts : []),
    [contacts]
  );

  const counts = useMemo(() => {
    const map = { all: safeContacts.length, new: 0, read: 0, replied: 0, archived: 0 };
    for (const c of safeContacts) {
      const s = getNormalizedStatus(c) as keyof typeof map;
      if (s in map) map[s] += 1;
    }
    return map;
  }, [safeContacts]);

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeContacts.filter((c) => {
      const s = getNormalizedStatus(c);
      if (statusFilter !== "all" && s !== statusFilter) return false;
      if (!q) return true;

      const haystack = [
        getSenderName(c),
        c?.email,
        c?.phone,
        c?.topic,
        c?.subject,
        c?.inquiry_type,
        c?.message,
        c?.company,
        c?.farm_name,
        c?.apiary_name,
        getLocation(c),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [safeContacts, query, statusFilter]);

  const handleStatusChange = async (contact: any, nextStatus: string) => {
    const id = String(contact?.id || "");
    if (!id) return;
    setUpdatingId(id);
    try {
      await onUpdateStatus(id, nextStatus);
      if (selectedContact && String(selectedContact.id) === id) {
        setSelectedContact((prev: any) => (prev ? { ...prev, status: nextStatus } : prev));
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
      await onDeleteContact(targetId);
      if (selectedContact && String(selectedContact.id) === targetId) {
        setSelectedContact(null);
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
    if (filteredContacts.length === 0) {
      toast.info("No contact inquiries to export");
      return;
    }
    const headers = [
      "Sender",
      "Email",
      "Phone",
      "Inquiry Type",
      "Subject",
      "Location",
      "Status",
      "Message",
      "Received At",
    ];
    const rows = filteredContacts.map((c) => [
      getSenderName(c),
      c?.email || "",
      c?.phone || "",
      formatInquiryType(c?.inquiry_type),
      c?.topic || c?.subject || "General",
      getLocation(c),
      getNormalizedStatus(c),
      c?.message || "",
      c?.created_at || "",
    ]);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`beeyield-contact-inquiries-${dateStamp}.csv`, headers, rows);
    toast.success(`Exported ${filteredContacts.length} inquir${filteredContacts.length === 1 ? "y" : "ies"}`);
  };

  const hasActiveFilter = query.trim().length > 0 || statusFilter !== "all";

  const activeDialogRecord = useMemo(() => {
    if (!selectedContact) return null;
    const liveMatch = safeContacts.find(
      (c) => String(c?.id) === String(selectedContact?.id)
    );
    return liveMatch || selectedContact;
  }, [selectedContact, safeContacts]);

  const mailtoHref = useMemo(() => {
    if (!activeDialogRecord?.email) return "#";
    const subject = activeDialogRecord.topic || activeDialogRecord.subject || "Your BeeYield Inquiry";
    return `mailto:${activeDialogRecord.email}?subject=${encodeURIComponent(`Re: ${subject}`)}`;
  }, [activeDialogRecord]);

  return (
    <div className="space-y-6">
      <AdminSectionHeader
        title="Contact Inquiries"
        subtitle="Review inbound messages, triage unread leads, and respond directly via email."
        badge={counts.new > 0 ? `${counts.new} unread` : `${counts.all} total`}
        icon={MessageSquare}
        onRefresh={onRefresh}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredContacts.length === 0}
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
          label="Total Inquiries"
          value={counts.all.toLocaleString()}
          hint="All inbound submissions"
          icon={Inbox}
          tone="neutral"
          onClick={() => setStatusFilter("all")}
        />
        <AdminKpiCard
          label="New / Unread"
          value={counts.new.toLocaleString()}
          hint="Awaiting initial review"
          icon={MailOpen}
          tone="amber"
          onClick={() => setStatusFilter("new")}
        />
        <AdminKpiCard
          label="Replied"
          value={counts.replied.toLocaleString()}
          hint="Responded by team"
          icon={CheckCircle2}
          tone="emerald"
          onClick={() => setStatusFilter("replied")}
        />
        <AdminKpiCard
          label="Archived"
          value={counts.archived.toLocaleString()}
          hint="Closed or filed threads"
          icon={Archive}
          tone="sky"
          onClick={() => setStatusFilter("archived")}
        />
      </div>

      {/* Search & Status Filters */}
      <AdminSearchToolbar
        query={query}
        onQueryChange={setQuery}
        placeholder="Search by sender, email, subject, location, or message..."
        filters={[
          { id: "all", label: "All", count: counts.all },
          { id: "new", label: "New", count: counts.new },
          { id: "read", label: "Read", count: counts.read },
          { id: "replied", label: "Replied", count: counts.replied },
          { id: "archived", label: "Archived", count: counts.archived },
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
              Reset ({filteredContacts.length}/{counts.all})
            </button>
          ) : null
        }
      />

      {/* Inquiries Table / Cards */}
      <div className={cn(ADMIN_CARD_CLASS, "overflow-hidden")}>
        {loading && safeContacts.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3.5 border-b border-stone-100 dark:border-stone-800/80 last:border-0 animate-pulse"
              >
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-40 rounded-md bg-stone-200 dark:bg-stone-800" />
                  <div className="h-3 w-72 max-w-full rounded-md bg-stone-100 dark:bg-stone-800/70" />
                </div>
                <div className="h-6 w-20 rounded-full bg-stone-100 dark:bg-stone-800" />
                <div className="h-8 w-24 rounded-lg bg-stone-100 dark:bg-stone-800" />
              </div>
            ))}
          </div>
        ) : filteredContacts.length === 0 ? (
          <AdminEmptyState
            icon={MessageSquare}
            title={
              safeContacts.length === 0
                ? "No contact inquiries yet"
                : "No inquiries match your filter"
            }
            description={
              safeContacts.length === 0
                ? "Messages sent through the BeeYield contact portal will arrive here in real time."
                : "Try clearing your search term or selecting a different status filter."
            }
            action={
              safeContacts.length === 0 ? (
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
                      Sender
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Inquiry & Message
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Location
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Received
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
                  {filteredContacts.map((contact, idx) => {
                    const id = String(contact?.id || idx);
                    const status = getNormalizedStatus(contact);
                    const isNew = status === "new";
                    const sender = getSenderName(contact);
                    const location = getLocation(contact);
                    const subject = contact?.topic || contact?.subject || "General Inquiry";
                    const isUpdating = updatingId === id;

                    return (
                      <tr
                        key={id}
                        onClick={() => setSelectedContact(contact)}
                        className="group hover:bg-stone-50/90 dark:hover:bg-stone-900/50 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5 align-top">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={cn(
                                "w-2 h-2 rounded-full mt-2 shrink-0",
                                isNew
                                  ? "bg-amber-500"
                                  : "bg-transparent"
                              )}
                              title={isNew ? "Unread inquiry" : undefined}
                            />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "text-sm truncate text-stone-900 dark:text-stone-100",
                                  isNew ? "font-bold" : "font-semibold"
                                )}
                              >
                                {sender}
                              </p>
                              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                                {contact?.email || "No email"}
                              </p>
                              {contact?.phone && (
                                <p className="text-[11px] text-stone-400 dark:text-stone-500 font-mono truncate mt-0.5">
                                  {contact.phone}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top max-w-md">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                              {formatInquiryType(contact?.inquiry_type)}
                            </span>
                            <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 truncate max-w-[220px]">
                              {subject}
                            </span>
                          </div>
                          <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                            {contact?.message || "No message body provided."}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          {location ? (
                            <span className="inline-flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300">
                              <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                              <span className="truncate max-w-[150px]">{location}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-stone-400 dark:text-stone-600">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span className="text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                            {formatDate(contact?.created_at)}
                          </span>
                        </td>

                        <td
                          className="py-3.5 px-4 align-top whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative inline-flex items-center">
                            <select
                              aria-label={`Status for ${sender}`}
                              value={status}
                              disabled={isUpdating}
                              onChange={(e) => handleStatusChange(contact, e.target.value)}
                              className={cn(
                                "appearance-none h-8 pl-2.5 pr-7 rounded-full text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/20 transition-all disabled:opacity-60",
                                getAdminStatusBadgeClass(status)
                              )}
                            >
                              {CONTACT_STATUSES.map((st) => (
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
                              onClick={() => setSelectedContact(contact)}
                              className="inline-flex items-center h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(contact)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                              title="Delete inquiry"
                              aria-label={`Delete inquiry from ${sender}`}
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
              {filteredContacts.map((contact, idx) => {
                const id = String(contact?.id || idx);
                const status = getNormalizedStatus(contact);
                const isNew = status === "new";
                const sender = getSenderName(contact);
                const subject = contact?.topic || contact?.subject || "General Inquiry";
                const location = getLocation(contact);

                return (
                  <div
                    key={id}
                    onClick={() => setSelectedContact(contact)}
                    className="p-4 space-y-2.5 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {isNew && (
                            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                          )}
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {sender}
                          </p>
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                          {contact?.email}
                        </p>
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

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                        {formatInquiryType(contact?.inquiry_type)}
                      </span>
                      <span className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">
                        {subject}
                      </span>
                    </div>

                    <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                      {contact?.message || "No message body provided."}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-stone-500 dark:text-stone-400">
                      <span className="truncate">{location || "No location"}</span>
                      <span className="tabular-nums shrink-0">{formatDate(contact?.created_at)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Contact Inquiry Detail Radix Dialog */}
      <Dialog
        open={Boolean(activeDialogRecord)}
        onOpenChange={(open) => {
          if (!open) setSelectedContact(null);
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210] text-stone-900 dark:text-stone-100 p-0 gap-0">
          {activeDialogRecord && (
            <>
              <DialogHeader className="p-6 pb-4 border-b border-stone-200/80 dark:border-stone-800 text-left">
                <div className="flex items-start justify-between gap-4 pr-6">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30">
                        {formatInquiryType(activeDialogRecord.inquiry_type)}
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
                      {getSenderName(activeDialogRecord)}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Received {formatDateTime(activeDialogRecord.created_at)}</span>
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-6 space-y-5">
                {/* Sender Contact & Location Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Email Address
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={mailtoHref}
                        className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline truncate flex items-center gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{activeDialogRecord.email || "—"}</span>
                      </a>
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

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Phone Number
                    </p>
                    {activeDialogRecord.phone ? (
                      <a
                        href={`tel:${activeDialogRecord.phone}`}
                        className="text-xs sm:text-sm font-mono font-medium text-stone-800 dark:text-stone-200 hover:underline flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{activeDialogRecord.phone}</span>
                      </a>
                    ) : (
                      <p className="text-xs text-stone-400 dark:text-stone-500">Not provided</p>
                    )}
                  </div>

                  {getLocation(activeDialogRecord) && (
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Location
                      </p>
                      <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{getLocation(activeDialogRecord)}</span>
                      </p>
                    </div>
                  )}

                  {activeDialogRecord.company && (
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Organization
                      </p>
                      <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{activeDialogRecord.company}</span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Optional Farm Context */}
                {(activeDialogRecord.farm_name ||
                  activeDialogRecord.crop_type ||
                  activeDialogRecord.acres) && (
                  <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-500/5 p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Leaf className="w-3.5 h-3.5" />
                      Grower / Farm Context
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {activeDialogRecord.farm_name && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Farm</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.farm_name}
                          </span>
                        </div>
                      )}
                      {activeDialogRecord.crop_type && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Crop</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.crop_type}
                          </span>
                        </div>
                      )}
                      {activeDialogRecord.acres && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Acreage</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.acres} acres
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Optional Apiary Context */}
                {(activeDialogRecord.apiary_name ||
                  activeDialogRecord.hive_count ||
                  activeDialogRecord.experience_years) && (
                  <div className="rounded-xl border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/50 dark:bg-amber-500/5 p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Hexagon className="w-3.5 h-3.5" />
                      Beekeeper / Apiary Context
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {activeDialogRecord.apiary_name && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Apiary</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.apiary_name}
                          </span>
                        </div>
                      )}
                      {activeDialogRecord.hive_count && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Hives</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.hive_count}
                          </span>
                        </div>
                      )}
                      {activeDialogRecord.experience_years && (
                        <div>
                          <span className="text-stone-500 dark:text-stone-400 block">Experience</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeDialogRecord.experience_years} yrs
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Full Message */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    {activeDialogRecord.topic || activeDialogRecord.subject || "Message"}
                  </p>
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-4">
                    <p className="text-sm text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-wrap break-words">
                      {activeDialogRecord.message || "No message body provided."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="p-5 pt-4 border-t border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="contact-detail-status"
                    className="text-xs font-medium text-stone-500 dark:text-stone-400"
                  >
                    Status:
                  </label>
                  <div className="relative inline-flex items-center">
                    <select
                      id="contact-detail-status"
                      value={getNormalizedStatus(activeDialogRecord)}
                      disabled={updatingId === String(activeDialogRecord.id)}
                      onChange={(e) => handleStatusChange(activeDialogRecord, e.target.value)}
                      className={cn(
                        "appearance-none h-9 pl-3 pr-8 rounded-xl text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-60",
                        getAdminStatusBadgeClass(getNormalizedStatus(activeDialogRecord))
                      )}
                    >
                      {CONTACT_STATUSES.map((st) => (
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
                      href={mailtoHref}
                      className={cn(ADMIN_PRIMARY_BTN_CLASS, "h-9 px-3.5")}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Reply via Email</span>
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
              Delete Contact Inquiry
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 pt-1">
              Permanently delete the message from{" "}
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {pendingDelete ? getSenderName(pendingDelete) : "this sender"}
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
              <span>{deleting ? "Deleting..." : "Delete Inquiry"}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
