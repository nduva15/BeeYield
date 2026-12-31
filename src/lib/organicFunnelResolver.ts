import { resolveCropProfileKey } from "@/data/pollinationEstimatorConfig";

export type OrganicFunnelTrack =
  | "pollination"
  | "colony_health"
  | "raw_honey"
  | "trust_general";

export interface OrganicFunnelContext {
  routeType: "blog" | "trust" | "crop" | "county" | "disease" | "floral_honey";
  slug?: string;
  category?: string;
  title?: string;
  defaultCropSlug?: string;
  defaultCountySlug?: string;
}

export interface ResolvedOrganicFunnel {
  track: OrganicFunnelTrack;
  defaultCropSlug?: string;
  defaultCountySlug?: string;
  defaultDiseaseSlug?: string;
  defaultFloralSlug?: string;
  badgeLabel: string;
  headline: string;
  subcopy: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  mobilePillText: string;
  whatsappPrefill: string;
  leadMagnetTitle: string;
  leadSourceKey: string;
}

function inferCropFromSlugOrTitle(text: string): string | undefined {
  const hay = text.toLowerCase();
  if (/mango/.test(hay)) return "mango";
  if (/avocado|hass/.test(hay)) return "avocado";
  if (/macadamia/.test(hay)) return "macadamia";
  if (/orange|pixie/.test(hay)) return "oranges";
  if (/citrus|lemon|lime/.test(hay)) return "citrus";
  if (/sunflower/.test(hay)) return "sunflower";
  if (/watermelon|melon|cucurbit/.test(hay)) return "watermelon";
  if (/bean|legume/.test(hay)) return "beans";
  if (/onion/.test(hay)) return "onions";
  if (/tomato/.test(hay)) return "tomatoes";
  if (/maize/.test(hay)) return "maize";
  if (/sisal/.test(hay)) return "sisal";
  if (/vegetable|horticult/.test(hay)) return "vegetables";
  return undefined;
}

