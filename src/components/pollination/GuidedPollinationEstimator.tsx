import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Cpu,
  FileDown,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Sprout,
  Users,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  CROP_ESTIMATOR_PROFILES,
  COUNTY_LOGISTICS_PROFILES,
  calculateOrchardBloomPlan,
  resolveCountyProfile,
  resolveCropProfileKey,
  type BloomTimingOption,
  type MonitoringTier,
  type OrchardBloomPlanResult,
} from "@/data/pollinationEstimatorConfig";
import { downloadOrchardBloomPlanPdf } from "@/lib/bloom-plan-pdf";
import { submitPollinationRequest } from "@/services/contactService";
import {
  trackBloomPlanPdfDownload,
  trackCtaClick,
  trackEstimatorCalculated,
  trackEstimatorViewed,
  trackLead,
  trackPhoneClick,
  trackStep1Complete,
  trackWhatsAppClick,
} from "@/lib/analytics";
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_TEXTAREA_CLASS,
} from "@/components/forms/UnifiedFormPrimitives";

export interface GuidedPollinationEstimatorProps {
  mode?: "full" | "compact";
  defaultCropSlug?: string;
  defaultCountySlug?: string;
  entrySource?: string;
}

type SubmittedSnapshot = {
  referenceId: string;
  plan: OrchardBloomPlanResult;
  growerName: string;
  phone: string;
  email?: string;
  farmName?: string;
  queuedOffline: boolean;
};

const POPULAR_CHIPS = CROP_ESTIMATOR_PROFILES.filter((c) => c.popular);
const ACRE_PRESETS = [5, 15, 30, 50];
const SNAPSHOT_STORAGE_KEY = "beeyield_pollination_plan_snapshot_v1";

