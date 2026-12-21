import React from "react";
import {
  Building2,
  Calendar,
  Heart,
  LifeBuoy,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  MessageSquare,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatSafeDate,
  type CustomerProfileData,
  type Order,
  type SupportTicket,
  type TicketDraft,
} from "./types";

export interface ProfileViewProps {
  shopUser: {
    full_name?: string;
    email?: string;
    phone?: string;
    avatar_url?: string;
    role?: string;
  } | null;
  customerProfile: CustomerProfileData | null;
  profileDraft: CustomerProfileData;
  onProfileDraftChange: (d: CustomerProfileData) => void;
  showEditModal: boolean;
  onToggleEditModal: (open: boolean) => void;
  isSavingProfile: boolean;
  onSaveProfile: () => Promise<void>;
  paidOrdersCount: number;
  totalSpentKes: number;
  addressesCount: number;
  wishlistCount: number;
  isAuthenticated: boolean;
  onOpenSignIn: () => void;
}

export interface SupportViewProps {
  tickets: SupportTicket[];
  orders: Order[];
  showTicketModal: boolean;
  onToggleTicketModal: (open: boolean) => void;
  ticketDraft: TicketDraft;
  onTicketDraftChange: (d: TicketDraft) => void;
  isSubmittingTicket: boolean;
  onSubmitTicket: () => Promise<void>;
  onOpenCeba: (prompt?: string) => void;
}

const INPUT_CLASS =
  "w-full h-11 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all";

const TEXTAREA_CLASS =
  "w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all resize-none";

const PRIMARY_BTN_CLASS =
  "bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold rounded-xl shadow-xs transition-all active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none";

const SECONDARY_BTN_CLASS =
  "bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium rounded-xl transition-colors disabled:opacity-50 disabled:pointer-events-none";

const CATEGORY_LABELS: Record<SupportTicket["category"], string> = {
  order_status: "Order & Delivery",
  honey_quality: "Honey Quality",
  billing: "Billing & Payments",
  iot_hardware: "IoT Hardware",
  general: "General Inquiry",
};

const TICKET_STATUS_STYLES: Record<
  SupportTicket["status"],
  { label: string; className: string }
