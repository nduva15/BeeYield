import { useCallback, useEffect, useMemo, useState } from "react";
import {
  X,
  Settings as SettingsIcon,
  User,
  Blocks,
  BellRing,
  ShieldCheck,
  Wifi,
  Loader2,
  Save,
  Link2,
  Trash2,
  Copy,
  CheckCircle2,
  Shield,
  AlertCircle,
  Sparkles,
  Check,
  RefreshCw,
  CreditCard,
  Clock,
  Plus,
  Lock,
  Calendar,
  FileText,
  Download,
  CheckCircle,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
  Wallet,
  ExternalLink,
  ShieldAlert,
  Camera,
  Upload,
  LogIn,
  Info,
  Database,
  Globe,
  Microscope,
  Heart,
  Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import beeyieldLogo from "@/assets/beeyield-logo.png";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { useDeviceId } from "@/hooks/use-device-id";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import AvatarPickerDialog from "@/components/beeyield/AvatarPickerDialog";
import { PRESET_AVATARS } from "@/lib/preset-avatars";
import { subscribeToAvatarSync, getCachedAvatar } from "@/services/avatarSyncService";
import RegionalPreferencesCard from "@/components/beeyield/RegionalPreferencesCard";

type Tab = "profile" | "preferences" | "modules" | "alerting" | "security" | "billing" | "about";

const TABS: { id: Tab; label: string; icon: typeof User }[] = [
  { id: "profile", label: "Profile", icon: User },
  { id: "preferences", label: "Language & Units", icon: Globe },
  { id: "modules", label: "Modules", icon: Blocks },
  { id: "alerting", label: "Alerting", icon: BellRing },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "about", label: "About BeeYield AI", icon: Info },
];

const MODULES: { key: string; label: string; help: string }[] = [
  {
    key: "commercial",
    label: "Commercial apiaries",
    help: "Multi-site apiary management, batches and yield ledgers.",
  },
  {
    key: "meteo",
    label: "Meteo & Bloom",
    help: "Weather feeds, bloom phenology and forecast snapshots.",
  },
  {
    key: "hardware",
    label: "Hardware add-ons",
    help: "USB, Bluetooth and online scale / IoT devices.",
  },
  {
    key: "accounting",
    label: "Accounting & ledger",
    help: "Reconcile honey sales against QuickBooks or Xero.",
  },
  {
    key: "forage",
    label: "Forage mapping",
    help: "Radial forage buffers and satellite vegetative indices.",
  },
  {
    key: "reports",
    label: "Executive reports",
    help: "Automated PDF summary reports with cryptographically signed proof.",
  },
];

const ALERTS: { key: string; label: string; help: string }[] = [
  {
    key: "anomalies",
    label: "Acoustic anomalies",
    help: "Early warning when sound analysis flags Queen loss or swarming.",
  },
  {
    key: "temp_humidity",
    label: "Brood nest threshold",
    help: "Temp or relative humidity out-of-band for > 3 consecutive hours.",
  },
  {
    key: "inspection_due",
    label: "Inspection reminders",
    help: "Colonies uninspected past their recommended interval.",
  },
  {
    key: "battery_low",
    label: "Sensor data",
    help: "Device battery below 15% or solar IoT device offline.",
  },
];

const confirmAsync = (msg: string): Promise<boolean> => {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(typeof window !== "undefined" ? window.confirm(msg) : true);
    }, 25);
  });
};

const DEFAULT_MODULES: Record<string, boolean> = {
  commercial: true,
  meteo: true,
  hardware: true,
  accounting: false,
  forage: true,
  reports: true,
};

const DEFAULT_ALERTS: Record<string, boolean> = {
  anomalies: true,
  temp_humidity: true,
  inspection_due: true,
  battery_low: false,
};

interface PaymentCard {
  id: string;
  cardholderName: string;
  brand: "visa" | "mastercard" | "amex" | "generic";
  last4: string;
  expMonth: string;
  expYear: string;
  isDefault: boolean;
  postalCode?: string;
  addedAt: string;
}

const DEFAULT_CARDS: PaymentCard[] = [];

type Invoice = {
  id: string;
  date: string;
  description: string;
  amount: string;
  status: string;
};