export const GuidedPollinationEstimator: React.FC<GuidedPollinationEstimatorProps> = ({
  mode = "full",
  defaultCropSlug,
  defaultCountySlug,
  entrySource = "pollination_request_page",
}) => {
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  const initialCrop = useMemo(() => {
    const qCrop = searchParams.get("crop") || defaultCropSlug || "";
    return resolveCropProfileKey(qCrop) || "mango";
  }, [searchParams, defaultCropSlug]);

  const initialCountyState = useMemo(() => {
    const qCounty = searchParams.get("county") || defaultCountySlug || "";
    if (!qCounty) return { countySlug: "makueni", customLocation: "" };
    const matched = resolveCountyProfile(qCounty);
    if (matched) return { countySlug: matched.slug, customLocation: "" };
    return { countySlug: "other", customLocation: qCounty.replace(/-/g, " ") };
  }, [searchParams, defaultCountySlug]);

  const initialAcres = useMemo(() => {
    const raw = Number(searchParams.get("acres"));
    if (Number.isFinite(raw) && raw > 0 && raw <= 5000) return String(raw);
    return "10";
  }, [searchParams]);

  const [step, setStep] = useState<1 | 2 | 3>(() =>
    mode === "full" && searchParams.get("step") === "2" ? 2 : 1
  );
  const [cropKey, setCropKey] = useState<string>(initialCrop);
  const [acresInput, setAcresInput] = useState<string>(initialAcres);
  const [denseOrchard, setDenseOrchard] = useState<boolean>(true);
  const [countySlug, setCountySlug] = useState<string>(initialCountyState.countySlug);
  const [customLocation, setCustomLocation] = useState<string>(initialCountyState.customLocation);
  const [bloomTiming, setBloomTiming] = useState<BloomTimingOption>(() => {
    const b = searchParams.get("bloom");
    if (b === "urgent_2_3_weeks" || b === "next_1_2_months" || b === "specific_date") return b;
    return "next_1_2_months";
  });
  const [specificDate, setSpecificDate] = useState<string>("");
  const [monitoringTier, setMonitoringTier] = useState<MonitoringTier>(() =>
    searchParams.get("monitoring") === "iot_verified" ? "iot_verified" : "standard"
  );
  const [poolNeighbours, setPoolNeighbours] = useState<boolean>(false);

  // Step 2 Grower Contact (Only 2 required: fullName + phone)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [farmName, setFarmName] = useState("");
  const [townOrSubCounty, setTownOrSubCounty] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Step 3 Confirmation Action Hub (Never wipes submitted state!)
  const [snapshot, setSnapshot] = useState<SubmittedSnapshot | null>(null);

  const viewedRef = useRef(false);
  const lastCalcKeyRef = useRef("");
  const todayISO = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;
    trackEstimatorViewed({
      prefilledCrop: searchParams.get("crop") || defaultCropSlug || undefined,
      prefilledCounty: searchParams.get("county") || defaultCountySlug || undefined,
      entrySource,
    });
  }, [searchParams, defaultCropSlug, defaultCountySlug, entrySource]);

  const numericAcres = useMemo(() => {
    const parsed = parseFloat(acresInput);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10000) : 0;
  }, [acresInput]);

  const plan = useMemo(
    () =>
      calculateOrchardBloomPlan({
        cropKey,
        acres: numericAcres || 1,
        countySlugOrName: countySlug === "other" ? customLocation || "Kenya" : countySlug,
        customLocation: townOrSubCounty || customLocation,
        denseOrchard,
        bloomTiming,
        specificDate,
        monitoringTier,
        poolNeighbours,
        growerName: fullName || undefined,
      }),
    [
      cropKey,
      numericAcres,
      countySlug,
      customLocation,
      townOrSubCounty,
      denseOrchard,
      bloomTiming,
      specificDate,
      monitoringTier,
      poolNeighbours,
      fullName,
    ]
  );

  // Debounced estimator calculation analytics
  useEffect(() => {
    if (!plan || numericAcres <= 0) return;
    const tuple = `${plan.crop.key}|${numericAcres}|${plan.countyLabel}|${monitoringTier}`;
    if (tuple === lastCalcKeyRef.current) return;
    const timer = window.setTimeout(() => {
      lastCalcKeyRef.current = tuple;
      trackEstimatorCalculated({
        cropType: plan.crop.key,
        acres: numericAcres,
        county: plan.countyLabel,
        targetFpa: plan.targetFPA,
        recommendedFrames: plan.totalActiveFrames,
        hivesMin: plan.hivesMin,
        hivesMax: plan.hivesMax,
        monitoringTier,
        scopeTier: plan.scopeTier,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [plan, numericAcres, monitoringTier]);

  const handleAdvanceToStep2 = () => {
    if (!plan || numericAcres <= 0) {
      toast({
        title: "Enter your orchard acreage",
        description: "Please enter a positive acreage to size your active frames per acre.",
        variant: "destructive",
      });
      return;
    }
    trackStep1Complete({
      cropType: plan.crop.key,
      acres: numericAcres,
      county: plan.countyLabel,
      bloomTiming,
      monitoringTier,
      poolNeighbours,
    });

    if (mode === "compact") {
      const qs = new URLSearchParams({
        crop: plan.crop.key,
        county: countySlug === "other" ? customLocation || "kenya" : countySlug,
        acres: String(numericAcres),
        bloom: bloomTiming,
        monitoring: monitoringTier,
        step: "2",
      });
      trackCtaClick("compact_estimator_continue", `/pollination-request?${qs.toString()}`, entrySource);
      navigate(`/pollination-request?${qs.toString()}`);
      return;
    }
    setStep(2);
  };

  const handleSubmitStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || numericAcres <= 0) return;
    if (!fullName.trim() || !phone.trim()) {
      toast({
        title: "Name & WhatsApp/Phone required",
        description: "Enter your name and Kenyan phone number so Kibwezi agronomy can reach you.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const clientRef = `BY-Q-${new Date().getFullYear()}-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
      const locationCombined = [townOrSubCounty.trim(), plan.countyLabel].filter(Boolean).join(", ");
      const preferredStart =
        bloomTiming === "specific_date" && specificDate ? specificDate : plan.bloomTimingLabel;

      const res = await submitPollinationRequest({
        full_name: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim(),
        farm_name: farmName.trim() || undefined,
        farm_location: locationCombined || plan.countyLabel,
        county: plan.countyLabel,
        crop_type: plan.crop.key,
        acres: numericAcres,
        preferred_start_date: preferredStart,
        bloom_window: plan.bloomTimingLabel,
        target_fpa: plan.targetFPA,
        hives_requested: plan.hivesRangeLabel,
        monitoring_tier: monitoringTier,
        pool_neighbours: poolNeighbours,
        quote_reference: clientRef,
        additional_info: additionalInfo.trim() || undefined,
      });

      const finalRef = res.reference_id || clientRef;
      const finalPlan =
        calculateOrchardBloomPlan({
          cropKey,
          acres: numericAcres,
          countySlugOrName: countySlug === "other" ? customLocation || "Kenya" : countySlug,
          customLocation: townOrSubCounty || customLocation,
          denseOrchard,
          bloomTiming,
          specificDate,
          monitoringTier,
          poolNeighbours,
          referenceId: finalRef,
          growerName: fullName.trim(),
        }) || plan;

      const savedSnap: SubmittedSnapshot = {
        referenceId: finalRef,
        plan: finalPlan,
        growerName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        farmName: farmName.trim() || undefined,
        queuedOffline: Boolean(res.queued_offline),
      };

      setSnapshot(savedSnap);
      try {
        window.sessionStorage?.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(savedSnap));
      } catch {}

      trackLead({
        source: "pollination_quote_v2",
        label: `${plan.crop.key}_${numericAcres}ac_${plan.countyLabel}`,
        cropType: plan.crop.key,
        acres: numericAcres,
        county: plan.countyLabel,
        targetFpa: plan.targetFPA,
        monitoringTier,
        value: Math.max(1, Math.round(numericAcres)),
        currency: "KES",
      });

      setStep(3);
      toast({
        title: `Orchard Bloom Plan Saved (${finalRef})`,
        description: res.queued_offline
          ? "Saved offline on your device — tap WhatsApp below for immediate Kibwezi response."
          : "Download your PDF Bloom Plan or fast-track on WhatsApp below.",
      });
    } catch (err: any) {
      toast({
        title: "Submission error",
        description: err?.message || "Could not submit your request. Tap WhatsApp below to send your plan directly.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // STEP 3: ACTIONABLE POST-SUBMIT CONFIRMATION HUB (Never wipes summary!)
  if (mode === "full" && step === 3 && snapshot) {
    const waHref = `https://wa.me/254742004187?text=${encodeURIComponent(snapshot.plan.whatsappPlanText)}`;
    return (
      <div className="space-y-6 animate-in fade-in duration-300">
        {snapshot.queuedOffline && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-950">
            <WifiOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Weak connection detected — saved safely on your device</p>
              <p className="text-xs text-amber-900 mt-0.5">
                Your plan will auto-sync when signal returns. Tap <strong>WhatsApp Kibwezi Agronomy</strong> below to send your plan immediately.
              </p>
            </div>
          </div>
        )}

        <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-white p-6 sm:p-8 text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-beeyield-green text-white flex items-center justify-center shadow-md shadow-beeyield-green/25">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
            Quote Reference · <span className="font-mono">{snapshot.referenceId}</span>
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
            Orchard Bloom Plan Confirmed, {snapshot.growerName.split(" ")[0]}!
          </h2>
          <p className="text-sm text-neutral-600 max-w-lg mx-auto">
            Our Kibwezi agronomy team has your orchard sizing and will follow up within 24 hours with your custom written quote.
          </p>
        </div>

        {/* Saved Plan Recap */}
        <div className="rounded-2xl border border-neutral-200 bg-[#FAF9F5] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Saved Orchard Specification
            </span>
            <span className="text-xs font-mono font-bold text-beeyield-green">
              {snapshot.referenceId}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-neutral-500 block text-xs">Crop &amp; Scale</span>
              <span className="font-bold text-neutral-900">
                {snapshot.plan.crop.label} ({snapshot.plan.acres} acres)
              </span>
            </div>
            <div>
              <span className="text-neutral-500 block text-xs">Recommended Colonies</span>
              <span className="font-bold text-beeyield-green">{snapshot.plan.hivesRangeLabel}</span>
            </div>
            <div>
              <span className="text-neutral-500 block text-xs">Target Strength</span>
              <span className="font-semibold text-neutral-900">
                {snapshot.plan.targetFPA} FPA (~{snapshot.plan.totalActiveFrames.toLocaleString()} active frames)
              </span>
            </div>
            <div>
              <span className="text-neutral-500 block text-xs">Location &amp; Bloom Window</span>
              <span className="font-semibold text-neutral-900">
                {snapshot.plan.countyLabel} · {snapshot.plan.bloomTimingLabel}
              </span>
            </div>
          </div>
          {snapshot.plan.sprayPauseCutoffDate && (
            <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Spray-Pause Cutoff: Halt broad-spectrum insecticides by <strong>{snapshot.plan.sprayPauseCutoffDate}</strong>.
            </p>
          )}
        </div>

        {/* 3 High-Value Instant Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Button
            asChild
            size="lg"
            className="h-12 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white font-bold shadow-md"
          >
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackWhatsAppClick("pollination_step3_confirmed", {
                  crop_type: snapshot.plan.crop.key,
                  acres: snapshot.plan.acres,
                  county: snapshot.plan.countyLabel,
                  has_reference_id: "true",
                });
              }}
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              Fast-Track on WhatsApp
            </a>
          </Button>

          <Button
            type="button"
            size="lg"
            variant="outline"
            onClick={() => {
              downloadOrchardBloomPlanPdf({
                plan: snapshot.plan,
                referenceId: snapshot.referenceId,
                growerName: snapshot.growerName,
                phone: snapshot.phone,
                email: snapshot.email,
                farmName: snapshot.farmName,
              });
              trackBloomPlanPdfDownload({
                cropType: snapshot.plan.crop.key,
                acres: snapshot.plan.acres,
                county: snapshot.plan.countyLabel,
                stage: "post_submit",
              });
            }}
            className="h-12 rounded-xl border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5 font-bold"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            Download Bloom Plan PDF
          </Button>

          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-12 rounded-xl border-neutral-300 text-neutral-800 font-semibold"
          >
            <a
              href="tel:+254742004187"
              onClick={() => trackPhoneClick("pollination_step3_confirmed")}
            >
              <Phone className="w-4 h-4 shrink-0 text-beeyield-green" />
              Call Kibwezi Desk
            </a>
          </Button>
        </div>

        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => {
              setSnapshot(null);
              setStep(1);
            }}
            className="text-xs font-semibold text-neutral-500 hover:text-beeyield-green underline cursor-pointer"
          >
            Start Another Orchard Estimate
          </button>
        </div>
      </div>
    );
  }

  // STEP 2: PHONE-FIRST GROWER DETAILS (Only 2 Required Fields!)
  if (mode === "full" && step === 2 && plan) {
    return (
      <form onSubmit={handleSubmitStep2} className="space-y-6 animate-in fade-in duration-200">
        {/* Progress Pill */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-beeyield-green/10 text-beeyield-green px-3 py-1 text-xs font-bold">
            Step 2 of 2 · Receive Written Quote &amp; PDF Brief
          </span>
          <button
            type="button"
            onClick={() => setStep(1)}
            className="inline-flex items-center gap-1 text-xs font-bold text-neutral-600 hover:text-beeyield-green cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Edit Orchard Sizing
          </button>
        </div>

        {/* Sticky Estimate Recap */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
              Your Calculated Bloom Plan
            </p>
            <p className="text-sm sm:text-base font-bold text-neutral-900">
              {numericAcres} ac {plan.crop.shortLabel} · {plan.countyLabel} ·{" "}
              <span className="text-beeyield-green">{plan.hivesRangeLabel}</span>
            </p>
            <p className="text-xs text-neutral-600">
              {plan.targetFPA} FPA (~{plan.totalActiveFrames.toLocaleString()} active frames) · {plan.bloomTimingLabel}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              downloadOrchardBloomPlanPdf({ plan });
              trackBloomPlanPdfDownload({
                cropType: plan.crop.key,
                acres: numericAcres,
                county: plan.countyLabel,
                stage: "pre_submit",
              });
            }}
            className="border-emerald-300 bg-white text-emerald-900 font-semibold text-xs shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" /> Preview PDF
          </Button>
        </div>

        {/* Only 2 Required Fields + Progressive Optional Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="est-full-name" className={FORM_LABEL_CLASS}>
              Full Name *
            </Label>
            <Input
              id="est-full-name"
              name="full_name"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Amina Mwangi"
              className={FORM_INPUT_CLASS}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="est-phone" className={FORM_LABEL_CLASS}>
              Phone / WhatsApp Number *
            </Label>
            <Input
              id="est-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+254 7XX XXX XXX"
              className={FORM_INPUT_CLASS}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="est-email" className={FORM_LABEL_CLASS}>
              Email <span className="text-neutral-400 font-normal">(Optional — for written quote copy)</span>
            </Label>
            <Input
              id="est-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="amina@orchard.co.ke"
              className={FORM_INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="est-farm-name" className={FORM_LABEL_CLASS}>
              Farm or Estate Name <span className="text-neutral-400 font-normal">(Optional)</span>
            </Label>
            <Input
              id="est-farm-name"
              name="farm_name"
              value={farmName}
              onChange={(e) => setFarmName(e.target.value)}
              placeholder="Kibarani Mango Estate"
              className={FORM_INPUT_CLASS}
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="est-town" className={FORM_LABEL_CLASS}>
              Town / Sub-County <span className="text-neutral-400 font-normal">(Optional — refines {plan.countyLabel} dispatch)</span>
            </Label>
            <Input
              id="est-town"
              name="town"
              value={townOrSubCounty}
              onChange={(e) => setTownOrSubCounty(e.target.value)}
              placeholder="e.g., Kibwezi / Kibarani / Thika"
              className={FORM_INPUT_CLASS}
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="est-notes" className={FORM_LABEL_CLASS}>
              Multi-Crop Blocks, Spray Schedule or Gate Notes <span className="text-neutral-400 font-normal">(Optional)</span>
            </Label>
            <Textarea
              id="est-notes"
              name="additional_info"
              value={additionalInfo}
              onChange={(e) => setAdditionalInfo(e.target.value)}
              placeholder="Share staggered bloom dates, secondary crops, or packhouse export deadlines..."
              className={FORM_TEXTAREA_CLASS}
              rows={3}
            />
          </div>
        </div>

        {/* Biosecurity & Social Proof Strip Directly Above Submit */}
        <div className="rounded-xl bg-[#FAF9F5] border border-neutral-200/80 px-4 py-3 text-xs text-neutral-600 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
          <span>
            Trusted across <strong>105+ Makueni acres</strong> (Farmer Clement 25 ac, Farmer Christopher 18 ac, Farmer Gabriel 14 ac) · Includes <strong>12h WhatsApp spray-guard alerts</strong> · Zero data selling (Kenya DPA 2019).
          </span>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          className="w-full h-12 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-lg shadow-beeyield-green/20"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saving Orchard Bloom Plan...
            </>
          ) : (
            <>
              Send Plan &amp; Unlock PDF / WhatsApp Handoff
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </Button>
      </form>
    );
  }

  // STEP 1: ZERO-PII ORCHARD SIZING & INSTANT BLOOM PLAN (Works in 'full' & 'compact' modes!)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-beeyield-green/10 text-beeyield-green px-3 py-1 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          {mode === "compact" ? "Free Kenya FPA & Hive Estimator · Zero Login" : "Step 1 of 2 · Size Your Orchard Plan (No Contact Info Yet)"}
        </span>
        <Link
          to="/how-much-does-precision-pollination-cost"
          className="text-xs font-bold text-beeyield-green hover:underline inline-flex items-center gap-1"
        >
          <Info className="w-3.5 h-3.5" /> How custom quotes work
        </Link>
      </div>

      {/* 1. Primary Crop Quick Chips + Full Selector */}
      <div className="space-y-2.5">
        <Label className={FORM_LABEL_CLASS}>1. Select Primary Crop</Label>
        <div className="flex flex-wrap gap-2">
          {POPULAR_CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCropKey(c.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                cropKey === c.key
                  ? "bg-beeyield-green text-white border-beeyield-green shadow-xs"
                  : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-beeyield-green/60"
              }`}
            >
              {c.shortLabel}
            </button>
          ))}
        </div>
        <Select value={cropKey} onValueChange={setCropKey}>
          <SelectTrigger className={FORM_INPUT_CLASS} aria-label="Primary Crop">
            <SelectValue placeholder="Choose crop..." />
          </SelectTrigger>
          <SelectContent>
            {CROP_ESTIMATOR_PROFILES.map((c) => (
              <SelectItem key={c.key} value={c.key}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(cropKey === "mango" || cropKey === "vegetables") && (
          <div className="flex items-center gap-2 pt-1">
            <Checkbox
              id={`dense-${mode}`}
              checked={denseOrchard}
              onCheckedChange={(v) => setDenseOrchard(Boolean(v))}
            />
            <Label htmlFor={`dense-${mode}`} className="text-xs text-neutral-600 cursor-pointer">
              Dense commercial orchard stocking ({cropKey === "mango" ? "2–4 hives/ac" : "2–4 hives/ac"} vs. standard lower density)
            </Label>
          </div>
        )}
      </div>

      {/* 2. Acreage & County */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor={`acres-${mode}`} className={FORM_LABEL_CLASS}>
            2. Acreage to Pollinate
          </Label>
          <Input
            id={`acres-${mode}`}
            type="number"
            inputMode="decimal"
            min="0.5"
            step="0.5"
            value={acresInput}
            onChange={(e) => setAcresInput(e.target.value)}
            placeholder="e.g., 15"
            className={FORM_INPUT_CLASS}
          />
          <div className="flex flex-wrap gap-1.5">
            {ACRE_PRESETS.map((ac) => (
              <button
                key={ac}
                type="button"
                onClick={() => setAcresInput(String(ac))}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  Number(acresInput) === ac
                    ? "bg-emerald-100 border-beeyield-green text-beeyield-green"
                    : "bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400"
                }`}
              >
                {ac} ac
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label className={FORM_LABEL_CLASS}>3. County / Corridor</Label>
          <Select value={countySlug} onValueChange={setCountySlug}>
            <SelectTrigger className={FORM_INPUT_CLASS} aria-label="County">
              <SelectValue placeholder="Select county..." />
            </SelectTrigger>
            <SelectContent>
              {COUNTY_LOGISTICS_PROFILES.map((c) => (
                <SelectItem key={c.slug} value={c.slug}>
                  {c.name} ({c.distanceFromKibweziKm} km from Kibwezi)
                </SelectItem>
              ))}
              <SelectItem value="other">Other Kenyan County / East Africa</SelectItem>
            </SelectContent>
          </Select>
          {countySlug === "other" && (
            <Input
              value={customLocation}
              onChange={(e) => setCustomLocation(e.target.value)}
              placeholder="Enter county or town (e.g., Laikipia, Kitui, Nyeri)"
              className={FORM_INPUT_CLASS}
            />
          )}
        </div>
      </div>

      {/* 3. Bloom Timing & Monitoring Tier */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label className={FORM_LABEL_CLASS}>
            <Calendar className="w-3.5 h-3.5 inline mr-1 text-beeyield-green" />
            4. Expected Bloom Window
          </Label>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: "urgent_2_3_weeks" as const, label: "2–3 Weeks" },
              { id: "next_1_2_months" as const, label: "1–2 Months" },
              { id: "specific_date" as const, label: "Exact Date" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBloomTiming(opt.id)}
                className={`px-2 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  bloomTiming === opt.id
                    ? "bg-beeyield-green text-white border-beeyield-green"
                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-beeyield-green/60"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {bloomTiming === "specific_date" && (
            <Input
              type="date"
              min={todayISO}
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
              className={FORM_INPUT_CLASS}
            />
          )}
        </div>

        <div className="space-y-2">
          <Label className={FORM_LABEL_CLASS}>
            <Cpu className="w-3.5 h-3.5 inline mr-1 text-beeyield-green" />
            5. Monitoring Tier
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMonitoringTier("standard")}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                monitoringTier === "standard"
                  ? "border-beeyield-green bg-emerald-50/70"
                  : "border-neutral-200 bg-neutral-50"
              }`}
            >
              <p className="text-xs font-bold text-neutral-900">Standard Graded</p>
              <p className="text-[11px] text-neutral-600">Frame checkups + 12h spray guard</p>
            </button>
            <button
              type="button"
              onClick={() => setMonitoringTier("iot_verified")}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                monitoringTier === "iot_verified"
                  ? "border-beeyield-green bg-emerald-50/70"
                  : "border-neutral-200 bg-neutral-50"
              }`}
            >
              <p className="text-xs font-bold text-neutral-900">Sensor-Verified IoT</p>
              <p className="text-[11px] text-neutral-600">Apisense + PLIP live telemetry</p>
            </button>
          </div>
        </div>
      </div>

      {/* Smallholder Convoy Aggregation Toggle (when acres < 15 outside Makueni/Machakos) */}
      {plan?.suggestNeighbourPool && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5">
          <Checkbox
            id={`pool-${mode}`}
            checked={poolNeighbours}
            onCheckedChange={(v) => setPoolNeighbours(Boolean(v))}
            className="mt-0.5"
          />
          <Label htmlFor={`pool-${mode}`} className="text-xs text-amber-950 cursor-pointer leading-relaxed">
            <span className="font-bold flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-amber-700" />
              Pool overnight convoy with nearby farms in {plan.countyLabel}
            </span>
            <span className="text-amber-900/80 block">
              Long-haul convoys outside Makueni are most economical for 15+ acre estates or clustered smallholder co-op blocks.
            </span>
          </Label>
        </div>
      )}

      {/* LIVE INSTANT ORCHARD BLOOM PLAN OUTPUT CARD */}
      {plan && numericAcres > 0 && (
        <div className="rounded-2xl border-2 border-beeyield-green/30 bg-gradient-to-br from-emerald-50/80 via-white to-[#FAF9F5] p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1">
                <Sprout className="w-3.5 h-3.5" /> Your Instant Frames-Per-Acre Bloom Plan
              </p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-neutral-900 mt-0.5">
                {plan.hivesRangeLabel}
              </h3>
              <p className="text-xs sm:text-sm text-neutral-700 mt-0.5">
                Target <strong>{plan.targetFPA} FPA</strong> (~<strong>{plan.totalActiveFrames.toLocaleString()} active bee-covered frames</strong>) · ~{plan.standClusters} stand cluster{plan.standClusters === 1 ? "" : "s"}
              </p>
            </div>
            <span className="rounded-full bg-white border border-emerald-200 px-3 py-1 text-xs font-bold text-beeyield-green shrink-0">
              {plan.crop.shortLabel} · {numericAcres} ac
            </span>
          </div>

          {plan.crop.specialAdvisory ? (
            <p className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
              <strong>Agronomy Advisory:</strong> {plan.crop.specialAdvisory}
            </p>
          ) : (
            <div className="rounded-xl bg-white border border-emerald-200/70 p-3 text-xs text-neutral-700 leading-relaxed">
              <strong>Why Frames-Per-Acre Matters:</strong> ~<strong>{plan.strong16FrameHives} strong 16-frame hives</strong> deliver <strong>~30% more foraging force</strong> than {plan.weak8FrameBoxes} weak 8-frame boxes (Farrar, 1937; Delaplane &amp; Mayer, 2000).
            </div>
          )}

          {plan.sprayPauseCutoffDate && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-950">
              <strong>Spray-Pause Cutoff Date:</strong> Pause broad-spectrum insecticides by <strong>{plan.sprayPauseCutoffDate}</strong> ({plan.crop.sprayPauseDays} days before target bloom).
            </div>
          )}

          {/* Transparent 5-Driver Scope Breakdown (Full Mode) */}
          {mode === "full" && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  5-Driver Custom Quote Scope (No Flat Online Rates)
                </p>
                <Link
                  to="/how-much-does-precision-pollination-cost"
                  className="text-[11px] font-bold text-beeyield-green hover:underline"
                >
                  Why custom quotes? →
                </Link>
              </div>
              <div className="grid gap-1.5">
                {plan.fiveDriverScope.map((row) => (
                  <div
                    key={row.driver}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 rounded-lg bg-white/90 border border-neutral-200/80 px-3 py-1.5 text-xs"
                  >
                    <span className="font-bold text-neutral-900">{row.driver}</span>
                    <span className="text-neutral-600 sm:text-right flex-1 sm:px-2">{row.detail}</span>
                    <span className="inline-flex w-fit rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-beeyield-green">
                      {row.intensity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {plan.crop.hasVerifiedMangoLiftContext && (
            <p className="text-[11px] text-neutral-600 italic leading-relaxed">
              Field Context: Across 105+ pollinated acres in Makueni, partner mango orchards observed 9–18% yield lifts (observational — actual results vary by weather, irrigation, soil fertility &amp; spray compliance; never guaranteed).
            </p>
          )}
        </div>
      )}

      {/* Primary Step 1 CTA + Instant WhatsApp Escape Hatch */}
      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          type="button"
          size="lg"
          onClick={handleAdvanceToStep2}
          className="flex-1 h-12 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-lg shadow-beeyield-green/20"
        >
          {mode === "compact" ? "Lock In Plan & Get Written Quote" : "Get My Written Quote & Bloom Plan PDF"}
          <ArrowRight className="w-4 h-4" />
        </Button>

        {plan && (
          <Button
            asChild
            type="button"
            size="lg"
            variant="outline"
            className="h-12 rounded-xl border-[#25D366] text-emerald-900 hover:bg-[#25D366]/10 font-bold"
          >
            <a
              href={`https://wa.me/254742004187?text=${encodeURIComponent(plan.whatsappPlanText)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackWhatsAppClick("pollination_step1_whatsapp", {
                  crop_type: plan.crop.key,
                  acres: numericAcres,
                  county: plan.countyLabel,
                });
                trackLead({
                  source: "pollination_whatsapp_handoff",
                  cropType: plan.crop.key,
                  acres: numericAcres,
                  county: plan.countyLabel,
                  targetFpa: plan.targetFPA,
                  monitoringTier,
                  value: Math.max(1, Math.round(numericAcres || 1)),
                  currency: "KES",
                });
              }}
            >
              <MessageCircle className="w-4 h-4 text-[#25D366]" />
              WhatsApp Quote
            </a>
          </Button>
        )}
      </div>
    </div>
  );
};

export default GuidedPollinationEstimator;