> = {
  open: {
    label: "Open",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  in_review: {
    label: "In Review",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  resolved: {
    label: "Resolved",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

function getInitials(name?: string, email?: string): string {
  const source = (name || email || "B").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  shopUser,
  customerProfile,
  profileDraft,
  onProfileDraftChange,
  showEditModal,
  onToggleEditModal,
  isSavingProfile,
  onSaveProfile,
  paidOrdersCount,
  totalSpentKes,
  addressesCount,
  wishlistCount,
  isAuthenticated,
  onOpenSignIn,
}) => {
  const displayName =
    customerProfile?.full_name || shopUser?.full_name || "BeeYield Customer";
  const displayEmail = shopUser?.email || "Not provided";
  const displayPhone = customerProfile?.phone || shopUser?.phone || "Not set";
  const locationParts = [
    customerProfile?.delivery_town,
    customerProfile?.county,
    customerProfile?.country,
  ].filter((part): part is string => Boolean(part && part.trim()));
  const locationLabel =
    locationParts.length > 0 ? locationParts.join(", ") : "Location not set";
  const affiliation =
    customerProfile?.apiary_affiliation?.trim() || "Personal Buyer";
  const roleLabel =
    shopUser?.role === "wholesale" ? "Wholesale Partner" : "Verified Buyer";

  const updateDraft = <K extends keyof CustomerProfileData>(
    key: K,
    value: CustomerProfileData[K],
  ) => {
    onProfileDraftChange({ ...profileDraft, [key]: value });
  };

  const handleProfileSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSavingProfile) return;
    void onSaveProfile();
  };

  if (!isAuthenticated) {
    return (
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl text-neutral-900 font-semibold tracking-tight">
            Account Profile
          </h2>
          <p className="text-neutral-600 text-sm">
            Manage your personal details, preferences, and order history.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center mx-auto text-beeyield-green">
            <User className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
              Sign in to access your profile
            </h3>
            <p className="text-neutral-600 text-sm">
              Sync your delivery details, saved addresses, and purchase summary across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSignIn}
            className={`${PRIMARY_BTN_CLASS} inline-flex items-center gap-2 px-5 h-10 text-sm`}
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </button>
        </div>
      </section>
    );
  }

  const stats = [
    {
      label: "Paid Orders",
      value: paidOrdersCount.toLocaleString(),
      icon: PackageCheck,
    },
    {
      label: "Total Spent",
      value: `KES ${totalSpentKes.toLocaleString()}`,
      icon: Wallet,
    },
    {
      label: "Saved Addresses",
      value: addressesCount.toLocaleString(),
      icon: MapPin,
    },
    {
      label: "Wishlist",
      value: wishlistCount.toLocaleString(),
      icon: Heart,
    },
  ];

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl text-neutral-900 font-semibold tracking-tight">
            Account Profile
          </h2>
          <p className="text-neutral-600 text-sm">
            Keep your contact and delivery details up to date.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleEditModal(true)}
          className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-4 h-10 text-sm shrink-0`}
        >
          <Pencil className="w-4 h-4" />
          <span>Edit Profile</span>
        </button>
      </div>

      {/* Main Profile Card */}
      <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-6">
        {/* Identity Header */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {shopUser?.avatar_url ? (
            <img
              src={shopUser.avatar_url}
              alt={displayName}
              className="w-16 h-16 rounded-2xl object-cover border border-neutral-200/80 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-beeyield-green font-semibold text-xl tracking-tight shrink-0">
              {getInitials(displayName, shopUser?.email)}
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg text-neutral-900 font-semibold tracking-tight truncate">
                {displayName}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                {roleLabel}
              </span>
            </div>
            <p className="text-sm text-neutral-600 truncate">{displayEmail}</p>
          </div>
        </div>

        {/* 4-Stat Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl bg-[#FAFAF8] border border-neutral-200/70 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between text-neutral-500">
                  <span className="text-xs font-medium">{stat.label}</span>
                  <Icon className="w-4 h-4 text-beeyield-green" />
                </div>
                <p className="text-lg font-semibold text-neutral-900 tracking-tight truncate">
                  {stat.value}
                </p>
              </div>
            );
          })}
        </div>

        {/* Profile Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-neutral-100">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-neutral-50 border border-neutral-200/70 flex items-center justify-center text-neutral-500 shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-neutral-500">Email Address</p>
              <p className="text-sm font-medium text-neutral-900 truncate mt-0.5">
                {displayEmail}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-neutral-50 border border-neutral-200/70 flex items-center justify-center text-neutral-500 shrink-0">
              <Phone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-neutral-500">Phone Number</p>
              <p className="text-sm font-medium text-neutral-900 truncate mt-0.5">
                {displayPhone}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-neutral-50 border border-neutral-200/70 flex items-center justify-center text-neutral-500 shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-neutral-500">Location</p>
              <p className="text-sm font-medium text-neutral-900 mt-0.5">
                {locationLabel}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-neutral-50 border border-neutral-200/70 flex items-center justify-center text-neutral-500 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-neutral-500">Affiliation</p>
              <p className="text-sm font-medium text-neutral-900 mt-0.5">
                {affiliation}
              </p>
            </div>
          </div>
        </div>

        {customerProfile?.bio && customerProfile.bio.trim() && (
          <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/70 p-4 space-y-1">
            <p className="text-xs font-medium text-neutral-500">About &amp; Notes</p>
            <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-wrap">
              {customerProfile.bio}
            </p>
          </div>
        )}
      </div>

      {/* Edit Profile Dialog */}
      <Dialog open={showEditModal} onOpenChange={onToggleEditModal}>
        <DialogContent className="bg-white border border-neutral-200/80 rounded-2xl sm:max-w-lg max-h-[88vh] overflow-y-auto p-6 text-neutral-900">
          <DialogHeader>
            <DialogTitle className="text-lg text-neutral-900 font-semibold tracking-tight">
              Edit Profile
            </DialogTitle>
            <DialogDescription className="text-sm text-neutral-500">
              Update your personal contact details and default delivery region.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleProfileSubmit} className="space-y-4 mt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-name"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Full Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  required
                  value={profileDraft.full_name}
                  onChange={(e) => updateDraft("full_name", e.target.value)}
                  placeholder="Your full name"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-phone"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Phone Number
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={profileDraft.phone}
                  onChange={(e) => updateDraft("phone", e.target.value)}
                  placeholder="+254 712 345 678"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-town"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Delivery Town
                </label>
                <input
                  id="profile-town"
                  type="text"
                  value={profileDraft.delivery_town || ""}
                  onChange={(e) => updateDraft("delivery_town", e.target.value)}
                  placeholder="e.g. Karen, Nairobi"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-county"
                  className="block text-xs font-medium text-neutral-700"
                >
                  County
                </label>
                <input
                  id="profile-county"
                  type="text"
                  value={profileDraft.county || ""}
                  onChange={(e) => updateDraft("county", e.target.value)}
                  placeholder="e.g. Nairobi"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-country"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Country
                </label>
                <input
                  id="profile-country"
                  type="text"
                  value={profileDraft.country || ""}
                  onChange={(e) => updateDraft("country", e.target.value)}
                  placeholder="Kenya"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-affiliation"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Apiary / Organization
                </label>
                <input
                  id="profile-affiliation"
                  type="text"
                  value={profileDraft.apiary_affiliation || ""}
                  onChange={(e) =>
                    updateDraft("apiary_affiliation", e.target.value)
                  }
                  placeholder="Optional business or cooperative"
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-bio"
                className="block text-xs font-medium text-neutral-700"
              >
                Notes / Bio
              </label>
              <textarea
                id="profile-bio"
                rows={3}
                value={profileDraft.bio || ""}
                onChange={(e) => updateDraft("bio", e.target.value)}
                placeholder="Preferred delivery window or dietary preferences"
                className={TEXTAREA_CLASS}
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <button
                type="button"
                onClick={() => onToggleEditModal(false)}
                disabled={isSavingProfile}
                className={`${SECONDARY_BTN_CLASS} px-4 h-10 text-sm`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingProfile || !profileDraft.full_name.trim()}
                className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-5 h-10 text-sm`}
              >
                {isSavingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save Changes</span>
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
};

