import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Send,
  Sprout,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  CROP_ESTIMATOR_PROFILES,
  COUNTY_LOGISTICS_PROFILES,
  calculateOrchardBloomPlan,
  resolveCountyProfile,
  resolveCropProfileKey,
} from "@/data/pollinationEstimatorConfig";
import {
  submitContactMessage,
  submitNewsletterSubscription,
} from "@/services/contactService";
import {
  trackCtaClick,
  trackLead,
  trackToolInteraction,
  trackWhatsAppClick,
} from "@/lib/analytics";

export interface PollinationFpaPlannerCardProps {
  defaultCropSlug?: string;
  defaultCountySlug?: string;
  placement: string;
  variant?: "compact" | "full";
  onMicroLeadSubmitted?: () => void;
}

export const PollinationFpaPlannerCard: React.FC<PollinationFpaPlannerCardProps> = ({
  defaultCropSlug,
  defaultCountySlug,
  placement,
  variant = "compact",
  onMicroLeadSubmitted,
}) => {
  const [cropKey, setCropKey] = useState<string>(
    () => resolveCropProfileKey(defaultCropSlug) || "mango"
  );
  const [acresStr, setAcresStr] = useState<string>("10");
  const [countySlug, setCountySlug] = useState<string>(
    () => resolveCountyProfile(defaultCountySlug)?.slug || "makueni"
  );
  const [contactInput, setContactInput] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [captured, setCaptured] = useState<boolean>(false);

  const interactedRef = useRef(false);
  const completedTimerRef = useRef<number | null>(null);

  const acresNum = useMemo(() => {
    const n = parseFloat(acresStr);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 5000) : 1;
  }, [acresStr]);

  const plan = useMemo(
    () =>
      calculateOrchardBloomPlan({
        cropKey,
        acres: acresNum,
        countySlugOrName: countySlug,
        denseOrchard: cropKey === "mango",
      }),
    [cropKey, acresNum, countySlug]
  );

  const emitInteract = (nextCrop: string, nextCounty: string, nextAcres: number) => {
    if (!interactedRef.current) {
      interactedRef.current = true;
      trackToolInteraction("fpa_planner", "interact", {
        funnel_track: "pollination",
        crop_slug: nextCrop,
        county_slug: nextCounty,
        placement,
      });
    }
    if (completedTimerRef.current) {
      window.clearTimeout(completedTimerRef.current);
    }
    completedTimerRef.current = window.setTimeout(() => {
      const calc = calculateOrchardBloomPlan({
        cropKey: nextCrop,
        acres: nextAcres,
        countySlugOrName: nextCounty,
        denseOrchard: nextCrop === "mango",
      });
      if (calc) {
        trackToolInteraction("fpa_planner", "complete", {
          funnel_track: "pollination",
          crop_slug: calc.crop.key,
          county_slug: nextCounty,
          acres: nextAcres,
          target_fpa: calc.targetFPA,
          recommended_hives_min: calc.hivesMin,
          recommended_hives_max: calc.hivesMax,
          placement,
        });
      }
    }, 1200);
  };

  const handleMicroLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    const raw = contactInput.trim();
    if (!raw) {
      toast.error("Enter your Kenyan WhatsApp number or email address.");
      return;
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
    const digits = raw.replace(/[^0-9]/g, "");
    if (!isEmail && digits.length < 9) {
      toast.error("Enter a valid email or 10-digit Kenyan phone number (e.g., 0712 345 678).");
      return;
    }

    setSubmitting(true);
    try {
      const summary = `${acresNum} ac ${plan.crop.label} in ${plan.countyLabel} | ${plan.hivesRangeLabel} (${plan.targetFPA} FPA / ~${plan.totalActiveFrames} active frames) | Placement: ${placement}`;
      if (isEmail) {
        await Promise.allSettled([
          submitNewsletterSubscription({
            email: raw,
            source: `fpa_planner_${plan.crop.key}_${countySlug}`,
          }),
          submitContactMessage({
            full_name: "FPA Planner Grower",
            email: raw,
            subject: `FPA Quote: ${acresNum}ac ${plan.crop.shortLabel} (${plan.countyLabel})`,
            message: summary,
          }),
        ]);
      } else {
        await submitContactMessage({
          full_name: "WhatsApp FPA Grower",
          email: `wa-${digits}@lead.beeyield.com`,
          subject: `WhatsApp Quote: ${acresNum}ac ${plan.crop.shortLabel} (${plan.countyLabel})`,
          message: `Phone/WhatsApp: ${raw}\n${summary}`,
        });
      }

      trackLead({
        source: "fpa_planner_micro_lead",
        funnelTrack: "pollination",
        cropType: plan.crop.key,
        acres: acresNum,
        county: plan.countyLabel,
        targetFpa: plan.targetFPA,
        value: Math.max(1, Math.round(acresNum)),
        currency: "KES",
      });

      setCaptured(true);
      toast.success("Plan sent to Kibwezi agronomy! Expect your written custom quote within 24 hours.");
      onMicroLeadSubmitted?.();
    } catch {
      toast.error("Could not send right now — tap WhatsApp below for an instant reply.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!plan) return null;

  const fullBookingHref = `/pollination-request?crop=${encodeURIComponent(plan.crop.key)}&county=${encodeURIComponent(countySlug)}&acres=${encodeURIComponent(String(acresNum))}`;
  const waHref = `https://wa.me/254742004187?text=${encodeURIComponent(plan.whatsappPlanText)}`;

  return (
    <div
      id="organic-conversion-tool"
      className={`rounded-2xl border-2 border-beeyield-green/25 bg-white shadow-sm overflow-hidden ${
        variant === "full" ? "p-5 sm:p-6" : "p-4"
      }`}
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1">
              <Calculator className="w-3.5 h-3.5" />
              Free Kenya Hive &amp; Bloom Planner
            </p>
            <h3 className={`font-bold text-neutral-900 mt-0.5 ${variant === "full" ? "text-lg sm:text-xl" : "text-base"}`}>
              Size Strong Hives by Active Frames Per Acre
            </h3>
          </div>
          <Sprout className="w-5 h-5 text-beeyield-green shrink-0" />
        </div>

        {/* 3 Lightweight Inputs */}
        <div className={`grid gap-2.5 ${variant === "full" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1"}`}>
          <div>
            <label className="text-[11px] font-semibold text-neutral-600 block mb-1">Crop</label>
            <Select
              value={cropKey}
              onValueChange={(v) => {
                setCropKey(v);
                emitInteract(v, countySlug, acresNum);
              }}
            >
              <SelectTrigger className="h-10 rounded-xl text-xs bg-neutral-50 border-neutral-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CROP_ESTIMATOR_PROFILES.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.shortLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className={variant === "compact" ? "grid grid-cols-2 gap-2" : "contents"}>
            <div>
              <label className="text-[11px] font-semibold text-neutral-600 block mb-1">Acres</label>
              <Input
                type="number"
                inputMode="decimal"
                min="0.5"
                step="0.5"
                value={acresStr}
                onChange={(e) => {
                  setAcresStr(e.target.value);
                  const next = parseFloat(e.target.value);
                  if (Number.isFinite(next) && next > 0) emitInteract(cropKey, countySlug, next);
                }}
                className="h-10 rounded-xl text-xs bg-neutral-50 border-neutral-200"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-neutral-600 block mb-1">County</label>
              <Select
                value={countySlug}
                onValueChange={(v) => {
                  setCountySlug(v);
                  emitInteract(cropKey, v, acresNum);
                }}
              >
                <SelectTrigger className="h-10 rounded-xl text-xs bg-neutral-50 border-neutral-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUNTY_LOGISTICS_PROFILES.map((c) => (
                    <SelectItem key={c.slug} value={c.slug}>
                      {c.name}
                    </SelectItem>
                  ))}
                  <SelectItem value="other">Other County</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Instant Verified Output */}
        <div className="rounded-xl bg-emerald-50/75 border border-emerald-200/80 p-3.5 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm sm:text-base font-extrabold text-neutral-900">
              {plan.hivesRangeLabel}
            </span>
            <span className="text-xs font-bold text-beeyield-green">
              {plan.targetFPA} FPA · ~{plan.totalActiveFrames.toLocaleString()} frames
            </span>
          </div>
          {plan.strong16FrameHives > 0 ? (
            <p className="text-[11px] text-neutral-700 leading-relaxed">
              ~<strong>{plan.strong16FrameHives} strong 16-frame hives</strong> vs {plan.weak8FrameBoxes} weak 8-frame boxes (~30% more foraging force). {plan.crop.bloomEntryWindow}.
            </p>
          ) : (
            <p className="text-[11px] text-amber-950 leading-relaxed">
              {plan.crop.specialAdvisory}
            </p>
          )}
          {plan.countyProfile && (
            <p className="text-[11px] text-emerald-900/90 font-medium">
              Corridor: {plan.countyProfile.name} ({plan.countyProfile.distanceFromKibweziKm} km from Kibwezi) · 12h WhatsApp spray guard included.
            </p>
          )}
          <p className="text-[10px] text-neutral-500 leading-snug">
            Custom written quote based on crop FPA, acreage, bloom duration, haul distance &amp; optional IoT. Partner Makueni mango farms observed 9–18% yield lifts (varies by weather &amp; IPM).
          </p>
        </div>

        {/* 1-Field Micro-Lead Capture */}
        {captured ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-beeyield-green shrink-0" />
            <span>
              <strong>Plan received!</strong> Our Kibwezi agronomy team will send your written quote within 24h.
            </span>
          </div>
        ) : (
          <form onSubmit={handleMicroLeadSubmit} className="flex flex-col sm:flex-row gap-2">
            <Input
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              placeholder="WhatsApp (07XX...) or Email for 24h quote"
              className="h-10 rounded-xl text-xs bg-neutral-50 border-neutral-200 flex-1"
              aria-label="WhatsApp phone or email for custom quote"
            />
            <Button
              type="submit"
              disabled={submitting}
              className="h-10 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-bold shrink-0 px-4"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Get 24h Quote
            </Button>
          </form>
        )}

        {/* Dual Action Footer: 1-Tap WhatsApp + Full Booking Deep Link */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button
            asChild
            size="sm"
            className="flex-1 h-9 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold"
          >
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackWhatsAppClick(`fpa_planner_${placement}`, {
                  funnel_track: "pollination",
                  crop_type: plan.crop.key,
                  county: plan.countyLabel,
                });
                trackLead({
                  source: "fpa_planner_whatsapp",
                  funnelTrack: "pollination",
                  cropType: plan.crop.key,
                  acres: acresNum,
                  county: plan.countyLabel,
                  targetFpa: plan.targetFPA,
                  value: Math.max(1, Math.round(acresNum)),
                  currency: "KES",
                });
              }}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Send Plan on WhatsApp
            </a>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-9 rounded-xl border-neutral-300 text-xs font-semibold text-neutral-800 hover:border-beeyield-green hover:text-beeyield-green"
          >
            <Link
              to={fullBookingHref}
              onClick={() =>
                trackCtaClick("fpa_planner_full_booking", fullBookingHref, placement, {
                  funnel_track: "pollination",
                })
              }
            >
              Full Bloom Plan <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
};

export default PollinationFpaPlannerCard;