export function resolveOrganicFunnel(ctx: OrganicFunnelContext): ResolvedOrganicFunnel {
  const cat = (ctx.category || "").toLowerCase();
  const slug = (ctx.slug || "").toLowerCase();
  const text = `${slug} ${ctx.title || ""}`;

  let track: OrganicFunnelTrack = "trust_general";

  if (ctx.routeType === "crop" || ctx.routeType === "county") {
    track = "pollination";
  } else if (ctx.routeType === "disease") {
    track = "colony_health";
  } else if (ctx.routeType === "floral_honey") {
    track = "raw_honey";
  } else if (ctx.routeType === "blog") {
    if (cat.includes("honey") || /honey|traceabil|moisture|adulterat|acacia/.test(text)) {
      track = "raw_honey";
    } else if (
      cat.includes("health") ||
      cat.includes("iot") ||
      /varroa|disease|pest|mite|foulbrood|nosema|beetle|wax-moth|abscond|beesound|beevision|sensor|ceba/.test(text)
    ) {
      track = "colony_health";
    } else if (
      cat.includes("pollination") ||
      cat.includes("orchard") ||
      cat.includes("crop") ||
      /pollination|yield|mango|avocado|citrus|sunflower|fpa|bloom|drip-irrigation|orchard|farm/.test(text)
    ) {
      track = "pollination";
    } else {
      track = "trust_general";
    }
  } else if (ctx.routeType === "trust") {
    if (cat.includes("honey") || /honey|pure|adulterat/.test(text)) {
      track = "raw_honey";
    } else if (cat.includes("ai") || cat.includes("methodology") || /sensor|ai|beesound|beevision|varroa|coloss/.test(text)) {
      track = "colony_health";
    } else if (cat.includes("pollination") || /pollination|hives-per-acre|mango|yield|spray|cost/.test(text)) {
      track = "pollination";
    } else {
      track = "trust_general";
    }
  }

  const inferredCrop =
    resolveCropProfileKey(ctx.defaultCropSlug) ||
    (ctx.routeType === "crop" ? resolveCropProfileKey(ctx.slug) : undefined) ||
    inferCropFromSlugOrTitle(text) ||
    "mango";

  const inferredCounty =
    ctx.defaultCountySlug || (ctx.routeType === "county" ? ctx.slug : undefined) || "makueni";

  if (track === "pollination") {
    const qs = new URLSearchParams({ crop: inferredCrop, county: inferredCounty });
    return {
      track,
      defaultCropSlug: inferredCrop,
      defaultCountySlug: inferredCounty,
      badgeLabel: "Free Kenya Hive & Bloom Planner",
      headline: "Calculate Active Frames Per Acre",
      subcopy:
        "Size strong graded Langstroth colonies, bloom entry timing, and 12h spray-guard coordination — no login required.",
      primaryCtaLabel: "Plan My Orchard Hives",
      primaryCtaHref: `/pollination-request?${qs.toString()}`,
      mobilePillText: "Calc Hives & FPA",
      whatsappPrefill: `Hello BeeYield Agronomy, I'm reading your guide (${ctx.title || slug || "pollination"}) and would like a custom frames-per-acre pollination quote.`,
      leadMagnetTitle: "Get Written Custom Quote & Bloom Checklist (24h)",
      leadSourceKey: "fpa_planner_micro_lead",
    };
  }

  if (track === "colony_health") {
    return {
      track,
      defaultDiseaseSlug: ctx.routeType === "disease" ? ctx.slug : undefined,
      badgeLabel: "Tier 1 AI Screening → Tier 2 COLOSS IPM",
      headline: "Screen Your Hive Free on WhatsApp",
      subcopy:
        "Send a brood frame photo or 10-second hive audio clip for BeeVision v3.0 / BeeSound v5.0 Tier 1 screening, paired with COLOSS BEEBOOK confirmation.",
      primaryCtaLabel: "Try Ceba AI & BeeSound Free",
      primaryCtaHref: "/whatsapp",
      mobilePillText: "Screen Hive Free",
      whatsappPrefill: `Hi BeeYield Ceba AI, I'm checking my hive (${ctx.title || slug || "colony health"}) and would like Tier 1 screening & organic IPM steps.`,
      leadMagnetTitle: "Email Me This Organic IPM Protocol Card",
      leadSourceKey: "ipm_protocol_lead",
    };
  }

  if (track === "raw_honey") {
    return {
      track,
      defaultFloralSlug: ctx.routeType === "floral_honey" ? ctx.slug : undefined,
      badgeLabel: "Verified Raw Kibwezi Honey · VAT Inclusive",
      headline: "Order QR-Traceable Raw Honey",
      subcopy:
        "843.0 kg across 423 verified batches · Cold-extracted <35 °C · 16.8% 2026 avg moisture · Guest M-Pesa Express Checkout.",
      primaryCtaLabel: "Express Order Raw Honey",
      primaryCtaHref: "/shop",
      mobilePillText: "Order KES 500 Jar",
      whatsappPrefill: `Hi BeeYield Honey Desk, I'm reading about ${ctx.title || "raw Kibwezi honey"} and want to order or verify a jar.`,
      leadMagnetTitle: "Verify a Jar or Order With M-Pesa",
      leadSourceKey: "raw_honey_rail_lead",
    };
  }

  return {
    track: "trust_general",
    badgeLabel: "Verified Kibwezi Operations (2020–2026)",
    headline: "140+ Hives · 105+ Acres · 21 IoT Units",
    subcopy:
      "Get our 2020–2026 Kibwezi Field Proof & Kenya Bloom Calendar, or speak directly with our agronomy team.",
    primaryCtaLabel: "Book Orchard Pollination",
    primaryCtaHref: "/pollination-request",
    mobilePillText: "Free Hive Plan",
    whatsappPrefill: `Hello BeeYield Kibwezi HQ, I'm reviewing ${ctx.title || "BeeYield operations"} and have a question.`,
    leadMagnetTitle: "Get 2020–2026 Kibwezi Field Proof & Bloom Calendar",
    leadSourceKey: "trust_proof_lead",
  };
}