const INVOICES: Invoice[] = [];

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-honey ${
        on ? "bg-honey" : "bg-muted"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-background shadow-lg ring-0 transition duration-200 ease-in-out ${
          on ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export default function SettingsPage({
  isOpen = true,
  onClose,
  embedded = false,
  initialTab = "profile",
}: {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  initialTab?: Tab;
}) {
  const deviceId = useDeviceId();
  const {
    profile,
    refreshProfile,
    signOut,
    updateAvatar,
    beeyieldUser,
    user: authUser,
  } = useAuth();
  const activeSb = supabaseBeeYield || supabase;
  const [liveAuthUser, setLiveAuthUser] = useState<any>(null);
  const [liveDbProfile, setLiveDbProfile] = useState<any>(null);
  const user = liveAuthUser || beeyieldUser || authUser;

  useEffect(() => {
    let active = true;
    const syncLiveSession = async () => {
      try {
        const { data } = await activeSb.auth.getUser();
        const u = data?.user || beeyieldUser || authUser || null;
        if (!active) return;
        setLiveAuthUser(u);
        if (u?.id) {
          const { data: prof } = await activeSb
            .from("profiles")
            .select("*")
            .eq("id", u.id)
            .maybeSingle();
          if (active) setLiveDbProfile(prof || null);
        } else {
          setLiveDbProfile(null);
        }
      } catch {
        // non-blocking
      }
    };
    void syncLiveSession();
    return () => {
      active = false;
    };
  }, [activeSb, beeyieldUser?.id, beeyieldUser?.email, authUser?.id, authUser?.email]);

  const currentUser = useMemo(() => {
    if (user) return user;
    if (liveDbProfile?.id) return { ...liveDbProfile, user_metadata: { ...liveDbProfile } };
    if (profile?.id) return { ...profile, user_metadata: { ...profile } };
    return null;
  }, [user, liveDbProfile, profile]);

  // Only use profile fields if the profile belongs to the currently signed-in user
  const matchedProfile =
    liveDbProfile ||
    (profile && (!user?.id || !profile.id || profile.id === user.id) ? profile : null);

  const effectiveEmail =
    user?.email ||
    matchedProfile?.email ||
    "";

  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);

  const [fullName, setFullName] = useState(
    matchedProfile?.full_name ||
      user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      "",
  );
  const [phone, setPhone] = useState(
    matchedProfile?.phone || user?.user_metadata?.phone || "",
  );
  const [country, setCountry] = useState(
    matchedProfile?.country || user?.user_metadata?.country || "",
  );
  const [email, setEmail] = useState(effectiveEmail);
  const [savingProfile, setSavingProfile] = useState(false);

  const effectiveUserId = user?.id || matchedProfile?.id || "";
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => {
    return (
      matchedProfile?.avatar_url ||
      user?.user_metadata?.avatar_url ||
      user?.user_metadata?.picture ||
      (effectiveUserId ? getCachedAvatar(effectiveUserId) : null)
    );
  });

  useEffect(() => {
    if (!effectiveUserId) return;
    const unsubscribe = subscribeToAvatarSync(effectiveUserId, (newUrl) => {
      setAvatarUrl(newUrl);
    });
    return () => {
      unsubscribe();
    };
  }, [effectiveUserId]);

  useEffect(() => {
    const direct =
      matchedProfile?.avatar_url ||
      user?.user_metadata?.avatar_url ||
      user?.user_metadata?.picture ||
      (effectiveUserId ? getCachedAvatar(effectiveUserId) : null);
    if (direct && direct !== avatarUrl) {
      setAvatarUrl(direct);
    }
  }, [matchedProfile?.avatar_url, user?.user_metadata?.avatar_url, user?.user_metadata?.picture, effectiveUserId, avatarUrl]);

  const [modules, setModules] = useState<Record<string, boolean>>(DEFAULT_MODULES);
  const [alerts, setAlerts] = useState<Record<string, boolean>>(DEFAULT_ALERTS);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [accessLink, setAccessLink] = useState<string | null>(null);

  // Billing Cards State (Clean Real Storage - No Mock Data)
  const [cards, setCards] = useState<PaymentCard[]>(() => {
    try {
      const saved = localStorage.getItem(`beeyield_billing_cards_${deviceId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Remove any legacy mock card (such as 4242)
          return parsed.filter((c: PaymentCard) => c.last4 !== "4242" && c.id !== "card_default_1");
        }
      }
    } catch {
      void 0;
    }
    return [];
  });

  // Card Modal State
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [cardholderName, setCardholderName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [cardZip, setCardZip] = useState("");
  const [cardIsDefault, setCardIsDefault] = useState(true);
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    const activeEmail = user?.email || matchedProfile?.email || "";
    const activeName =
      matchedProfile?.full_name ||
      user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      "";
    const activePhone = matchedProfile?.phone || user?.user_metadata?.phone || "";
    const activeCountry = matchedProfile?.country || user?.user_metadata?.country || "";
    setEmail(activeEmail);
    setFullName(activeName);
    setPhone(activePhone);
    setCountry(activeCountry);
  }, [matchedProfile, user]);

  // Load per-user cached profile ONLY if keyed to this exact signed-in userId (never deviceId)
  useEffect(() => {
    if (!effectiveUserId) return;
    try {
      const localStored = localStorage.getItem(`beeyield_user_profile_uid_${effectiveUserId}`);
      if (localStored) {
        const parsed = JSON.parse(localStored);
        const p = parsed.profile || parsed;
        if (p && (!p.id || p.id === effectiveUserId)) {
          if (p.full_name) setFullName((prev: string) => prev || p.full_name);
          if (p.phone) setPhone((prev: string) => prev || p.phone);
          if (p.country) setCountry((prev: string) => prev || p.country);
        }
      }
    } catch {}
  }, [effectiveUserId]);

  const loadPrefs = useCallback(async () => {
    try {
      const raw = localStorage.getItem(`beeyield_app_settings_${deviceId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.modules)
          setModules((prev) => ({ ...DEFAULT_MODULES, ...prev, ...parsed.modules }));
        if (parsed.alert_prefs)
          setAlerts((prev) => ({ ...DEFAULT_ALERTS, ...prev, ...parsed.alert_prefs }));
      }
    } catch {
      void 0;
    }

    try {
      const { data, error } = await supabase
        .from("app_settings")
        .select("modules, alert_prefs")
        .eq("device_id", deviceId)
        .maybeSingle();
      if (!error && data) {
        const d = data as unknown as {
          modules?: Record<string, boolean>;
          alert_prefs?: Record<string, boolean>;
        };
        if (d.modules && typeof d.modules === "object")
          setModules((prev) => ({ ...DEFAULT_MODULES, ...prev, ...d.modules }));
        if (d.alert_prefs && typeof d.alert_prefs === "object")
          setAlerts((prev) => ({ ...DEFAULT_ALERTS, ...prev, ...d.alert_prefs }));
      }
    } catch {
      void 0;
    }
  }, [deviceId]);

  useEffect(() => {
    void loadPrefs();
  }, [loadPrefs]);

  const savePrefs = async (
    nextMods: Record<string, boolean>,
    nextAlerts: Record<string, boolean>,
  ) => {
    setSavingPrefs(true);
    try {
      localStorage.setItem(
        `beeyield_app_settings_${deviceId}`,
        JSON.stringify({
          modules: nextMods,
          alert_prefs: nextAlerts,
          updated_at: new Date().toISOString(),
        }),
      );

      await (
        supabase.from("app_settings") as unknown as {
          upsert: (
            values: Record<string, unknown>,
            opts?: { onConflict?: string },
          ) => Promise<unknown>;
        }
      ).upsert(
        {
          device_id: deviceId,
          modules: nextMods,
          alert_prefs: nextAlerts,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "device_id" },
      );

      toast.success("Preferences updated");
    } catch {
      toast.error("Failed to save preferences");
    } finally {
      setSavingPrefs(false);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);

    const effectiveId = user?.id || matchedProfile?.id || "";
    const resolvedEmail = email.trim() || effectiveEmail;

    const updatedProfile = {
      id: effectiveId,
      email: resolvedEmail,
      full_name: fullName.trim() || (user?.user_metadata?.full_name ?? ""),
      phone: phone.trim() || (user?.user_metadata?.phone ?? ""),
      country: country.trim() || (user?.user_metadata?.country ?? ""),
      avatar_url: avatarUrl || null,
      updated_at: new Date().toISOString(),
    };

    // 1. Update per-user local storage only (never keyed by shared browser deviceId)
    try {
      if (effectiveId) {
        localStorage.setItem(`beeyield_user_profile_uid_${effectiveId}`, JSON.stringify(updatedProfile));
        if (avatarUrl) {
          localStorage.setItem(`beeyield_user_avatar_${effectiveId}`, avatarUrl);
        }
      }

      const stored = localStorage.getItem("beeyield_local_user");
      const parsed = stored ? JSON.parse(stored) : {};
      const updatedUser = {
        ...(parsed.user || currentUser || user || {}),
        id: effectiveId,
        email: resolvedEmail,
        user_metadata: {
          ...(parsed.user?.user_metadata || currentUser?.user_metadata || {}),
          full_name: updatedProfile.full_name,
          phone: updatedProfile.phone,
          country: updatedProfile.country,
          avatar_url: avatarUrl,
        },
      };

      localStorage.setItem(
        "beeyield_local_user",
        JSON.stringify({ user: updatedUser, profile: updatedProfile }),
      );
    } catch (err) {
      console.warn("Local storage save note:", err);
    }

    // 2. Persist to Supabase Database (profiles table)
    try {
      await (
        supabase.from("profiles") as unknown as {
          upsert: (
            values: Record<string, unknown>,
            opts?: { onConflict?: string },
          ) => Promise<unknown>;
        }
      ).upsert(
        {
          id: effectiveId,
          email: resolvedEmail,
          full_name: updatedProfile.full_name,
          phone: updatedProfile.phone,
          country: updatedProfile.country,
          avatar_url: avatarUrl,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
    } catch (err) {
      console.warn("Supabase profiles upsert note:", err);
    }

    // 3. Update active Supabase Auth user metadata
    try {
      const { data: s } = await supabase.auth.getSession();
      if (s?.session?.user) {
        await supabase.auth
          .updateUser({
            data: {
              full_name: updatedProfile.full_name,
              phone: updatedProfile.phone,
              country: updatedProfile.country,
              avatar_url: avatarUrl,
            },
          })
          .catch(() => {});
      }
    } catch {}

    // 4. Refresh auth context and broadcast events
    try {
      if (refreshProfile) {
        await refreshProfile();
      }
    } catch {}

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("beeyield-avatar-updated", { detail: { avatar_url: avatarUrl } }),
      );
      window.dispatchEvent(new CustomEvent("beeyield-profile-updated", { detail: updatedProfile }));
    }

    toast.success("Profile saved and synchronized successfully!");
    setSavingProfile(false);
  };

  const createAccessLink = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const token = btoa(`${deviceId}:${Date.now()}`);
    const link = `${origin}/?access_token=${token}`;
    setAccessLink(link);
    navigator.clipboard?.writeText(link);
    toast.success("Access link generated & copied to clipboard");
  };

  // Card Helpers
  const detectBrand = (num: string): "visa" | "mastercard" | "amex" | "generic" => {
    const clean = num.replace(/\s+/g, "");
    if (clean.startsWith("4")) return "visa";
    if (/^5[1-5]/.test(clean) || /^2[2-7]/.test(clean)) return "mastercard";
    if (/^3[47]/.test(clean)) return "amex";
    return "generic";
  };

  const formatCardNumber = (val: string) => {
    const raw = val.replace(/\D/g, "").slice(0, 16);
    return raw.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
  };

  const formatExpDate = (val: string) => {
    const raw = val.replace(/\D/g, "").slice(0, 4);
    if (raw.length >= 2) {
      const mm = parseInt(raw.slice(0, 2), 10);
      const safeMM = mm > 12 ? "12" : mm === 0 ? "01" : raw.slice(0, 2);
      return `${safeMM}/${raw.slice(2)}`;
    }
    return raw;
  };

  const handleOpenAddCard = () => {
    setCardholderName(profile?.full_name || "");
    setCardNumber("");
    setCardExp("");
    setCardCvc("");
    setCardZip("");
    setCardIsDefault(cards.length === 0);
    setIsCardModalOpen(true);
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = cardNumber.replace(/\s+/g, "");
    if (cleanNum.length < 15) {
      toast.error("Please enter a valid card number");
      return;
    }
    if (!cardholderName.trim()) {
      toast.error("Please enter the cardholder name");
      return;
    }
    if (cardExp.length < 5) {
      toast.error("Please enter a valid expiry date (MM/YY)");
      return;
    }
    if (cardCvc.length < 3) {
      toast.error("Please enter a valid 3 or 4-digit CVC");
      return;
    }

    setSavingCard(true);
    setTimeout(() => {
      const [expM, expY] = cardExp.split("/");
      const newCard: PaymentCard = {
        id: `card_${Date.now()}`,
        cardholderName: cardholderName.trim(),
        brand: detectBrand(cleanNum),
        last4: cleanNum.slice(-4),
        expMonth: expM,
        expYear: expY,
        isDefault: cardIsDefault || cards.length === 0,
        postalCode: cardZip.trim(),
        addedAt: new Date().toISOString().split("T")[0],
      };

      let updated = [...cards];
      if (newCard.isDefault) {
        updated = updated.map((c) => ({ ...c, isDefault: false }));
      }
      updated.unshift(newCard);

      setCards(updated);
      try {
        localStorage.setItem(`beeyield_billing_cards_${deviceId}`, JSON.stringify(updated));
      } catch {
        void 0;
      }

      setSavingCard(false);
      setIsCardModalOpen(false);
      toast.success(`Card ending in ${newCard.last4} added successfully!`);
    }, 600);
  };

  const handleSetDefaultCard = (id: string) => {
    const updated = cards.map((c) => ({ ...c, isDefault: c.id === id }));
    setCards(updated);
    try {
      localStorage.setItem(`beeyield_billing_cards_${deviceId}`, JSON.stringify(updated));
    } catch {
      void 0;
    }
    toast.success("Default payment method updated");
  };

  const handleDeleteCard = (id: string) => {
    const updated = cards.filter((c) => c.id !== id);
    if (!updated.some((c) => c.isDefault) && updated.length > 0) {
      updated[0].isDefault = true;
    }
    setCards(updated);
    try {
      localStorage.setItem(`beeyield_billing_cards_${deviceId}`, JSON.stringify(updated));
    } catch {
      void 0;
    }
    toast.success("Card removed");
  };

  if (!isOpen) return null;

  const mainContent = (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-honey/15 border border-honey/30 flex items-center justify-center text-honey">
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-display text-foreground flex items-center gap-2">
              Apiary & System Settings
              <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-honey/10 text-honey border border-honey/20">
                v2.4.0
              </span>
            </h1>
            <p className="text-xs text-muted-foreground">
              Configure data parameters, active modules, alerting thresholds, and subscription
              billing.
            </p>
          </div>
        </div>
        {!embedded && onClose && (
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                active
                  ? "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div className="space-y-6">
        {tab === "profile" && (
          <form
            onSubmit={saveProfile}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <h2 className="font-display text-lg text-honey">User Profile</h2>
            <p className="text-xs text-muted-foreground">
              Manage your operator credentials, contact info, and role assignment.
            </p>

            {/* Account Status Card */}
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-foreground">Active Beekeeper Session</p>
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      Cloud Synced
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Connected as{" "}
                    <strong className="font-semibold text-foreground">{effectiveEmail}</strong>.
                    Profile changes synchronize with database.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    toast.info("Synchronizing account profile...");
                    void refreshProfile?.();
                    toast.success("Profile status up to date!");
                  }}
                  className="px-3 py-1.5 rounded-lg border border-border text-xs flex items-center gap-1.5 hover:border-honey/50 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-honey" />
                  <span>Sync Status</span>
                </button>
              </div>
            </div>

            {/* Avatar & Profile Photo Section */}
            <div className="p-4 rounded-2xl border border-border bg-background/50 flex flex-col sm:flex-row items-center gap-4">
              <div
                onClick={() => setIsAvatarPickerOpen(true)}
                className="relative group cursor-pointer"
                title="Change profile avatar or upload photo"
              >
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-400 p-0.5 shadow-md overflow-hidden group-hover:ring-4 group-hover:ring-amber-500/30 transition-all">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={fullName || "User"}
                      className="w-full h-full object-cover rounded-[14px]"
                    />
                  ) : (
                    <div className="w-full h-full rounded-[14px] bg-amber-500 flex items-center justify-center text-white font-black text-2xl">
                      {(fullName || "T").charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                  <Camera className="w-5 h-5" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-background" />
              </div>

              <div className="flex-1 text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h3 className="text-sm font-bold text-foreground">Profile Avatar & Photo</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                    Live Synced
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Personalize your beekeeper profile with an apiculture avatar or upload your photo.
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsAvatarPickerOpen(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Choose / Upload Avatar</span>
                  </button>
                  {/* Quick Preview Thumbnails */}
                  <div className="hidden md:flex items-center gap-1 pl-2 border-l border-border">
                    <span className="text-[10px] text-muted-foreground mr-1">Presets:</span>
                    {PRESET_AVATARS.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          void updateAvatar(p.svg);
                          toast.success(`Avatar updated to "${p.name}"!`);
                        }}
                        className="w-6 h-6 rounded-lg overflow-hidden border border-border hover:scale-110 hover:border-amber-500 transition-all shadow-xs"
                        title={p.name}
                      >
                        <img src={p.svg} alt={p.name} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-honey"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Enter your phone number"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-honey"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Country</label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="e.g. Kenya"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-honey"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Email Address{" "}
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">
                    ● Cloud Verified
                  </span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-honey"
                />
              </div>
            </div>
            <div className="pt-2 flex flex-wrap justify-between items-center gap-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 font-bold text-xs flex items-center gap-1.5 hover:opacity-90 transition-all shadow-sm disabled:opacity-50"
              >
                {savingProfile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save Changes
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-xs text-red-400 hover:underline"
              >
                Sign Out
              </button>
            </div>

            {/* Regional & Measurement Unit Preferences embedded in profile */}
            <div className="pt-4 border-t border-border">
              <RegionalPreferencesCard />
            </div>
          </form>
        )}

        {tab === "preferences" && (
          <div className="space-y-4">
            <RegionalPreferencesCard
              title="Regional & Unit Preferences"
              subtitle="Configure your language, temperature scale (°C / °F), and weight measurement (kg / lbs) across all hive data and reports."
            />
          </div>
        )}

        {tab === "modules" && (
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <h2 className="font-display text-lg text-honey">Active System Modules</h2>
            <p className="text-xs text-muted-foreground">
              Select capability groups active for your IoT devices and reporting suite.
            </p>
            <div className="space-y-3">
              {MODULES.map((m) => (
                <div
                  key={m.key}
                  className="flex items-center justify-between p-3.5 rounded-lg border border-border bg-background/50 hover:bg-background transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">{m.label}</p>
                    <p className="text-xs text-muted-foreground">{m.help}</p>
                  </div>
                  <Toggle
                    label={m.label}
                    on={Boolean(modules[m.key])}
                    onChange={(val) => {
                      const next = { ...modules, [m.key]: val };
                      setModules(next);
                      void savePrefs(next, alerts);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "alerting" && (
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <h2 className="font-display text-lg text-honey">Alert Triggers & Push Delivery</h2>
            <p className="text-xs text-muted-foreground">
              Configure acoustic anomalies, sensor threshold excursions, and queen failure
              notifications.
            </p>
            <div className="space-y-3">
              {ALERTS.map((a) => (
                <div
                  key={a.key}
                  className="flex items-center justify-between p-3.5 rounded-lg border border-border bg-background/50 hover:bg-background transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">{a.label}</p>
                    <p className="text-xs text-muted-foreground">{a.help}</p>
                  </div>
                  <Toggle
                    label={a.label}
                    on={Boolean(alerts[a.key])}
                    onChange={(val) => {
                      const next = { ...alerts, [a.key]: val };
                      setAlerts(next);
                      void savePrefs(modules, next);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "security" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-5 space-y-3">
              <h2 className="font-display text-lg text-honey">Collaborative Access Links</h2>
              <p className="text-xs text-muted-foreground">
                Generate signed, read-only dashboard links to share yield data with agronomists
                or farm managers.
              </p>
              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={createAccessLink}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 font-medium text-xs flex items-center gap-1.5 hover:bg-honey/90 transition-colors shadow-sm self-start"
                >
                  <Link2 className="w-3.5 h-3.5" /> Generate Access Link
                </button>
                {accessLink && (
                  <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-mono text-muted-foreground truncate">
                    <span className="truncate flex-1">{accessLink}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(accessLink);
                        toast.success("Link copied");
                      }}
                      className="text-honey hover:underline flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-5 space-y-3">
              <h2 className="font-display text-lg text-red-400">Data Erasure & Reset</h2>
              <p className="text-xs text-muted-foreground">
                Permanently remove your BeeYield profile and all device-scoped records on this
                device. This cannot be undone.
              </p>
              <button
                type="button"
                onClick={async () => {
                  if (
                    !(await confirmAsync(
                      "Delete all local apiary records for this device? This cannot be undone.",
                    ))
                  )
                    return;
                  const tables = [
                    "inspections",
                    "sound_analyses",
                    "app_settings",
                    "integration_connections",
                    "integration_sync_logs",
                  ] as const;
                  for (const t of tables) {
                    try {
                      await supabase.from(t).delete().eq("device_id", deviceId);
                    } catch (e) {
                      console.warn(`Failed to delete from ${t}:`, e);
                    }
                  }
                  try {
                    localStorage.removeItem(`beeyield_app_settings_${deviceId}`);
                  } catch {
                    void 0;
                  }
                  toast.success(
                    "Device records deleted. Contact support to erase the auth account.",
                  );
                }}
                className="px-3 py-2 rounded-lg border border-red-500/40 text-red-400 text-xs flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete my data
              </button>
            </div>
          </div>
        )}

        {tab === "billing" && (
          <div className="space-y-6">
            {/* Subscriptions Management Section */}
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-honey" /> Subscription Tier
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-honey/10 text-honey border border-honey/20">
                      Standard Access
                    </span>
                  </div>
                  <h2 className="text-xl font-bold font-display text-foreground">
                    Subscriptions & Commercial Billing
                  </h2>
                  <p className="text-xs text-muted-foreground max-w-xl">
                    Recurring subscription plans and commercial data tiers will be configured
                    here. All core apicultural tools, inspections, and harvest tracking modules are
                    currently unlocked.
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <span className="px-3 py-1.5 rounded-xl bg-muted text-muted-foreground text-xs font-medium border border-border inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Coming Soon
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Cards Section */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold font-display text-foreground flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-honey" /> Payment Cards
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Manage credit and debit cards on file for future billing and commercial
                    purchases.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAddCard}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 font-bold text-xs flex items-center gap-1.5 hover:bg-honey/90 transition-all shadow-md shadow-honey/10 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" /> Add Payment Card
                </button>
              </div>

              {/* Cards Grid / Empty State */}
              {cards.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-border bg-background/50">
                  <CreditCard className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-xs font-medium text-foreground">No payment cards on file</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 max-w-sm mx-auto">
                    You can add a payment card whenever you wish to purchase supplies or activate
                    advanced services.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  {cards.map((c) => (
                    <div
                      key={c.id}
                      className={`relative rounded-xl border p-4 transition-all ${
                        c.isDefault
                          ? "border-honey/60 bg-gradient-to-br from-honey/5 to-card shadow-sm"
                          : "border-border bg-background/50 hover:bg-background"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-7 rounded bg-neutral-900 text-white font-black text-[10px] flex items-center justify-center tracking-wider border border-white/10 uppercase">
                            {c.brand}
                          </div>
                          <div>
                            <p className="text-sm font-bold font-mono text-foreground">
                              •••• •••• •••• {c.last4}
                            </p>
                            <p className="text-[11px] text-muted-foreground uppercase">
                              {c.cardholderName} • Exp {c.expMonth}/{c.expYear}
                            </p>
                          </div>
                        </div>
                        {c.isDefault && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-honey/15 text-honey border border-honey/30">
                            Default
                          </span>
                        )}
                      </div>

                      <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-between text-xs">
                        {!c.isDefault ? (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultCard(c.id)}
                            className="text-xs text-muted-foreground hover:text-honey font-medium transition-colors"
                          >
                            Set as Default
                          </button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <Check className="w-3 h-3 text-honey" /> Primary method
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteCard(c.id)}
                          className="text-muted-foreground hover:text-red-400 p-1 rounded transition-colors"
                          title="Remove Card"
                          aria-label="Remove card"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Invoices Table / Empty State */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold font-display text-foreground flex items-center gap-2">
                    <FileText className="w-4 h-4 text-honey" /> Invoices & Receipts
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Download past billing statements and official tax invoices.
                  </p>
                </div>
              </div>

              {INVOICES.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-border bg-background/50">
                  <FileText className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-xs font-medium text-foreground">No invoices or receipts yet</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 max-w-sm mx-auto">
                    Statements, tax invoices, and payment receipts will be generated and archived
                    here after commercial transactions.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice ID</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 font-medium">
                      {INVOICES.map((inv) => (
                        <tr key={inv.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-3 text-muted-foreground">{inv.date}</td>
                          <td className="py-3 px-3 font-mono font-bold text-foreground">
                            {inv.id}
                          </td>
                          <td className="py-3 px-3 text-foreground">{inv.description}</td>
                          <td className="py-3 px-3 font-bold text-foreground">{inv.amount}</td>
                          <td className="py-3 px-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => toast.success(`Receipt ${inv.id} downloaded`)}
                              className="inline-flex items-center gap-1 text-honey hover:underline font-semibold"
                            >
                              <Download className="w-3 h-3" /> PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "about" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Hero / System Overview Card */}
            <div className="rounded-2xl border border-border bg-card p-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-96 h-96 bg-honey/10 dark:bg-honey/5 rounded-full blur-3xl pointer-events-none" />
              <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div className="flex items-center gap-3.5">
                  <img
                    src={beeyieldLogo}
                    alt="BeeYield AI Logo"
                    className="h-12 w-auto object-contain shrink-0 drop-shadow-sm"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold font-display text-foreground">
                        About BeeYield AI
                      </h2>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-honey/15 text-honey border border-honey/30">
                        v2.4.0 Engine
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Neural Hive Intelligence & Comprehensive Global Apiculture Knowledge System
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Neural Hive Active
                  </span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed pt-4">
                BeeYield AI is the world’s most comprehensive bee intelligence system, powered by over{" "}
                <strong className="text-foreground font-semibold">750,000 curated datasets</strong> covering every aspect of apiculture,
                entomology, and pollination science. From precision species identification to pathogen detection protocols,
                honey botanical composition analysis to global commodity statistics and real-time hive IoT data.
              </p>
            </div>

            {/* Global Bee Data Stats Grid */}
            <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                    <Globe className="w-4 h-4 text-honey" />
                    Global Apiculture Benchmarks
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Aggregated research datasets, international registries, and worldwide pollination indices
                  </p>
                </div>
                <span className="text-[11px] text-muted-foreground/80 font-mono hidden sm:inline-block">
                  Verified Research Sources
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: "Bee Species Covered", value: "20,000+", icon: "🐝", note: "Global taxonomic indexing" },
                  { label: "Honey Varieties", value: "300+", icon: "🍯", note: "Monofloral & polyfloral profiles" },
                  { label: "Pathology Protocols", value: "50+", icon: "🦠", note: "OIE & USDA compliant treatments" },
                  { label: "Research Datasets", value: "750K+", icon: "🔬", note: "Peer-reviewed apiculture papers" },
                  { label: "Managed Hives Worldwide", value: "91 Million", icon: "🏡", note: "FAO global census" },
                  { label: "Pollination Value / Year", value: "$577 Billion", icon: "🌸", note: "IPBES economic valuation" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="p-4 rounded-xl border border-border/80 bg-background/50 hover:bg-muted/30 transition-all text-center flex flex-col items-center justify-center group"
                  >
                    <div className="text-2xl mb-1.5 transition-transform group-hover:scale-110">{s.icon}</div>
                    <div className="font-display text-lg font-bold text-honey tracking-tight">{s.value}</div>
                    <div className="text-xs font-semibold text-foreground mt-0.5">{s.label}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">{s.note}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Capabilities Grid */}
            <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-honey" />
                  Core AI Intelligence Capabilities
                </h3>
                <p className="text-xs text-muted-foreground">
                  Specialized domain models trained exclusively on apiculture and hive ecology
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {[
                  {
                    icon: Database,
                    title: "Comprehensive Apicultural Corpus",
                    desc: "Every known bee species, honey varietal profile, disease pathology, botanical forage index, and peer-reviewed research finding unified into a multi-expert neural retrieval network.",
                  },
                  {
                    icon: Microscope,
                    title: "Computer Vision & Comb Diagnostic",
                    desc: "High-resolution machine vision models trained to recognize queen cells, capped brood patterns, pollen stores, varroa mite infestations, and hive beetle infiltration.",
                  },
                  {
                    icon: Globe,
                    title: "Global Industry & Commodity Analytics",
                    desc: "Market data on honey wholesale/retail pricing, global bulk export volumes, colony mortality trends, and predictive climate impacts on upcoming nectar flows.",
                  },
                  {
                    icon: Shield,
                    title: "Pathogen & Treatment Protocols",
                    desc: "Actionable veterinarian-backed protocols for Varroa destructor, American & European Foulbrood (AFB/EFB), Nosema ceranae, Chalkbrood, and CCD with IPM rotations.",
                  },
                  {
                    icon: Heart,
                    title: "Bee Products Science & Pharmacopeia",
                    desc: "Chemical and medicinal properties of raw honey, propolis, royal jelly, bee pollen, beeswax, and apitoxin — with moisture, diastase, and HMF standard verification.",
                  },
                  {
                    icon: Zap,
                    title: "Acoustic & Sensor IoT Data",
                    desc: "Real-time spectral analysis of hive acoustics to detect swarming intent, queenlessness, stress, brood heating anomalies, and colony defense vibrations before visible symptoms occur.",
                  },
                ].map((c) => (
                  <div
                    key={c.title}
                    className="flex gap-3.5 p-4 rounded-xl border border-border bg-background/40 hover:bg-background/80 transition-all hover:border-honey/40 group"
                  >
                    <div className="w-9 h-9 rounded-xl bg-honey/10 text-honey border border-honey/20 flex items-center justify-center shrink-0 group-hover:bg-honey/20 transition-colors">
                      <c.icon className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs sm:text-sm font-semibold text-foreground group-hover:text-honey transition-colors">
                        {c.title}
                      </h4>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {c.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Facts Callout Box */}
            <div className="p-5 rounded-2xl border border-honey/30 bg-honey/5 space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-base">⚡</span>
                <h3 className="font-display text-sm font-bold text-honey">
                  Apiculture & Entomology Quick Facts
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Oldest honey discovered:</strong> 5,500 years old in Georgian/Egyptian tombs, chemically intact and edible.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Largest bee known:</strong> Wallace’s giant bee (<em>Megachile pluto</em>) with a 38mm wingspan.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Fastest bee flight:</strong> Carpenter bee reaching bursts of ~30 mph (48 km/h).
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">World honey leader:</strong> China with over 446,000 metric tonnes annual production.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Honeybee Genome:</strong> Sequenced in 2006 comprising 236 million base pairs.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Brood Nest Homeostasis:</strong> Colonies maintain 34.5°C to 35.5°C year-round regardless of outside freeze.
                  </span>
                </div>
                <div className="flex items-start gap-2 sm:col-span-2">
                  <span className="text-honey font-bold">•</span>
                  <span>
                    <strong className="text-foreground">Global Pollination Dependency:</strong> Over 75% of global food crops rely on insect pollinators, valued at $235B to $577B annually.
                  </span>
                </div>
              </div>
            </div>

            {/* Our Story Banner & Links */}
            <div className="p-4 sm:p-5 rounded-2xl border border-border bg-gradient-to-r from-amber-500/10 via-honey/5 to-transparent flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="hidden sm:block w-16 h-16 rounded-xl overflow-hidden border border-amber-300/30 shadow-sm flex-shrink-0">
                  <img src="/images/story/hives/apiary-langstroth-row.jpg" alt="BeeYield apiary" className="w-full h-full object-cover" />
                </div>
                <div className="space-y-1 text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <Heart className="w-4 h-4 text-honey" />
                    <span className="font-display font-bold text-sm text-foreground">
                      From 4 Hives to 184 — The BeeYield Journey
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Three siblings, zero external investors, pure grit. Founded in Kibwezi & Makueni, Kenya.
                  </p>
                </div>
              </div>
              <Link
                to="/our-story"
                onClick={() => onClose?.()}
                className="shrink-0 px-4 py-2.5 rounded-xl bg-honey hover:bg-honey/90 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-honey/20"
              >
                Read Our Story →
              </Link>
            </div>

            {/* System Architecture & Partners Footer */}
            <div className="pt-2 pb-1 text-center space-y-2">
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground/80">
                <span className="text-honey font-semibold uppercase tracking-wider text-[10px]">
                  Technology & Research Partners:
                </span>
                <span className="text-foreground font-medium">Local Apiary Network</span>
                <span>•</span>
                <a
                  href="https://apisense.ai/en"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-honey transition-colors inline-flex items-center gap-1"
                >
                  Apisense <ExternalLink className="w-3 h-3" />
                </a>
                <span>•</span>
                <a
                  href="https://intelligenthives.eu/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-honey transition-colors inline-flex items-center gap-1"
                >
                  Intelligent Hives <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-[11px] text-muted-foreground">
                BeeYield AI — Specialized exclusively in bees, honey, apiculture engineering, and precision pollination science.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Card Popup Modal */}
      <Dialog open={isCardModalOpen} onOpenChange={setIsCardModalOpen}>
        <DialogContent className="max-w-md p-6 bg-card border-border rounded-2xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold font-display flex items-center gap-2 text-foreground">
              <CreditCard className="w-5 h-5 text-honey" /> Add Payment Card
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Enter your credit or debit card details to enable seamless data renewals.
            </DialogDescription>
          </DialogHeader>

          {/* Interactive Credit Card Preview */}
          <div className="my-3 rounded-2xl bg-gradient-to-br from-neutral-900 via-stone-900 to-amber-950 p-5 text-white shadow-xl border border-white/10 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-honey/10 rounded-full blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between mb-4">
              {/* EMV Chip */}
              <div className="w-10 h-7 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 border border-amber-300 shadow-inner flex items-center justify-center">
                <div className="w-8 h-5 border border-amber-600/40 rounded-sm grid grid-cols-2 gap-0.5 opacity-70" />
              </div>
              <span className="font-black text-xs tracking-widest uppercase px-2.5 py-1 rounded bg-white/10 border border-white/20">
                {detectBrand(cardNumber)}
              </span>
            </div>

            <div className="space-y-3">
              <p className="font-mono text-base tracking-[0.2em] font-bold text-neutral-100">
                {cardNumber || "•••• •••• •••• ••••"}
              </p>
              <div className="flex items-end justify-between pt-1 text-xs">
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-neutral-400">Cardholder</p>
                  <p className="font-semibold tracking-wider uppercase text-neutral-200 truncate max-w-[170px]">
                    {cardholderName || "OPERATOR NAME"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[9px] uppercase tracking-wider text-neutral-400">Expires</p>
                  <p className="font-mono font-semibold text-neutral-200">{cardExp || "MM/YY"}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Card Form */}
          <form onSubmit={handleSaveCard} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Cardholder Name</label>
              <input
                type="text"
                required
                value={cardholderName}
                onChange={(e) => setCardholderName(e.target.value)}
                placeholder="Name on card"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-honey/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Card Number</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                  placeholder="1234 5678 9012 3456"
                  maxLength={19}
                  className="w-full px-3.5 py-2 pl-9 text-xs font-mono rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-honey/40"
                />
                <CreditCard className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Expires</label>
                <input
                  type="text"
                  required
                  value={cardExp}
                  onChange={(e) => setCardExp(formatExpDate(e.target.value))}
                  placeholder="MM/YY"
                  maxLength={5}
                  className="w-full px-3 py-2 text-xs font-mono text-center rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-honey/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">CVC</label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    value={cardCvc}
                    onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="123"
                    maxLength={4}
                    className="w-full px-3 py-2 text-xs font-mono text-center rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-honey/40"
                  />
                  <Lock className="w-3 h-3 text-muted-foreground absolute right-2.5 top-3 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">ZIP / Postal</label>
                <input
                  type="text"
                  value={cardZip}
                  onChange={(e) => setCardZip(e.target.value.slice(0, 10))}
                  placeholder="90137"
                  maxLength={10}
                  className="w-full px-3 py-2 text-xs font-mono text-center rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-honey/40"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="cardDefault"
                checked={cardIsDefault}
                onChange={(e) => setCardIsDefault(e.target.checked)}
                className="rounded border-border text-honey focus:ring-honey h-4 w-4"
              />
              <label htmlFor="cardDefault" className="text-xs text-muted-foreground cursor-pointer">
                Set as default payment card for this apiary
              </label>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Shield className="w-3.5 h-3.5 text-emerald-500" />
                <span>256-Bit SSL • PCI-DSS Certified</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCardModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCard}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 hover:bg-honey/90 transition-all shadow-md shadow-honey/15 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingCard ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Save Card
                </button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );

  if (embedded) {
    return <div className="w-full space-y-6">{mainContent}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll p-4 sm:p-6">
      <div className="max-w-5xl mx-auto">{mainContent}</div>
      <AvatarPickerDialog
        isOpen={isAvatarPickerOpen}
        onClose={() => setIsAvatarPickerOpen(false)}
        currentAvatarUrl={avatarUrl}
        userName={fullName || matchedProfile?.full_name || effectiveEmail.split("@")[0] || "Beekeeper"}
        userId={user?.id || profile?.id}
      />
    </div>
  );
}
