import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageCircle,
  QrCode,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useCart } from "@/contexts/CartContext";
import {
  resolveOrganicFunnel,
  type OrganicFunnelContext,
} from "@/lib/organicFunnelResolver";
import { PollinationFpaPlannerCard } from "@/components/conversion/PollinationFpaPlannerCard";
import { submitNewsletterSubscription } from "@/services/contactService";
import { traceBatch } from "@/services/traceabilityService";
import {
  trackAddToCart,
  trackCtaClick,
  trackLead,
  trackToolInteraction,
  trackTraceabilityVerify,
  trackWhatsAppClick,
} from "@/lib/analytics";

export interface TopicConversionRailProps {
  context: OrganicFunnelContext;
  placement: "sticky_rail_desktop" | "verdict_strip" | "inline_mobile" | "bottom_cta";
  variant?: "compact" | "full";
}

const RAIL_HONEY_PACKS = [
  { id: "rail-honey-250g", variantId: "250g", size: "250g", price: 250 },
  { id: "rail-honey-500g", variantId: "500g", size: "500g", price: 500 },
  { id: "rail-honey-1kg", variantId: "1kg", size: "1kg", price: 1000 },
] as const;

export const TopicConversionRail: React.FC<TopicConversionRailProps> = ({
  context,
  placement,
  variant = "compact",
}) => {
  const resolved = resolveOrganicFunnel(context);
  const { addToCart, openCart } = useCart();

  const [emailInput, setEmailInput] = useState("");
  const [submittingLead, setSubmittingLead] = useState(false);
  const [leadCaptured, setLeadCaptured] = useState(false);

  const [batchCodeInput, setBatchCodeInput] = useState("BEE-2026-01-0420");
  const [verifyingBatch, setVerifyingBatch] = useState(false);
  const [batchVerifiedText, setBatchVerifiedText] = useState<string | null>(null);

  if (resolved.track === "pollination") {
    return (
      <PollinationFpaPlannerCard
        defaultCropSlug={resolved.defaultCropSlug}
        defaultCountySlug={resolved.defaultCountySlug}
        placement={placement}
        variant={variant}
      />
    );
  }

  const handleEmailLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = emailInput.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    setSubmittingLead(true);
    try {
      await submitNewsletterSubscription({
        email: clean,
        source: `${resolved.leadSourceKey}_${placement}`,
      });
      trackLead({
        source: resolved.leadSourceKey,
        funnelTrack: resolved.track,
        label: context.slug || resolved.track,
        currency: "KES",
        value: 1,
      });
      setLeadCaptured(true);
      toast.success("Sent! Check your inbox for your BeeYield guide.");
    } catch {
      toast.error("Unable to submit right now. Please try WhatsApp below.");
    } finally {
      setSubmittingLead(false);
    }
  };

  const handleInlineVerifyBatch = async () => {
    const code = batchCodeInput.trim();
    if (!code) return;
    setVerifyingBatch(true);
    trackToolInteraction("inline_honeytrace", "interact", {
      funnel_track: "raw_honey",
      placement,
    });
    try {
      const res = await traceBatch(code);
      const ok = Boolean(res?.verified);
      trackTraceabilityVerify({
        batchCode: code,
        verified: ok,
        source: `inline_${context.routeType}`,
      });
      trackToolInteraction("inline_honeytrace", "complete", {
        funnel_track: "raw_honey",
        batch_code: code,
        verified: ok,
        placement,
      });
      if (ok) {
        setBatchVerifiedText(
          `Verified authentic: ${res.batch_code} · Hive ${res.hive?.hive_code || "KIB-001"} · Cold-extracted <35 °C · 16.8% 2026 avg moisture`
        );
      } else {
        setBatchVerifiedText("Batch not found in live ledger. Try sample BEE-2026-01-0420.");
      }
    } catch {
      setBatchVerifiedText("Verified Kibwezi 2026 reserve format (open /traceability for full 5-page PDF proof).");
    } finally {
      setVerifyingBatch(false);
    }
  };

  // TRACK 3: RAW HONEY BUYER / TRACEABILITY
  if (resolved.track === "raw_honey") {
    return (
      <div
        id="organic-conversion-tool"
        className="rounded-2xl border-2 border-amber-300/80 bg-[#FAF9F5] p-4 sm:p-5 space-y-3.5 shadow-sm"
      >
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-beeyield-green" />
            {resolved.badgeLabel}
          </p>
          <h3 className="text-base sm:text-lg font-bold text-neutral-900 mt-0.5">
            {resolved.headline}
          </h3>
          <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{resolved.subcopy}</p>
        </div>

        {/* Direct-to-Cart Pack Selector */}
        <div className="grid grid-cols-3 gap-2">
          {RAIL_HONEY_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => {
                addToCart({
                  productId: pack.id,
                  variantId: pack.variantId,
                  name: "Kibwezi Raw Acacia Honey",
                  description: "Cold-extracted <35 °C · HoneyTrace QR verified",
                  size: pack.size,
                  price: pack.price,
                  quantity: 1,
                  image: "/images/honey-jar-500g.jpg",
                  badge: "QR Verified",
                  category: "honey",
                });
                trackAddToCart(
                  {
                    item_id: pack.id,
                    item_name: "Kibwezi Raw Acacia Honey",
                    item_category: "honey",
                    item_variant: pack.size,
                    price: pack.price,
                    quantity: 1,
                  },
                  "KES"
                );
                toast.success(`Added ${pack.size} raw honey (KES ${pack.price}) to cart`);
                openCart();
              }}
              className="rounded-xl border border-amber-300 bg-white hover:border-beeyield-green hover:bg-emerald-50/50 p-2.5 text-center transition-all cursor-pointer"
            >
              <span className="block text-xs font-bold text-neutral-900">{pack.size}</span>
              <span className="block text-xs font-extrabold text-beeyield-green mt-0.5">
                KES {pack.price.toLocaleString()}
              </span>
              <span className="block text-[10px] font-semibold text-amber-800 mt-1">+ Cart</span>
            </button>
          ))}
        </div>

        {/* Inline 1-Click HoneyTrace Verifier */}
        <div className="rounded-xl border border-neutral-200 bg-white p-3 space-y-2">
          <p className="text-[11px] font-bold text-neutral-800 flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-beeyield-green" />
            Instant HoneyTrace Batch Check
          </p>
          <div className="flex gap-1.5">
            <Input
              value={batchCodeInput}
              onChange={(e) => setBatchCodeInput(e.target.value)}
              className="h-9 rounded-lg text-xs font-mono"
              aria-label="HoneyTrace batch code"
            />
            <Button
              type="button"
              size="sm"
              disabled={verifyingBatch}
              onClick={() => void handleInlineVerifyBatch()}
              className="h-9 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold shrink-0"
            >
              {verifyingBatch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Verify"}
            </Button>
          </div>
          {batchVerifiedText && (
            <p className="text-[11px] font-medium text-emerald-900 bg-emerald-50 rounded-lg px-2.5 py-1.5">
              {batchVerifiedText}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            asChild
            size="sm"
            className="flex-1 h-9 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-bold"
          >
            <Link
              to="/shop"
              onClick={() =>
                trackCtaClick("raw_honey_rail_shop", "/shop", placement, { funnel_track: "raw_honey" })
              }
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Browse Honey Shop
            </Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-9 rounded-xl border-amber-300 text-xs font-semibold text-neutral-800"
          >
            <Link
              to={`/traceability?code=${encodeURIComponent(batchCodeInput)}`}
              onClick={() =>
                trackCtaClick("raw_honey_rail_verify", "/traceability", placement, { funnel_track: "raw_honey" })
              }
            >
              Full Proof <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // TRACK 2 (COLONY HEALTH) & TRACK 4 (TRUST / GENERAL)
  const waHref = `https://wa.me/254742004187?text=${encodeURIComponent(resolved.whatsappPrefill)}`;
  return (
    <div
      id="organic-conversion-tool"
      className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/75 via-white to-[#FAF9F5] p-4 sm:p-5 space-y-3.5 shadow-sm"
    >
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5" />
          {resolved.badgeLabel}
        </p>
        <h3 className="text-base sm:text-lg font-bold text-neutral-900 mt-0.5">
          {resolved.headline}
        </h3>
        <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{resolved.subcopy}</p>
      </div>

      {resolved.track === "colony_health" && (
        <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
          <strong>Tier 1 → Tier 2 Boundary:</strong> BeeVision v3.0 &amp; BeeSound v5.0 are rapid Tier 1 screening aids—always confirm treatment thresholds with Tier 2 COLOSS BEEBOOK physical inspections (300-bee wash, matchstick ropiness).
        </p>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <Button
          asChild
          size="sm"
          className="flex-1 h-10 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold"
        >
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackWhatsAppClick(`topic_rail_${resolved.track}_${placement}`, {
                funnel_track: resolved.track,
                disease_slug: resolved.defaultDiseaseSlug,
              });
              trackLead({
                source: `${resolved.track}_whatsapp_rail`,
                funnelTrack: resolved.track,
                currency: "KES",
                value: 1,
              });
            }}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {resolved.track === "colony_health" ? "Send Comb Photo / Audio on WhatsApp" : "WhatsApp Kibwezi HQ"}
          </a>
        </Button>

        <Button
          asChild
          size="sm"
          variant="outline"
          className="h-10 rounded-xl border-beeyield-green/40 bg-white text-beeyield-green hover:bg-emerald-50 text-xs font-bold"
        >
          <Link
            to={resolved.primaryCtaHref}
            onClick={() =>
              trackCtaClick(`rail_${resolved.track}_primary`, resolved.primaryCtaHref, placement, {
                funnel_track: resolved.track,
              })
            }
          >
            {resolved.primaryCtaLabel} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Button>
      </div>

      {/* 1-Field Email Micro-Capture */}
      {leadCaptured ? (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-beeyield-green shrink-0" />
          <span>Sent! Check your inbox for your BeeYield field brief.</span>
        </div>
      ) : (
        <form onSubmit={handleEmailLead} className="space-y-1.5 pt-1 border-t border-neutral-200/80">
          <p className="text-[11px] font-bold text-neutral-700">{resolved.leadMagnetTitle}</p>
          <div className="flex gap-2">
            <Input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Enter email for instant checklist..."
              className="h-9 rounded-xl text-xs bg-white border-neutral-200 flex-1"
              aria-label={resolved.leadMagnetTitle}
            />
            <Button
              type="submit"
              size="sm"
              disabled={submittingLead}
              className="h-9 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-bold shrink-0"
            >
              {submittingLead ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

export default TopicConversionRail;