export const SupportView: React.FC<SupportViewProps> = ({
  tickets,
  orders,
  showTicketModal,
  onToggleTicketModal,
  ticketDraft,
  onTicketDraftChange,
  isSubmittingTicket,
  onSubmitTicket,
  onOpenCeba,
}) => {
  const updateDraft = <K extends keyof TicketDraft>(
    key: K,
    value: TicketDraft[K],
  ) => {
    onTicketDraftChange({ ...ticketDraft, [key]: value });
  };

  const canSubmit =
    Boolean(ticketDraft.subject.trim()) && Boolean(ticketDraft.message.trim());

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit || isSubmittingTicket) return;
    void onSubmitTicket();
  };

  const orderLookup = new Map(orders.map((order) => [order.id, order]));

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl text-neutral-900 font-semibold tracking-tight">
            Help &amp; Support
          </h2>
          <p className="text-neutral-600 text-sm">
            Get instant help from CEBA AI or track open support requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenCeba()}
            className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-2 px-4 h-10 text-sm rounded-full`}
          >
            <Sparkles className="w-4 h-4 text-beeyield-green" />
            <span>Ask CEBA AI</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleTicketModal(true)}
            className={`${PRIMARY_BTN_CLASS} inline-flex items-center gap-2 px-4 h-10 text-sm`}
          >
            <Plus className="w-4 h-4" />
            <span>New Ticket</span>
          </button>
        </div>
      </div>

      {/* Subtle Quick-Assistant Banner */}
      <div className="bg-[#FAFAF8] rounded-2xl border border-neutral-200/80 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-beeyield-green shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-neutral-900">
              Need an immediate answer?
            </h3>
            <p className="text-xs text-neutral-600">
              CEBA AI can check harvest purity, guide IoT hive setup, or help track your orders right away.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            "Track my latest order",
            "Honey purity & batch details",
            "Wholesale bulk pricing",
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onOpenCeba(prompt)}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-neutral-50 border border-neutral-200 text-xs font-medium text-neutral-700 transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Tickets List */}
      {tickets.length === 0 ? (
        <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 flex items-center justify-center mx-auto text-neutral-500">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
              No support tickets yet
            </h3>
            <p className="text-neutral-600 text-sm">
              Have a question about an order, honey batch, or billing? Open a ticket and our team will respond promptly.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onToggleTicketModal(true)}
              className={`${PRIMARY_BTN_CLASS} inline-flex items-center gap-2 px-4 h-10 text-sm`}
            >
              <Plus className="w-4 h-4" />
              <span>Create Support Ticket</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCeba()}
              className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-2 px-4 h-10 text-sm`}
            >
              <Sparkles className="w-4 h-4 text-beeyield-green" />
              <span>Ask CEBA AI</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => {
            const statusMeta =
              TICKET_STATUS_STYLES[ticket.status] || TICKET_STATUS_STYLES.open;
            const categoryLabel =
              CATEGORY_LABELS[ticket.category] || "General Inquiry";
            const linkedOrder = ticket.order_id
              ? orderLookup.get(ticket.order_id)
              : undefined;

            return (
              <article
                key={ticket.id}
                className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-medium text-neutral-500">
                        {ticket.ticket_number}
                      </span>
                      <span className="text-neutral-300">·</span>
                      <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
                        <Calendar className="w-3 h-3" />
                        {formatSafeDate(ticket.created_at)}
                      </span>
                      {linkedOrder && (
                        <>
                          <span className="text-neutral-300">·</span>
                          <span className="text-xs font-medium text-neutral-600">
                            Order #{linkedOrder.order_number}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base text-neutral-900 font-semibold tracking-tight">
                      {ticket.subject}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-200/80">
                      {categoryLabel}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-wrap">
                  {ticket.message}
                </p>

                {ticket.replies && ticket.replies.length > 0 && (
                  <div className="pt-3 border-t border-neutral-100 space-y-2">
                    <p className="text-xs font-medium text-neutral-500 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Updates ({ticket.replies.length})</span>
                    </p>
                    {ticket.replies.map((reply, idx) => (
                      <div
                        key={`${ticket.id}-reply-${idx}`}
                        className="rounded-xl bg-[#FAFAF8] border border-neutral-200/70 p-3.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-neutral-800">
                            {reply.from}
                          </span>
                          <span className="text-neutral-500">
                            {formatSafeDate(reply.created_at)}
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 leading-relaxed">
                          {reply.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* New Ticket Dialog */}
      <Dialog open={showTicketModal} onOpenChange={onToggleTicketModal}>
        <DialogContent className="bg-white border border-neutral-200/80 rounded-2xl sm:max-w-lg max-h-[88vh] overflow-y-auto p-6 text-neutral-900">
          <DialogHeader>
            <DialogTitle className="text-lg text-neutral-900 font-semibold tracking-tight">
              Create Support Ticket
            </DialogTitle>
            <DialogDescription className="text-sm text-neutral-500">
              Share the details of your request and our customer care team will follow up shortly.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <label
                htmlFor="ticket-subject"
                className="block text-xs font-medium text-neutral-700"
              >
                Subject <span className="text-rose-500">*</span>
              </label>
              <input
                id="ticket-subject"
                type="text"
                required
                value={ticketDraft.subject}
                onChange={(e) => updateDraft("subject", e.target.value)}
                placeholder="Brief summary of how we can help"
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="ticket-category"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Category
                </label>
                <select
                  id="ticket-category"
                  value={ticketDraft.category}
                  onChange={(e) =>
                    updateDraft(
                      "category",
                      e.target.value as SupportTicket["category"],
                    )
                  }
                  className={INPUT_CLASS}
                >
                  <option value="order_status">Order &amp; Delivery</option>
                  <option value="honey_quality">Honey Quality &amp; Purity</option>
                  <option value="billing">Billing &amp; Payments</option>
                  <option value="iot_hardware">IoT Hive Hardware</option>
                  <option value="general">General Inquiry</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ticket-order"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Related Order (Optional)
                </label>
                <select
                  id="ticket-order"
                  value={ticketDraft.order_id}
                  onChange={(e) => updateDraft("order_id", e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">None / General</option>
                  {orders.map((order) => (
                    <option key={order.id} value={order.id}>
                      #{order.order_number} · KES{" "}
                      {(order.total_kes || order.total_amount || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ticket-message"
                className="block text-xs font-medium text-neutral-700"
              >
                Message <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="ticket-message"
                rows={4}
                required
                value={ticketDraft.message}
                onChange={(e) => updateDraft("message", e.target.value)}
                placeholder="Describe your question or issue with as much detail as possible..."
                className={TEXTAREA_CLASS}
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <button
                type="button"
                onClick={() => onToggleTicketModal(false)}
                disabled={isSubmittingTicket}
                className={`${SECONDARY_BTN_CLASS} px-4 h-10 text-sm`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit || isSubmittingTicket}
                className={`${PRIMARY_BTN_CLASS} inline-flex items-center justify-center gap-2 px-5 h-10 text-sm`}
              >
                {isSubmittingTicket && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                <span>Submit Ticket</span>
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
};
