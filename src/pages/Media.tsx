import React, { useEffect, useState } from "react";
import { useLocation, Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Box,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Droplets,
  FileCheck,
  Layers,
  MapPin,
  QrCode,
  Radio,
  Scale,
  ShieldCheck,
  Sprout,
  Truck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import {
  HIVE_TO_HONEY_VALUE_CHAIN,
} from "@/lib/traceabilityNarrative";
import { BLOG_POSTS } from "@/data/blogPosts";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HowWeDoItSection } from "@/components/media/HowWeDoItSection";
import { ALL_APIARY_PHOTOS, type ApiaryPhoto } from "@/data/apiaryPhotos";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import { cn } from "@/lib/utils";

type MediaTab = "bee" | "honey";
type FieldCategory = "all" | "in-hive" | "in-land" | "farms" | "dashboards";
type ApiaryFilterCategory = "all" | ApiaryPhoto["category"];

const SITE_ORIGIN = "https://www.beeyield.com";

const IMAGE_DIMS_MAP: Record<string, [number, number]> = {
  "/images/story/apisense-bees-closeup-2.png": [461, 1024],
  "/images/story/apisense-bees-cluster-1.png": [461, 1024],
  "/images/beehub/queen-product-detail.png": [1024, 682],
  "/images/pollination/hive-scale-loadcell.png": [1024, 461],
  "/images/pollination/beeyield-apisense-gateway-field.png": [461, 1024],
  "/images/pollination/mango-orchard-pink-panicles.png": [461, 1024],
  "/images/pollination/orange-heavy-fruiting-branches.jpg": [461, 1024],
  "/images/pollination/maize-vegetable-intercrop-drip.jpg": [1024, 461],
  "/images/dashboard/dashboard-hive-telemetry.png": [1024, 353],
  "/images/dashboard/dashboard-beeyield-ai.png": [940, 672],
  "/images/pollination/mango-pollination-fruitlet-set.jpg": [461, 1024],
  "/images/pollination/orange-citrus-orchard.jpg": [1024, 461],
  "/images/pollination/maize-field-panorama-mountain.png": [1024, 461],
  "/images/pollination/mango-orange-farm-wide.jpg": [1024, 461],
  "/images/apiary/beeyield-apiary-29.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-34.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-41.jpg": [768, 1024],
  "/images/products/beeyield_honey_500g.png": [1024, 1024],
  "/images/beehub/deployed-hive-bees.jpg": [937, 625],
  "/images/blog/mango-flower-branch.jpg": [461, 1024],
  "/images/blog/mango-panicles-close.jpg": [461, 1024],
  "/images/blog/mango-tree-full-bloom.jpg": [461, 1024],
  "/images/blog/mango-young-fruit-set.jpg": [461, 1024],
  "/images/pollination/apisense-internal-sensor-probe.png": [461, 1024],
  "/images/pollination/apisense-sensor-comb-inspection.png": [461, 1024],
  "/images/pollination/hive-comb-inspection-6.png": [461, 1024],
  "/images/pollination/mango-bloom-pollination.jpg": [1024, 461],
  "/images/story/hives/apiary-langstroth-row.jpg": [1024, 770],
};

const APIARY_768_FILES = new Set([
  "/images/apiary/beeyield-apiary-02.jpg",
  "/images/apiary/beeyield-apiary-13.jpg",
  "/images/apiary/beeyield-apiary-14.jpg",
  "/images/apiary/beeyield-apiary-41.jpg",
]);

function getImageDims(src: string): { width: number; height: number } {
  if (IMAGE_DIMS_MAP[src]) {
    const [width, height] = IMAGE_DIMS_MAP[src];
    return { width, height };
  }
  if (src.startsWith("/images/apiary/")) {
    return APIARY_768_FILES.has(src)
      ? { width: 768, height: 1024 }
      : { width: 771, height: 1024 };
  }
  return { width: 1024, height: 768 };
}

interface FieldDispatch {
  id: string;
  title: string;
  category: Exclude<FieldCategory, "all">;
  categoryLabel: string;
  hardwareOrCrop: string;
  location: string;
  date: string;
  image: string;
  thumbLabel: string;
  summary: string;
  telemetryInsight: string;
  highlights: string[];
  linkTo: string;
  linkLabel: string;
}

interface CropHighlight {
  id: string;
  crop: string;
  scientificName: string;
  locations: string;
  image: string;
  badge: string;
  summary: string;
  metrics: { label: string; value: string }[];
  notes: string[];
}

interface HoneyDispatch {
  id: string;
  title: string;
  location: string;
  batchReference: string;
  category: string;
  badge: string;
  description: string;
  image: string;
  thumbLabel: string;
  highlights: string[];
  qualityGuarantee: string;
}

const KEY_METRICS = [
  {
    value: "105+ Acres",
    label: "Makueni Partner Farms",
    detail: "Mango, citrus, maize, vegetables & agroforestry",
  },
  {
    value: "21 IoT Devices",
    label: "20 Apisense + 1 PLIP",
    detail: "20 Apisense in-hive + 1 PLIP active in Makueni since June 2026",
  },
  {
    value: "140+ Hives",
    label: "QR-Tracked Colonies",
    detail: "KIB-001 to KIB-140 in Kibwezi & Makueni",
  },
  {
    value: "9 to 18%",
    label: "Observed Mango Lift",
    detail: "Alongside 50+ trained Makueni farmers",
  },
];

const FIELD_DISPATCHES: FieldDispatch[] = [
  {
    id: "apisense-vitalsensor-field",
    title: "Apisense VitalSensor Live Inside a Makueni Colony",
    category: "in-hive",
    categoryLabel: "In-Hive Sensing (Apisense)",
    hardwareOrCrop: "Apisense VitalSensor • 20 Active Units",
    location: "Kibwezi & Makueni County",
    date: "June 2026 to Present",
    image: "/images/story/apisense-bees-closeup-2.png",
    thumbLabel: "Apisense IoT",
    summary:
      "Through BeeYield's official June 2026 partnership with Apisense (Poland), 20 biocompatible in-hive Apisense VitalSensor IoT devices are operating continuously inside working African honey bee colonies across Makueni County.",
    telemetryInsight:
      "Up to 95% disease recognition and 85% spread prediction in laboratory validation (Stasiowska et al., Sensors 2026, DOI: 10.3390/s26227162) for Foulbrood, Nosema, and Varroa stress, now field-validated in Makueni with zero disruption to comb building.",
    highlights: [
      "BeeYield does not build in-hive hardware. In-hive sensing is delivered via Apisense",
      "Validated in both modern Langstroth hives and traditional Kenyan log hives",
      "Tracks brood temperature (34 to 36°C target), humidity, and internal acoustics 24/7",
    ],
    linkTo: "/diseases",
    linkLabel: "Explore Colony Health",
  },
  {
    id: "apisense-cluster-thermoregulation",
    title: "Zero-Disruption Brood Clustering Around Active IoT Device",
    category: "in-hive",
    categoryLabel: "In-Hive Sensing (Apisense)",
    hardwareOrCrop: "Colony Health & Brood Thermoregulation",
    location: "Kibwezi Apiary Yard, Makueni",
    date: "2026 Field Validation",
    image: "/images/story/apisense-bees-cluster-1.png",
    thumbLabel: "Brood Cluster",
    summary:
      "Worker bees cluster naturally directly across the biocompatible Apisense sensor enclosure inside the brood chamber, enabling continuous thermal and acoustic screening under 38°C dryland conditions.",
    telemetryInsight:
      "Detects brood chilling, dryland heat stress (>40°C), and pre-swarming signatures days before visual symptoms appear during manual inspections.",
    highlights: [
      "Continuous non-invasive monitoring replaces disruptive weekly hive openings",
      "Early warnings routed directly into BeeYield Cloud and Ceba AI",
      "Protects pollination colony strength through peak mango and citrus bloom",
    ],
    linkTo: "/precision-pollination",
    linkLabel: "Explore In Hive",
  },
  {
    id: "plip-intelligent-hives-hardware",
    title: "PLIP In-Land Station & Intelligent Hives Data",
    category: "in-land",
    categoryLabel: "In-Land & Data",
    hardwareOrCrop: "PLIP Platform • Intelligent Hives Hardware",
    location: "Makueni Orchard Corridors",
    date: "2026 Deployment",
    image: "/images/beehub/queen-product-detail.png",
    thumbLabel: "PLIP Hardware",
    summary:
      "BeeYield's Pollination & Land Intelligence Platform (PLIP) pairs field-level environmental sensing with rugged hardware from Intelligent Hives (Poland) to guide hive placement, bloom timing, and nectar-flow weight tracking.",
    telemetryInsight:
      "Combines ambient microclimate data, solar-powered LTE-M / NB-IoT uplinks, and IP66 weatherproof enclosures built for remote semi-arid commercial farms.",
    highlights: [
      "PLIP is BeeYield's in-land pollination intelligence platform (distinct from in-hive sensors)",
      "Up to 5 months solar + battery autonomy with GPS anti-theft protection",
      "Supports calibrated hives-per-acre deployment across Makueni County farms",
    ],
    linkTo: "/in-land-pollination",
    linkLabel: "Explore In Land",
  },
  {
    id: "under-hive-loadcell-scale",
    title: "Weight Scale & Solar Gateway",
    category: "in-land",
    categoryLabel: "In-Land & Data",
    hardwareOrCrop: "Intelligent Hives Scale (150 kg / 0.1 kg)",
    location: "Makueni County Orchard Apiary",
    date: "2026 Field Deployment",
    image: "/images/pollination/hive-scale-loadcell.png",
    thumbLabel: "Hive Scale",
    summary:
      "Weight scales under the hive track daily colony mass gains during nectar flow, foraging departure drops, and harvest readiness at 0.1 kg resolution without lifting the hive.",
    telemetryInsight:
      "Paired with solar LTE gateways to log net nectar gain per day and confirm when colonies have sufficient surplus for BeeYield's 50/50 ethical harvest rule.",
    highlights: [
      "Measures up to 150 kg gross hive weight at 0.1 kg resolution",
      "2 active precision scales and 1 in-land station deployed alongside the 20-device IoT fleet",
      "Streams weight curves directly into BeeYield Cloud",
    ],
    linkTo: "/partners",
    linkLabel: "Meet Our Hardware Partners",
  },
  {
    id: "solar-lte-field-uplink",
    title: "Solar LTE Apiary Gateway in Dryland Makueni",
    category: "in-land",
    categoryLabel: "In-Land & Data",
    hardwareOrCrop: "Solar IoT Device & Antenna",
    location: "Kibwezi, Makueni County",
    date: "2026 Field Deployment",
    image: "/images/pollination/beeyield-apisense-gateway-field.png",
    thumbLabel: "Solar Gateway",
    summary:
      "Off-grid solar data gateways aggregate in-hive and apiary-level readings across remote Makueni dryland orchards and transmit encrypted packets over cellular networks.",
    telemetryInsight:
      "Eliminates Wi-Fi dependency in rural agricultural corridors while maintaining reliable uplinks across seasonal heat and dust.",
    highlights: [
      "Solar MPPT charging built for East African dryland irradiance",
      "Multi-hive radio aggregation feeding a single cellular uplink",
      "Real-time heartbeat monitoring for device uptime and battery voltage",
    ],
    linkTo: "/in-land-pollination",
    linkLabel: "See In-Land Architecture",
  },
  {
    id: "makueni-mango-panicle-bloom",
    title: "Peak Mango Panicle Bloom Across Makueni Orchards",
    category: "farms",
    categoryLabel: "Makueni Farms & Blooms",
    hardwareOrCrop: "Mangifera indica • Active Pollination",
    location: "Kalakalya, Mbuinzau & Kibarani, Makueni",
    date: "2026 Flowering Season",
    image: "/images/pollination/mango-orchard-pink-panicles.png",
    thumbLabel: "Mango Bloom",
    summary:
      "Hives are positioned along orchard windbreaks at 10 to 15% panicle opening so peak foraging coincides with receptive mango blossoms across partner farms in Makueni County.",
    telemetryInsight:
      "Field deployments in Makueni mango orchards have recorded 9 to 18% observed yield increases alongside stronger early fruitlet retention.",
    highlights: [
      "Synchronized hive arrival timed to panicle anthesis windows",
      "Reduces blossom drop caused by insufficient insect pollination",
      "Backed by colony strength checks prior to orchard placement",
    ],
    linkTo: "/crops-we-pollinate",
    linkLabel: "Explore Pollination Intelligence",
  },
  {
    id: "makueni-citrus-fruiting",
    title: "Citrus & Orange Orchards Under Precision Pollination",
    category: "farms",
    categoryLabel: "Makueni Farms & Blooms",
    hardwareOrCrop: "Citrus × sinensis • Orchard Pollination",
    location: "Kiunduani & Kaunguni, Makueni",
    date: "2026 Harvest Cycle",
    image: "/images/pollination/orange-heavy-fruiting-branches.jpg",
    thumbLabel: "Citrus Groves",
    summary:
      "Dense citrus flowering attracts concentrated honey bee foraging across irrigated Makueni groves, supporting even fruit sizing and high-value citrus blossom honey.",
    telemetryInsight:
      "PLIP microclimate tracking helps time morning pollination activity when relative humidity and temperature maximize pollen viability.",
    highlights: [
      "Even fruit sizing and improved juice yield across commercial citrus rows",
      "Zero harsh pesticide sprays coordinated with growers during active bloom",
      "Dual revenue value: orchard crop set plus traceable citrus honey",
    ],
    linkTo: "/crops-we-pollinate",
    linkLabel: "View Crop Programs",
  },
  {
    id: "makueni-drip-vegetable-maize",
    title: "Drip-Irrigated Horticulture & Mixed Cropping Corridors",
    category: "farms",
    categoryLabel: "Makueni Farms & Blooms",
    hardwareOrCrop: "Vegetables, Beans, Maize & Sunflower",
    location: "Mbuinzau, Ndeini & Kibwezi, Makueni",
    date: "2026 Growing Season",
    image: "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    thumbLabel: "Mixed Farms",
    summary:
      "Mixed Makueni farms intercropping horticultural beds, beans, sunflower, and maize rely on steady pollinator presence and native floral buffers across semi-arid seasons.",
    telemetryInsight:
      "Multi-crop forage sequencing keeps honey bee colonies active year-round between major mango and citrus flowering peaks.",
    highlights: [
      "Part of BeeYield's 105+ contracted acres in Makueni County",
      "Supports bean pod fill, vegetable seed set, and sunflower head pollination",
      "Paired with 50+ trained local beekeepers and partner growers",
    ],
    linkTo: "/pollination-request",
    linkLabel: "Book Farm Assessment",
  },
  {
    id: "beeyield-telemetry-dashboard",
    title: "BeeYield Cloud Live Hive Data & Microclimate View",
    category: "dashboards",
    categoryLabel: "Dashboards & Ceba AI",
    hardwareOrCrop: "BeeYield Cloud • Data Streams",
    location: "Live Cloud Platform",
    date: "2026 Platform Release",
    image: "/images/dashboard/dashboard-hive-telemetry.png",
    thumbLabel: "Data UI",
    summary:
      "Unified data dashboard ingesting live Apisense in-hive readings, Intelligent Hives scale curves, and Open-Meteo 10-minute orchard weather data in one operator view.",
    telemetryInsight:
      "Turns raw temperature, humidity, acoustic, and mass time-series into clear colony health scores and actionable farm alerts.",
    highlights: [
      "Tracks brood stability, weight trends, and disease risk flags per hive",
      "Integrates local Makueni weather forecasts for foraging window planning",
      "Exportable pollination logs for partner farms and ESG reporting",
    ],
    linkTo: "/precision-pollination",
    linkLabel: "See Platform Capabilities",
  },
  {
    id: "ceba-ai-diagnostics",
    title: "Ceba AI Beekeeping Assistant & Acoustic Diagnostics",
    category: "dashboards",
    categoryLabel: "Dashboards & Ceba AI",
    hardwareOrCrop: "Ceba AI • Disease & Biosecurity Engine",
    location: "BeeYield Software Stack",
    date: "2026 Platform Release",
    image: "/images/dashboard/dashboard-beeyield-ai.png",
    thumbLabel: "Ceba AI",
    summary:
      "Ceba AI is BeeYield's dedicated AI beekeeping assistant, combining real-time apicultural guidance, on-device sound analysis, and a 25-disease reference library.",
    telemetryInsight:
      "Guides field technicians and partner beekeepers through rapid symptom triage, Varroa/Foulbrood biosecurity rules, and seasonal feeding or swarm-prevention protocols.",
    highlights: [
      "Built-in 25 bee disease library with strict biosecurity rules",
      "Browser-based colony sound analysis plus live weather awareness",
      "Designed for East African beekeeping conditions in Makueni County",
    ],
    linkTo: "/diseases",
    linkLabel: "Explore Colony Health & AI",
  },
];

const CROP_HIGHLIGHTS: CropHighlight[] = [
  {
    id: "mangoes",
    crop: "Mango Orchards",
    scientificName: "Mangifera indica",
    locations: "Kalakalya, Mbuinzau & Kibarani • Makueni County",
    image: "/images/pollination/mango-pollination-fruitlet-set.jpg",
    badge: "Primary Commercial Crop",
    summary:
      "Mango panicles carry thousands of tiny flowers that depend on timely insect visits during short anthesis windows. BeeYield deploys strong colonies along Makueni orchard edges as panicles open, verified by Apisense in-hive health data.",
    metrics: [
      { label: "Observed Yield Lift", value: "9 to 18%" },
      { label: "Active Region", value: "Makueni" },
      { label: "Bloom Timing", value: "10 to 15% Open" },
    ],
    notes: [
      "Calibrated hives-per-acre density mapped to mature tree canopy size",
      "Continuous colony strength and brood checks before and during bloom",
      "Coordinated spray-free flowering protocols with orchard managers",
    ],
  },
  {
    id: "citrus",
    crop: "Oranges & Citrus",
    scientificName: "Citrus × sinensis",
    locations: "Kiunduani, Kaunguni & Kibarani • Makueni County",
    image: "/images/pollination/orange-citrus-orchard.jpg",
    badge: "Dual Pollination + Honey",
    summary:
      "Commercial orange and citrus blocks in Makueni benefit from sustained bee visitation for uniform fruit development while producing aromatic monofloral citrus blossom honey tracked from hive to jar.",
    metrics: [
      { label: "Honey Grade", value: "Monofloral" },
      { label: "Extraction Temp", value: "< 35°C" },
      { label: "Colony Reserve", value: "50 / 50" },
    ],
    notes: [
      "Supports uniform fruit set and market-grade sizing across citrus rows",
      "PLIP microclimate tracking monitors morning foraging temperatures",
      "Surplus citrus honey cold-spun and QR-serialized at Kibwezi Center",
    ],
  },
  {
    id: "maize",
    crop: "Maize & Sunflower Blocks",
    scientificName: "Zea mays & Helianthus annuus",
    locations: "Mbuinzau, Kiunduani & Ndeini • Makueni County",
    image: "/images/pollination/maize-field-panorama-mountain.png",
    badge: "Dryland Field Crops",
    summary:
      "Across open Makueni dryland farms, sunflower relies directly on honey bee pollination for full seed-head fill, while bordering maize pollen flows provide essential protein forage that keeps colonies strong between tree blooms.",
    metrics: [
      { label: "Network Footprint", value: "105+ Acres" },
      { label: "Forage Role", value: "Seed + Pollen" },
      { label: "Weather Sync", value: "10-Min" },
    ],
    notes: [
      "Sunflower pollination improves head fill and oil-seed uniformity",
      "Seasonal pollen corridors reduce dry-season colony nutrition stress",
      "Tracked via PLIP in-land field maps and colony weight scales",
    ],
  },
  {
    id: "vegetables",
    crop: "Horticulture, Vegetables & Beans",
    scientificName: "Phaseolus vulgaris & Mixed Horticulture",
    locations: "Kalakalya, Ndeini & Kibwezi • Makueni County",
    image: "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    badge: "Irrigated Smallholder Farms",
    summary:
      "Drip-irrigated vegetable and bean plots in Makueni County gain consistent pollinator visitation for fuller pod set, healthier flowering vegetables, and resilient smallholder farm incomes.",
    metrics: [
      { label: "Farmers Trained", value: "50+" },
      { label: "County Focus", value: "Makueni Only" },
      { label: "Spray Safety", value: "Zero-Harm" },
    ],
    notes: [
      "Supports pod development on beans and pollination of fruiting vegetables",
      "Pairs pollination placement with farmer training on pollinator-safe IPM",
      "Extends floral diversity around nearby mango and citrus orchards",
    ],
  },
  {
    id: "restoration",
    crop: "Agroforestry & Habitat Restoration",
    scientificName: "Acacia & Indigenous Dryland Flora",
    locations: "Kibwezi & Kavita • Makueni County",
    image: "/images/pollination/mango-orange-farm-wide.jpg",
    badge: "Conservation & ESG",
    summary:
      "Healthy pollinators depend on native tree corridors. BeeYield links commercial pollination and raw honey traceability with indigenous tree planting and habitat protection across Makueni drylands.",
    metrics: [
      { label: "Trees Planted", value: "2,500+" },
      { label: "Managed Hives", value: "140+" },
      { label: "Harvest Model", value: "50 / 50" },
    ],
    notes: [
      "Acacia and native dryland flowering corridors anchor wild nectar flows",
      "Biocompatible Apisense sensors validated in both Langstroth and traditional log hives",
      "Directly linked to BeeYield's ESG and biodiversity stewardship commitments",
    ],
  },
];

const HONEY_DISPATCHES: HoneyDispatch[] = [
  {
    id: "kibwezi-hive-registry",
    title: "QR-Tagged Hives in Wild Acacia & Orchard Corridors",
    location: "Kibwezi & Makueni County",
    batchReference: "Hives KIB-001 to KIB-140",
    category: "Origin & Hive Registry",
    badge: "140+ Tracked Hives",
    description:
      "Every managed hive across BeeYield's Makueni yards carries an individual identifier linking floral season, apiary coordinates, and colony health history directly to each harvest batch.",
    image: "/images/apiary/beeyield-apiary-29.jpg",
    thumbLabel: "Hive Registry",
    highlights: [
      "140+ tracked hives operating across Kibwezi and Makueni County",
      "Seasonal floral logging across Acacia, Mango, and Citrus blooms",
      "20 hives instrumented with Apisense VitalSensor IoT devices for colony health verification",
    ],
    qualityGuarantee:
      "100% single-origin Makueni honey, never blended with imported or unverified bulk syrups.",
  },
  {
    id: "cold-centrifugal-extraction",
    title: "Gentle Cold Extraction Below 35°C",
    location: "Kibwezi Regional Collection Center, Makueni",
    batchReference: "423 Verified Batches • 843.0 kg",
    category: "Cold Extraction",
    badge: "Cold Spun (<35°C)",
    description:
      "Capped honey frames are weighed and cold-spun in food-grade stainless steel extractors below 35°C. No boiling, pasteurization, or ultra-filtration keeps natural enzymes and floral aroma intact.",
    image: "/images/apiary/beeyield-apiary-34.jpg",
    thumbLabel: "Cold Extraction",
    highlights: [
      "843.0 kg of certified raw honey tracked across 423 verified batches",
      "Natural moisture verified below 18% before sealing",
      "Direct, fair M-Pesa payouts to participating Makueni beekeepers",
    ],
    qualityGuarantee:
      "Raw, unheated honey with 0% added sugar, corn syrup, or artificial dilution.",
  },
  {
    id: "ethical-50-50-harvest",
    title: "The 50/50 Bee-First Harvest Standard",
    location: "Kibwezi Apiary Yards, Makueni",
    batchReference: "50% Harvested • 50% Left for Bees",
    category: "Ethical Stewardship",
    badge: "50/50 Bee Promise",
    description:
      "We harvest only verified surplus honey and always leave half of the colony's stores inside the hive. Combined with weight scale readings, colonies stay nourished through dry seasons.",
    image: "/images/apiary/beeyield-apiary-41.jpg",
    thumbLabel: "50/50 Harvest",
    highlights: [
      "Equal honey reserve retained in every harvested hive",
      "Intelligent Hives load-cell scales help confirm surplus before harvest",
      "Protects colony survival and year-round pollination readiness",
    ],
    qualityGuarantee:
      "Ethical harvesting ensures strong, well-fed colonies ready for the next flowering cycle.",
  },
  {
    id: "qr-jar-traceability",
    title: "QR-Serialized Jars Verified from Hive to Kitchen",
    location: "Makueni Origin → Kenya Retail",
    batchReference: "Sample: BEE-2026-01-0420",
    category: "Digital Traceability",
    badge: "QR Verified",
    description:
      "Every sealed jar carries a scannable QR batch code connecting buyers to the exact Makueni apiary zone, floral source, harvest date, moisture reading, and 50/50 reserve record.",
    image: "/images/products/beeyield_honey_500g.png",
    thumbLabel: "QR Jar Seal",
    highlights: [
      "Instant mobile verification at /traceability with no app download required",
      "Full harvest, floral source, and cold-extraction timeline per batch",
      "Backed by 2,500+ trees planted alongside apiary conservation",
    ],
    qualityGuarantee:
      "Transparent digital records built to defeat honey adulteration with verifiable field proof.",
  },
];

const FEATURED_BLOG_SLUGS = [
  "beeyield-x-apisense-partnership-20-devices-live-in-field",
  "what-is-beeyield",
  "what-hive-temperature-tells-you-about-a-honey-bee-colony",
  "honey-traceability-building-trust-from-hive-to-home",
];

const CATEGORY_FILTERS: { id: FieldCategory; label: string }[] = [
  { id: "all", label: "All Field Media" },
  { id: "in-hive", label: "In-Hive (Apisense)" },
  { id: "in-land", label: "In-Land & Scales" },
  { id: "farms", label: "Makueni Farms" },
  { id: "dashboards", label: "Dashboards & Ceba AI" },
];

const APIARY_CATEGORY_FILTERS: { id: ApiaryFilterCategory; label: string }[] = [
  { id: "all", label: `All Photos (${ALL_APIARY_PHOTOS.length})` },
  { id: "story", label: "Origin & Story" },
  { id: "team", label: "Field Team" },
  { id: "in_land", label: "In-Land" },
  { id: "in_hive", label: "In-Hive" },
  { id: "diseases", label: "Biosecurity" },
  { id: "media", label: "Canopy Yards" },
  { id: "blogs", label: "Field Research" },
];

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "Are the photos on BeeYield's Media page real field assets from Makueni County?",
    answer:
      "Yes. All field media shows real BeeYield operations in Kibwezi and Makueni County, Kenya, including 20 live Apisense VitalSensor in-hive devices, 1 PLIP in-land station with Intelligent Hives load-cell scales, solar LTE gateways, 140+ QR-tagged hives, partner mango and citrus orchards, and Ceba AI dashboards.",
  },
  {
    question: "How does BeeYield verify its field hardware and honey traceability media?",
    answer:
      "BeeYield pairs biocompatible in-hive sensors from Apisense (Poland) and load-cell scales from Intelligent Hives (Poland) with BeeYield Cloud and Ceba AI. Honey batches are cold-extracted below 35°C with moisture below 18%, harvested under the 50/50 bee-first rule, and linked to scannable QR batch codes you can verify online.",
  },
  {
    question: "How many apiary and field photographs are included in the BeeYield archive?",
    answer:
      "The public Makueni County archive contains 41 documented apiary photographs covering traditional Kamba log hives, yellow Langstroth yards on raised anti-termite poles, galvanized predator guard sheets, dryland acacia forage corridors, and frontline beekeeper inspections, alongside 10 IoT and crop dispatches, 5 crop highlights, and 4 honey traceability records.",
  },
  {
    question: "Which IoT hardware partners appear in the BeeYield media gallery?",
    answer:
      "In-hive sensing is provided by Apisense (Poland), which supplied 20 VitalSensor units active inside Makueni colonies since June 2026. In-land station hardware and 150 kg under-hive load-cell scales (0.1 kg resolution) are supplied by Intelligent Hives (Poland) and integrated into BeeYield's PLIP platform and BeeYield Cloud.",
  },
  {
    question: "Which hive types are documented across Kibwezi and Makueni apiaries?",
    answer:
      "BeeYield works with both traditional hand-carved wooden log hives suspended high in mature acacia canopies and modern yellow Langstroth hives mounted on raised anti-termite wooden poles under timber shade roofs. Apisense sensors are validated inside both hive designs.",
  },
  {
    question: "How does BeeYield protect tree-hung colonies from honey badgers, ants, and termites?",
    answer:
      "Tree trunks supporting log hives are wrapped with galvanized tin or corrugated metal predator sheets to stop honey badgers and climbing lizards. Grease-coated suspension wires break safari ant trails, while Langstroth stands sit on elevated beams with zinc guards and grease barriers to block underground termites.",
  },
  {
    question: "What crops are shown under BeeYield managed pollination in Makueni County?",
    answer:
      "The media archive documents 105+ contracted acres across Makueni County including mango orchards (recording 9 to 18% observed yield lift), orange and citrus blocks, maize and sunflower fields, drip-irrigated vegetables and beans, and indigenous acacia agroforestry restoration plots.",
  },
  {
    question: "What does the 50/50 bee-first harvest standard shown in the honey gallery mean?",
    answer:
      "During every harvest at Kibwezi apiary yards, BeeYield removes only verified surplus honey and leaves 50% of colony stores inside the hive. Under-hive load-cell scale readings help confirm surplus weight before frames are pulled so colonies stay nourished across dry seasons.",
  },
  {
    question: "How can journalists or partners send press and media inquiries?",
    answer:
      "Journalists, researchers, and prospective partners can reach out via the BeeYield Contact page or email timothy@beeyield.com for interviews, field verification details, and press materials from Makueni County.",
  },
  {
    question: "Can I license or republish BeeYield field photography?",
    answer:
      "Yes, BeeYield welcomes responsible editorial and educational use with proper attribution to BeeYield. Please contact BeeYield before republishing or licensing field photography, hardware images, or dashboard screenshots for commercial or press use.",
  },
];

function buildImageGallerySchema() {
  const seen = new Set<string>();
  const images: Record<string, unknown>[] = [];

  const pushImage = (item: {
    src: string;
    name: string;
    description: string;
    caption: string;
    location: string;
  }) => {
    const contentUrl = item.src.startsWith("http")
      ? item.src
      : `${SITE_ORIGIN}${item.src.startsWith("/") ? item.src : `/${item.src}`}`;
    if (seen.has(contentUrl)) return;
    seen.add(contentUrl);
    images.push({
      "@type": "ImageObject",
      contentUrl,
      name: item.name,
      description: item.description,
      caption: item.caption,
      contentLocation: {
        "@type": "Place",
        name: item.location,
      },
      creditText: "BeeYield",
    });
  };

  FIELD_DISPATCHES.forEach((d) =>
    pushImage({
      src: d.image,
      name: d.title,
      description: d.summary,
      caption: `${d.title}. ${d.hardwareOrCrop}, ${d.location}.`,
      location: d.location,
    })
  );

  CROP_HIGHLIGHTS.forEach((c) =>
    pushImage({
      src: c.image,
      name: `${c.crop} Pollination in Makueni County`,
      description: c.summary,
      caption: `${c.crop} (${c.scientificName}) at ${c.locations}.`,
      location: c.locations,
    })
  );

  HONEY_DISPATCHES.forEach((h) =>
    pushImage({
      src: h.image,
      name: h.title,
      description: h.description,
      caption: `${h.title}. ${h.batchReference}, ${h.location}.`,
      location: h.location,
    })
  );

  ALL_APIARY_PHOTOS.forEach((p) =>
    pushImage({
      src: p.src,
      name: p.title,
      description: p.description,
      caption: p.alt || `${p.title}. ${p.subtitle} in ${p.location}, Kenya.`,
      location: `${p.location}, Kenya`,
    })
  );

  return {
    "@context": "https://schema.org",
    "@type": "ImageGallery",
    name: "BeeYield Makueni County Field & IoT Media Archive",
    dateModified: "2026-12-21",
    description:
      "Verified field photography of Apisense in-hive IoT devices, PLIP in-land pollination hardware, Makueni County orchards, Ceba AI dashboards, 41 Kibwezi apiary photos, and traceable raw honey extraction.",
    url: `${SITE_ORIGIN}/media`,
    publisher: {
      "@type": "Organization",
      name: "BeeYield",
      url: SITE_ORIGIN,
    },
    hasPart: images,
    image: images,
  };
}

const IMAGE_GALLERY_SCHEMA = buildImageGallerySchema();

const Media: React.FC = () => {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const initialTab: MediaTab =
    queryParams.get("tab") === "honey" || location.hash.includes("honey")
      ? "honey"
      : "bee";

  const [activeTab, setActiveTab] = useState<MediaTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<FieldCategory>("all");
  const [selectedDispatchId, setSelectedDispatchId] = useState<string>(
    FIELD_DISPATCHES[0].id
  );
  const [apiaryCategory, setApiaryCategory] = useState<ApiaryFilterCategory>("all");
  const [selectedHoneyIdx, setSelectedHoneyIdx] = useState(0);
  const [activeValueChainStep, setActiveValueChainStep] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("tab") === "honey" || location.hash.includes("honey")) {
      setActiveTab("honey");
    } else if (params.get("tab") === "bee" || params.get("tab") === "pollination") {
      setActiveTab("bee");
    }
  }, [location.search, location.hash]);

  const filteredDispatches =
    selectedCategory === "all"
      ? FIELD_DISPATCHES
      : FIELD_DISPATCHES.filter((item) => item.category === selectedCategory);

  const filteredApiaryPhotos =
    apiaryCategory === "all"
      ? ALL_APIARY_PHOTOS
      : ALL_APIARY_PHOTOS.filter((photo) => photo.category === apiaryCategory);

  const activeDispatch =
    filteredDispatches.find((item) => item.id === selectedDispatchId) ??
    filteredDispatches[0];

  const activeDispatchIndex = filteredDispatches.findIndex(
    (item) => item.id === activeDispatch.id
  );

  const handleCategoryChange = (cat: FieldCategory) => {
    setSelectedCategory(cat);
    const nextList =
      cat === "all"
        ? FIELD_DISPATCHES
        : FIELD_DISPATCHES.filter((item) => item.category === cat);
    if (nextList.length > 0) {
      setSelectedDispatchId(nextList[0].id);
    }
  };

  const featuredPosts = FEATURED_BLOG_SLUGS.map((slug) =>
    BLOG_POSTS.find((post) => post.slug === slug)
  ).filter((post): post is NonNullable<typeof post> => Boolean(post));

  const currentHoneyDispatch = HONEY_DISPATCHES[selectedHoneyIdx];
  const currentValueChainStage = HIVE_TO_HONEY_VALUE_CHAIN[activeValueChainStep];

  return (
    <BeeYieldPageShell>
      <SEO
        title="Field Media & Makueni Apiary Dispatches"
        description="BeeYield, your partner in pollination: 2026 Makueni field media with 21 IoT units, PLIP scales, 41 Kibwezi photos, 105+ acres & QR honey."
        keywords="BeeYield media, Makueni County pollination, Apisense VitalSensor Kenya, Intelligent Hives load cell scale, PLIP pollination platform, Ceba AI beekeeping, Kenya honey traceability"
        url="/media"
        modifiedTime="2026-12-21"
        image="/images/story/apisense-bees-closeup-2.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Field Media", path: "/media" },
        ]}
        faqs={PAGE_FAQS}
        schema={IMAGE_GALLERY_SCHEMA}
      />

      {/* Hero Section */}
      <section className="relative py-14 sm:py-16 md:py-24 overflow-x-clip border-b border-neutral-200 bg-white">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl text-center relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Field Media", path: "/media" },
            ]}
            className="mb-5 justify-center"
          />
          <p data-aeo-summary="true" className="sr-only">
            Verified 2026 BeeYield field photography from Kibwezi and Makueni County, Kenya: 21 live IoT units (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 Intelligent Hives load-cell scales), 140+ active hives, 105+ pollinated acres, Ceba AI dashboards, and 843.0 kg of QR-traceable raw honey across 423 batches.
          </p>
          {/* Primary Tab Switcher */}
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1.5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 shadow-sm mb-8 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("bee")}
              className={cn(
                "h-10 flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap",
                activeTab === "bee"
                  ? "bg-beeyield-green text-white shadow-sm"
                  : "text-neutral-700 hover:text-neutral-900"
              )}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span>IoT &amp; Pollination</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("honey")}
              className={cn(
                "h-10 flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap",
                activeTab === "honey"
                  ? "bg-beeyield-green text-white shadow-sm"
                  : "text-neutral-700 hover:text-neutral-900"
              )}
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>Honey Traceability</span>
            </button>
          </div>

          {activeTab === "bee" ? (
            <>
              <div className="mb-4">
                <Badge
                  variant="outline"
                  className="px-4 py-1.5 rounded-full text-beeyield-green border-beeyield-green/30 bg-beeyield-green/5 font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  Makueni County, Kenya · 2026 Field Operations
                </Badge>
              </div>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900 mb-6">
                Real Hardware, Live Hives &amp;{" "}
                <span className="text-beeyield-green">Makueni Farms</span>
              </h1>
              <p className="text-base sm:text-lg md:text-xl text-neutral-700 font-normal max-w-3xl mx-auto mb-8 leading-relaxed">
                Field documentation from BeeYield&apos;s active Makueni County footprint:
                21 live IoT devices (20 Apisense + 1 PLIP) operating since June 2026, PLIP in-land
                data and Intelligent Hives scales, Ceba AI dashboards, and 105+
                pollinated acres across Kibwezi and Makueni.
              </p>

              <div className="flex flex-wrap justify-center gap-2.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    document
                      .getElementById("field-dispatch-viewer")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  <Camera className="w-4 h-4" />
                  IoT &amp; Farm Gallery
                </Button>
                {[
                  { id: "how-we-do-it", label: "How We Do It" },
                  { id: "mangoes", label: "Mango" },
                  { id: "citrus", label: "Oranges & Citrus" },
                  { id: "maize", label: "Maize & Sunflower" },
                  { id: "vegetables", label: "Vegetables & Beans" },
                  { id: "apiary-photo-archive", label: "Apiary Archive (41)" },
                ].map((chip) => (
                  <Button
                    key={chip.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-neutral-200 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                    onClick={() =>
                      document
                        .getElementById(chip.id)
                        ?.scrollIntoView({ behavior: "smooth" })
                    }
                  >
                    {chip.label}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="mb-4">
                <Badge
                  variant="outline"
                  className="px-4 py-1.5 rounded-full text-beeyield-green border-beeyield-green/30 bg-beeyield-green/5 font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  Hive-to-Jar Proof · Kibwezi &amp; Makueni County
                </Badge>
              </div>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900 mb-6">
                Honey Traceability{" "}
                <span className="text-beeyield-green">Field Media</span>
              </h1>
              <p className="text-base sm:text-lg md:text-xl text-neutral-700 font-normal max-w-3xl mx-auto mb-8 leading-relaxed">
                Documenting every step from 140+ QR-tagged hives in Makueni County to
                cold-spun extraction below 35°C, 0% added sugar, and our 50/50 bee-first
                harvest reserve.
              </p>

              <div className="flex flex-wrap justify-center gap-2.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    document
                      .getElementById("honey-dispatches")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  <Camera className="w-4 h-4" />
                  Extraction &amp; Apiary Photos
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-neutral-200 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                  onClick={() =>
                    document
                      .getElementById("honey-value-chain")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  5-Step Value Chain
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-neutral-200 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                  onClick={() =>
                    document
                      .getElementById("honey-purity-defense")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Purity &amp; 50/50 Standard
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5"
                >
                  <Link to="/traceability">
                    <QrCode className="w-4 h-4" />
                    Verify a Batch
                  </Link>
                </Button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Verified 2026 Operational Metrics Strip */}
      <section className="py-10 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {KEY_METRICS.map((metric) => (
              <div
                key={metric.label}
                className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm"
              >
                <p className="text-2xl md:text-3xl font-bold text-neutral-900 tracking-tight">
                  {metric.value}
                </p>
                <p className="text-sm font-bold text-beeyield-green mt-1">
                  {metric.label}
                </p>
                <p className="text-xs text-neutral-600 font-normal mt-1 leading-relaxed">
                  {metric.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {activeTab === "bee" ? (
        <div id="bee-media-root">
          {/* Interactive IoT Hardware & Makueni Farm Dispatches */}
          <section
            id="field-dispatch-viewer"
            className="py-16 md:py-20 bg-white border-b border-neutral-200"
          >
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                <div className="max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                    Verified 2026 Field Photography
                  </p>
                  <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                    IoT Hardware, Farms & Live Dashboards
                  </h2>
                  <p className="text-base md:text-lg text-neutral-700 font-normal mt-3 leading-relaxed">
                    Inspect real field deployments from our Makueni County apiaries and
                    partner orchards, covering Apisense in-hive IoT devices, PLIP &amp;
                    Intelligent Hives hardware, blooming crops, and BeeYield Cloud.
                  </p>
                </div>

                {/* Category Filter Pills */}
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => handleCategoryChange(filter.id)}
                      className={cn(
                        "h-10 px-3.5 rounded-xl text-xs font-bold border transition-all whitespace-nowrap",
                        selectedCategory === filter.id
                          ? "bg-beeyield-green text-white border-beeyield-green"
                          : "bg-[#FAFAF8] text-neutral-700 border-neutral-200 hover:border-beeyield-green hover:text-beeyield-green"
                      )}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spotlight Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start bg-[#FAFAF8] border border-neutral-200 rounded-3xl p-4 sm:p-6 md:p-8 shadow-sm">
                {/* Main Photo */}
                <div className="lg:col-span-7 space-y-4 min-w-0">
                  <figure className="rounded-2xl overflow-hidden border border-neutral-200 bg-white shadow-sm">
                    <div className="relative aspect-[16/10] bg-neutral-100 overflow-hidden">
                      <img
                        src={activeDispatch.image}
                        alt={`${activeDispatch.title} in ${activeDispatch.location}, Kenya (${activeDispatch.hardwareOrCrop})`}
                        width={getImageDims(activeDispatch.image).width}
                        height={getImageDims(activeDispatch.image).height}
                        loading={activeDispatchIndex === 0 && selectedCategory === "all" ? "eager" : "lazy"}
                        fetchPriority={activeDispatchIndex === 0 && selectedCategory === "all" ? "high" : undefined}
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-bold">
                          {activeDispatch.categoryLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm px-3 py-1 rounded-full shrink-0">
                          {activeDispatchIndex + 1} / {filteredDispatches.length}
                        </span>
                      </div>
                    </div>
                    <figcaption className="p-4 sm:p-5 bg-white border-t border-neutral-200 space-y-1.5">
                      <p className="font-mono text-xs font-semibold text-beeyield-green">
                        {activeDispatch.hardwareOrCrop}
                      </p>
                      <p className="text-base sm:text-lg font-bold text-neutral-900 leading-snug">
                        {activeDispatch.title}
                      </p>
                      <p className="text-xs sm:text-sm text-neutral-700 flex flex-wrap items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                        <span>{activeDispatch.location}</span>
                        <span>·</span>
                        <span>{activeDispatch.date}</span>
                      </p>
                      <p className="text-sm text-neutral-700 font-normal leading-relaxed pt-1">
                        {activeDispatch.summary}
                      </p>
                    </figcaption>
                  </figure>

                  {/* Thumbnail Selector */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                    {filteredDispatches.map((item) => {
                      const isSelected = item.id === activeDispatch.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedDispatchId(item.id)}
                          className={cn(
                            "rounded-xl overflow-hidden border-2 transition-all text-left bg-white flex flex-col",
                            isSelected
                              ? "border-beeyield-green ring-2 ring-beeyield-green/25"
                              : "border-neutral-200 hover:border-beeyield-green/60"
                          )}
                        >
                          <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                            <img
                              src={item.image}
                              alt={`${item.thumbLabel}: ${item.title} in ${item.location}`}
                              width={getImageDims(item.image).width}
                              height={getImageDims(item.image).height}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <span className="block w-full px-2 py-1.5 text-xs font-semibold text-neutral-900 bg-white border-t border-neutral-200 truncate">
                            {item.thumbLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Details Panel */}
                <div className="lg:col-span-5 space-y-5 flex flex-col justify-between h-full min-w-0">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="text-xs font-bold text-beeyield-green border-beeyield-green/30 bg-white"
                      >
                        {activeDispatch.hardwareOrCrop}
                      </Badge>
                    </div>

                    <h3 className="text-2xl font-bold text-neutral-900 leading-snug">
                      {activeDispatch.title}
                    </h3>

                    <p className="text-sm sm:text-base text-neutral-700 font-normal leading-relaxed">
                      {activeDispatch.summary}
                    </p>

                    <div className="p-4 rounded-2xl bg-white border border-neutral-200 space-y-1.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5" />
                        Field Intelligence Note
                      </p>
                      <p className="text-sm text-neutral-700 font-normal leading-relaxed">
                        {activeDispatch.telemetryInsight}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                        Key Verified Facts
                      </p>
                      <ul className="space-y-2">
                        {activeDispatch.highlights.map((fact) => (
                          <li
                            key={fact}
                            className="text-sm text-neutral-700 font-normal flex items-start gap-2"
                          >
                            <CheckCircle2 className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                            <span>{fact}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <Button
                      asChild
                      size="lg"
                      className="w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                    >
                      <Link to={activeDispatch.linkTo}>
                        <span>{activeDispatch.linkLabel}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </Button>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 min-h-[40px] min-w-[112px] rounded-xl border-neutral-200 bg-white text-neutral-900 font-semibold"
                        aria-label="Previous dispatch"
                        onClick={() => {
                          const prevIdx =
                            (activeDispatchIndex - 1 + filteredDispatches.length) %
                            filteredDispatches.length;
                          setSelectedDispatchId(filteredDispatches[prevIdx].id);
                        }}
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Previous</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 min-h-[40px] min-w-[112px] rounded-xl border-neutral-200 bg-white text-neutral-900 font-semibold"
                        aria-label="Next dispatch"
                        onClick={() => {
                          const nextIdx =
                            (activeDispatchIndex + 1) % filteredDispatches.length;
                          setSelectedDispatchId(filteredDispatches[nextIdx].id);
                        }}
                      >
                        <span>Next</span>
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* How We Do It: Sourcing Strategy to Field Execution */}
          <HowWeDoItSection />

          {/* Technology & Hardware Attribution Strip */}
          <section className="py-16 bg-[#FAFAF8] border-b border-neutral-200">
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="max-w-3xl mb-10">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                  Platform & Partner Architecture
                </p>
                <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
                  How Our Field Stack Works Together
                </h2>
                <p className="text-base text-neutral-600 font-normal mt-2 leading-relaxed">
                  Clear attribution across BeeYield&apos;s software platforms and our
                  specialized European hardware partners operating in Makueni County.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="bg-white border-neutral-200 rounded-2xl shadow-sm">
                  <CardContent className="p-6 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                      In-Hive Partner • Apisense (Poland)
                    </p>
                    <h3 className="text-xl font-bold text-neutral-900">
                      Apisense VitalSensor
                    </h3>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      20 live in-hive IoT devices active in Makueni colonies since June 2026.
                      Delivers brood thermoregulation, acoustics, up to 95% disease
                      recognition accuracy, and up to 85% spread prediction accuracy.
                    </p>
                    <Link
                      to="/diseases"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline pt-1"
                    >
                      <span>Colony Health</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </CardContent>
                </Card>

                <Card className="bg-white border-neutral-200 rounded-2xl shadow-sm">
                  <CardContent className="p-6 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                      <Layers className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                      In-Land Platform &amp; Data • Intelligent Hives
                    </p>
                    <h3 className="text-xl font-bold text-neutral-900">
                      PLIP &amp; Precision Hive Scales
                    </h3>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      PLIP is BeeYield&apos;s in-land pollination platform, paired with
                      Intelligent Hives under-hive load-cell scales (up to 150 kg at 0.1
                      kg resolution), solar autonomy, IP66 enclosures, and GPS security.
                    </p>
                    <Link
                      to="/in-land-pollination"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline pt-1"
                    >
                      <span>In-Land Platform</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </CardContent>
                </Card>

                <Card className="bg-white border-neutral-200 rounded-2xl shadow-sm">
                  <CardContent className="p-6 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                      BeeYield AI • Cloud &amp; Field Triage
                    </p>
                    <h3 className="text-xl font-bold text-neutral-900">Ceba AI</h3>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      BeeYield&apos;s AI beekeeping assistant combining live apiary weather
                      context, on-device sound analysis, and a 25-disease biosecurity library.
                    </p>
                    <Link
                      to="/partners"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline pt-1"
                    >
                      <span>Meet Our Partners</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </CardContent>
                </Card>
              </div>
            </div>
          </section>

          {/* Makueni County Crop Pollination Field Studies */}
          <section className="py-16 md:py-20 bg-white border-b border-neutral-200">
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="max-w-3xl mb-12">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                  105+ Contracted Acres • Makueni County Only
                </p>
                <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                  Crops We Pollinate in Makueni County
                </h2>
                <p className="text-base md:text-lg text-neutral-700 font-normal mt-3 leading-relaxed">
                  Every contracted farm sits inside Makueni County, across Kibwezi,
                  Kalakalya, Mbuinzau, Kiunduani, Kibarani, Kaunguni, Kavita, and Ndeini.
                </p>
              </div>

              <div className="space-y-10 sm:space-y-12">
                {CROP_HIGHLIGHTS.map((item, idx) => (
                  <article
                    key={item.id}
                    id={item.id}
                    className={cn(
                      "scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center bg-[#FAFAF8] border border-neutral-200 rounded-3xl p-4 sm:p-6 md:p-8"
                    )}
                  >
                    <div
                      className={cn(
                        "lg:col-span-6",
                        idx % 2 === 1 && "lg:order-2"
                      )}
                    >
                      <figure className="rounded-2xl overflow-hidden border border-neutral-200 bg-white shadow-sm">
                        <div className="relative aspect-[16/10] bg-neutral-100 overflow-hidden">
                          <img
                            src={item.image}
                            alt={`${item.crop} (${item.scientificName}) under managed honey bee pollination in ${item.locations}, Kenya`}
                            width={getImageDims(item.image).width}
                            height={getImageDims(item.image).height}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-3 left-3">
                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-bold">
                              {item.badge}
                            </span>
                          </div>
                        </div>
                        <figcaption className="p-4 bg-white border-t border-neutral-200 space-y-1">
                          <p className="text-xs font-semibold text-beeyield-green">
                            {item.crop} · {item.scientificName}
                          </p>
                          <p className="text-sm text-neutral-700 leading-relaxed">
                            {item.summary}
                          </p>
                        </figcaption>
                      </figure>
                    </div>

                    <div
                      className={cn(
                        "lg:col-span-6 space-y-5",
                        idx % 2 === 1 && "lg:order-1"
                      )}
                    >
                      <div>
                        <p className="font-mono text-xs text-neutral-500 mb-1">
                          {item.scientificName}
                        </p>
                        <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                          {item.crop}
                        </h3>
                        <p className="text-xs font-bold text-beeyield-green flex items-center gap-1.5 mt-1.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.locations}</span>
                        </p>
                      </div>

                      <p className="text-sm md:text-base text-neutral-600 font-normal leading-relaxed">
                        {item.summary}
                      </p>

                      <div className="grid grid-cols-3 gap-3">
                        {item.metrics.map((m) => (
                          <div
                            key={m.label}
                            className="bg-white border border-neutral-200 rounded-xl p-3 text-center"
                          >
                            <p className="text-lg font-bold text-neutral-900">
                              {m.value}
                            </p>
                            <p className="text-[11px] font-bold text-neutral-500 mt-0.5">
                              {m.label}
                            </p>
                          </div>
                        ))}
                      </div>

                      <ul className="space-y-2">
                        {item.notes.map((note) => (
                          <li
                            key={note}
                            className="text-sm text-neutral-700 font-normal flex items-start gap-2"
                          >
                            <CheckCircle2 className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Latest 2026 Field Stories & Press Dispatches */}
          <section className="py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200">
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                    2026 Field Notes &amp; Announcements
                  </p>
                  <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
                    Latest BeeYield Dispatches
                  </h2>
                </div>
                <Button
                  asChild
                  variant="outline"
                  className="rounded-2xl border-neutral-300 bg-white text-neutral-900 font-bold"
                >
                  <Link to="/blogs">
                    <span>Read All Articles</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Link>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
                {featuredPosts.map((post) => (
                  <Link
                    key={post.slug}
                    to={`/blogs/${post.slug}`}
                    className="group bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-sm hover:border-beeyield-green transition-all flex flex-col"
                  >
                    <figure className="flex flex-col flex-1">
                      <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                        <img
                          src={post.coverImage}
                          alt={post.coverAlt}
                          width={getImageDims(post.coverImage).width}
                          height={getImageDims(post.coverImage).height}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <figcaption className="p-4 sm:p-5 flex flex-col flex-1 justify-between space-y-3 bg-white border-t border-neutral-200">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-600">
                            <Calendar className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                            <span>{post.displayDate}</span>
                            <span>·</span>
                            <span>{post.readTime}</span>
                          </div>
                          <h3 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug line-clamp-2">
                            {post.title}
                          </h3>
                          <p className="text-sm text-neutral-700 font-normal leading-relaxed line-clamp-3">
                            {post.excerpt}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-beeyield-green pt-1">
                          <span>Read dispatch</span>
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </figcaption>
                    </figure>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* HONEY TRACEABILITY MEDIA TAB */
        <div id="honey-media-root">
          {/* Section 1: Interactive 5-Step Value Chain */}
          <section
            id="honey-value-chain"
            className="py-16 md:py-20 bg-white border-b border-neutral-200"
          >
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="text-center max-w-3xl mx-auto mb-10">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                  From Makueni Floral Corridors to Sealed Jar
                </p>
                <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                  The 5-Step Hive-to-Honey Value Chain
                </h2>
                <p className="text-base md:text-lg text-neutral-600 font-normal mt-3 leading-relaxed">
                  Every batch is recorded across hive placement, bloom season, 50/50
                  ethical harvest, cold extraction below 35°C, and QR jar verification.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-8">
                {HIVE_TO_HONEY_VALUE_CHAIN.map((stage, idx) => (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setActiveValueChainStep(idx)}
                    className={cn(
                      "p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2.5",
                      activeValueChainStep === idx
                        ? "bg-beeyield-green/5 border-beeyield-green text-neutral-900 shadow-sm"
                        : "bg-[#FAFAF8] border-neutral-200 hover:border-neutral-300 text-neutral-600"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs",
                          activeValueChainStep === idx
                            ? "bg-beeyield-green text-white"
                            : "bg-white border border-neutral-200 text-neutral-700"
                        )}
                      >
                        {stage.stepNumber}
                      </span>
                      {idx === 0 && <Box className="w-4 h-4 text-beeyield-green" />}
                      {idx === 1 && <Sprout className="w-4 h-4 text-beeyield-green" />}
                      {idx === 2 && <Scale className="w-4 h-4 text-beeyield-green" />}
                      {idx === 3 && <Truck className="w-4 h-4 text-beeyield-green" />}
                      {idx === 4 && <QrCode className="w-4 h-4 text-beeyield-green" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-neutral-900 line-clamp-1">
                        {stage.title}
                      </p>
                      <p className="text-[11px] text-neutral-600 line-clamp-1 mt-0.5">
                        {stage.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              {currentValueChainStage && (
                <div className="bg-[#FAFAF8] border border-neutral-200 rounded-3xl p-6 md:p-10">
                  <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-6 border-b border-neutral-200">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-beeyield-green text-white font-bold text-xs border-none">
                          Stage {currentValueChainStage.stepNumber} of 5
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-beeyield-green border-beeyield-green/30 bg-white text-xs font-bold"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 mr-1 inline" />
                          {currentValueChainStage.complianceStandard}
                        </Badge>
                      </div>
                      <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                        {currentValueChainStage.title}
                      </h3>
                      <p className="text-sm text-neutral-600 font-normal">
                        {currentValueChainStage.subtitle}
                      </p>
                    </div>

                    <Button
                      asChild
                      variant="outline"
                      className="rounded-xl border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5 font-bold"
                    >
                      <Link to="/traceability">
                        <QrCode className="w-4 h-4 mr-1.5" />
                        <span>Inspect Live Ledger</span>
                      </Link>
                    </Button>
                  </div>

                  <div className="grid md:grid-cols-12 gap-8 pt-6">
                    <div className="md:col-span-7 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                        Process Overview
                      </h4>
                      <p className="text-sm md:text-base text-neutral-700 font-normal leading-relaxed">
                        {currentValueChainStage.description}
                      </p>
                    </div>

                    <div className="md:col-span-5 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                        <FileCheck className="w-4 h-4 text-beeyield-green" />
                        Recorded Batch Data
                      </h4>
                      <ul className="space-y-2">
                        {currentValueChainStage.dataPoints.map((pt) => (
                          <li
                            key={pt}
                            className="text-xs text-neutral-700 font-normal flex items-start gap-2"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-beeyield-green shrink-0 mt-0.5" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Honey Traceability Field Dispatches */}
          <section
            id="honey-dispatches"
            className="py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200"
          >
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="text-center max-w-3xl mx-auto mb-10">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                  Kibwezi &amp; Makueni Collection Records
                </p>
                <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                  Honey Traceability in the Field
                </h2>
                <p className="text-base text-neutral-600 font-normal mt-3 leading-relaxed">
                  Real photographs documenting our 140+ managed hives, cold extraction
                  below 35°C, 50/50 colony reserves, and QR-verified jars.
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-3xl overflow-hidden shadow-sm">
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  <figure className="lg:col-span-7 flex flex-col bg-[#FAFAF8] border-b lg:border-b-0 lg:border-r border-neutral-200">
                    <div className="relative aspect-[16/10] lg:aspect-auto lg:flex-1 min-h-[260px] bg-neutral-100 overflow-hidden">
                      <img
                        src={currentHoneyDispatch.image}
                        alt={`${currentHoneyDispatch.title} (${currentHoneyDispatch.batchReference}) at ${currentHoneyDispatch.location}, Kenya`}
                        width={getImageDims(currentHoneyDispatch.image).width}
                        height={getImageDims(currentHoneyDispatch.image).height}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-bold">
                          {currentHoneyDispatch.badge}
                        </span>
                      </div>
                    </div>
                    <figcaption className="p-4 sm:p-5 bg-[#FAFAF8] border-t border-neutral-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-neutral-900">
                          <MapPin className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                          {currentHoneyDispatch.location}
                        </span>
                        <span className="font-mono font-bold text-beeyield-green bg-white border border-neutral-200 px-2.5 py-0.5 rounded-full">
                          {currentHoneyDispatch.batchReference}
                        </span>
                      </div>
                      <p className="text-sm text-neutral-700 leading-relaxed">
                        {currentHoneyDispatch.description}
                      </p>
                    </figcaption>
                  </figure>

                  <div className="lg:col-span-5 p-5 sm:p-6 md:p-8 flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className="text-xs font-bold text-beeyield-green border-beeyield-green/30"
                        >
                          {currentHoneyDispatch.category}
                        </Badge>
                        <span className="font-mono text-xs text-neutral-600">
                          {selectedHoneyIdx + 1} / {HONEY_DISPATCHES.length}
                        </span>
                      </div>

                      <h3 className="text-2xl font-bold text-neutral-900 leading-snug">
                        {currentHoneyDispatch.title}
                      </h3>

                      <p className="text-sm sm:text-base text-neutral-700 font-normal leading-relaxed">
                        {currentHoneyDispatch.description}
                      </p>

                      <ul className="space-y-2 pt-2 border-t border-neutral-200">
                        {currentHoneyDispatch.highlights.map((item) => (
                          <li
                            key={item}
                            className="text-sm text-neutral-700 font-normal flex items-start gap-2"
                          >
                            <CheckCircle2 className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="p-4 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                        <p className="text-xs font-bold text-beeyield-green flex items-center gap-1.5 mb-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Purity &amp; Origin Standard
                        </p>
                        <p className="text-sm text-neutral-700 font-normal leading-relaxed">
                          {currentHoneyDispatch.qualityGuarantee}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-neutral-200">
                      <div className="flex justify-center gap-1.5">
                        {HONEY_DISPATCHES.map((d, idx) => (
                          <button
                            key={d.id}
                            type="button"
                            aria-label={d.thumbLabel}
                            onClick={() => setSelectedHoneyIdx(idx)}
                            className={cn(
                              "h-2 rounded-full transition-all",
                              selectedHoneyIdx === idx
                                ? "w-6 bg-beeyield-green"
                                : "w-2 bg-neutral-300 hover:bg-neutral-400"
                            )}
                          />
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 min-h-[40px] min-w-[112px] w-full rounded-xl border-neutral-200 bg-white text-neutral-900 font-semibold text-xs sm:text-sm"
                          onClick={() =>
                            setSelectedHoneyIdx(
                              (prev) =>
                                (prev - 1 + HONEY_DISPATCHES.length) %
                                HONEY_DISPATCHES.length
                            )
                          }
                        >
                          <ChevronLeft className="w-4 h-4" />
                          <span>Previous</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 min-h-[40px] min-w-[112px] w-full rounded-xl border-neutral-200 bg-white text-neutral-900 font-semibold text-xs sm:text-sm"
                          onClick={() =>
                            setSelectedHoneyIdx(
                              (prev) => (prev + 1) % HONEY_DISPATCHES.length
                            )
                          }
                        >
                          <span>Next</span>
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Purity Standard & Sample Batch Verification */}
          <section
            id="honey-purity-defense"
            className="py-16 md:py-20 bg-white border-b border-neutral-200"
          >
            <div className="container mx-auto px-4 max-w-6xl">
              <div className="grid md:grid-cols-2 gap-6 mb-12">
                <Card className="bg-[#FAFAF8] border-neutral-200 rounded-3xl p-6 md:p-8">
                  <h3 className="text-xl font-bold text-neutral-900 mb-4">
                    Risks in Untraced Bulk Honey
                  </h3>
                  <ul className="space-y-3 text-sm text-neutral-600 font-normal">
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-neutral-400">01.</span>
                      <span>
                        Unverified blends combining honey from unknown sources with no
                        floral or farm record.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-neutral-400">02.</span>
                      <span>
                        Post-harvest dilution with sugar syrups or high-heat processing
                        that destroys raw enzymes.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-neutral-400">03.</span>
                      <span>
                        Over-harvesting colonies without leaving enough dry-season stores.
                      </span>
                    </li>
                  </ul>
                </Card>

                <Card className="bg-white border-beeyield-green/30 rounded-3xl p-6 md:p-8 shadow-sm">
                  <h3 className="text-xl font-bold text-neutral-900 mb-4">
                    The BeeYield Verified Standard
                  </h3>
                  <ul className="space-y-3 text-sm text-neutral-700 font-normal">
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                      <span>
                        <strong>140+ QR-tracked hives</strong> across Acacia, Citrus, and
                        Mango corridors in Makueni County.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                      <span>
                        <strong>0% added sugar</strong>, cold-spun below 35°C, with
                        natural moisture tested below 18%.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                      <span>
                        <strong>50/50 bee-first reserve</strong> leaving half the honey in
                        the hive for colony resilience.
                      </span>
                    </li>
                  </ul>
                </Card>
              </div>

              <div
                id="honey-ethics-5050"
                className="bg-[#FAFAF8] border border-neutral-200 rounded-3xl p-8 md:p-10 text-center space-y-5"
              >
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-beeyield-green">
                  <Droplets className="w-4 h-4" />
                  <span>Try Live Batch Lookup</span>
                </div>
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                  Verify a Makueni Harvest Batch Right Now
                </h3>
                <p className="text-sm md:text-base text-neutral-600 font-normal max-w-2xl mx-auto">
                  Select any sample batch code below to inspect apiary origin, floral
                  source, cold-extraction log, and 50/50 bee reserve data.
                </p>

                <div className="flex flex-wrap justify-center gap-2.5">
                  {[
                    "BEE-2026-01-0420",
                    "BEE-2026-01-0419",
                    "BEE-2026-01-0418",
                  ].map((code) => (
                    <Link
                      key={code}
                      to={`/traceability?code=${code}`}
                      className="font-mono text-xs font-bold bg-white hover:bg-beeyield-green hover:text-white text-neutral-900 border border-neutral-200 hover:border-beeyield-green px-4 py-2.5 rounded-xl transition-all"
                    >
                      Batch {code}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Makueni County Apiary Photo Archive (41 Photos) */}
      <section
        id="apiary-photo-archive"
        className="scroll-mt-20 py-14 sm:py-16 md:py-20 bg-white border-b border-neutral-200 overflow-x-clip"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8 sm:mb-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Complete Field Archive · Kibwezi &amp; Makueni County
              </p>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                Makueni Apiary Photo Archive
              </h2>
              <p className="text-base text-neutral-700 font-normal leading-relaxed">
                All {ALL_APIARY_PHOTOS.length} field photographs documenting traditional
                canopy log hives, yellow Langstroth yards on anti-termite poles, predator
                guards, forage landscapes, and frontline inspections.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {APIARY_CATEGORY_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setApiaryCategory(filter.id)}
                  className={cn(
                    "h-10 px-3.5 rounded-xl text-xs font-bold border transition-all whitespace-nowrap",
                    apiaryCategory === filter.id
                      ? "bg-beeyield-green text-white border-beeyield-green"
                      : "bg-[#FAFAF8] text-neutral-700 border-neutral-200 hover:border-beeyield-green hover:text-beeyield-green"
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {filteredApiaryPhotos.map((photo) => (
              <figure
                key={photo.id}
                className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-sm flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-neutral-100 overflow-hidden">
                  <img
                    src={photo.src}
                    alt={photo.alt || `${photo.title} at ${photo.location}, Kenya`}
                    width={getImageDims(photo.src).width}
                    height={getImageDims(photo.src).height}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-semibold">
                      {photo.badge}
                    </span>
                  </div>
                </div>
                <figcaption className="p-4 sm:p-5 bg-[#FAFAF8] border-t border-neutral-200 flex-1 space-y-1.5">
                  <p className="text-xs font-semibold text-beeyield-green flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{photo.location}</span>
                  </p>
                  <p className="text-base font-bold text-neutral-900 leading-snug">
                    {photo.title}
                  </p>
                  <p className="text-sm text-neutral-700 font-normal leading-relaxed">
                    {photo.description}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA Section */}
      <section className="py-14 sm:py-16 md:py-20 bg-[#FAFAF8] text-center">
        <div className="container mx-auto px-4 sm:px-6 max-w-3xl space-y-5">
          <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
            {activeTab === "bee"
              ? "Makueni County Precision Pollination"
              : "100% Pure Raw Kenyan Honey"}
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900">
            {activeTab === "bee"
              ? "Bring Data-Backed Pollination to Your Farm"
              : "Explore Traceable Makueni Honey"}
          </h2>
          <p className="text-base md:text-lg text-neutral-700 font-normal leading-relaxed">
            {activeTab === "bee"
              ? "Book a Makueni County farm assessment or partner with BeeYield on commercial pollination, colony health data, and apiary scaling."
              : "Every jar is cold-spun below 35°C, verified by QR code from Makueni hives, and harvested under our 50/50 bee reserve promise."}
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            {activeTab === "bee" ? (
              <>
                <Button asChild size="lg" className="w-full sm:w-auto sm:min-w-[200px]">
                  <Link to="/pollination-request">
                    <span>Schedule Farm Assessment</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                >
                  <Link to="/partners">
                    <span>Partner With BeeYield</span>
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild size="lg" className="w-full sm:w-auto sm:min-w-[200px]">
                  <Link to="/shop">
                    <span>Shop Traceable Honey</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                >
                  <Link to="/traceability">
                    <span>Open Traceability Ledger</span>
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </section>
      {/* Field Sensing Protocols Comparison & Authoritative References */}
      <section className="py-14 sm:py-20 bg-white border-t border-neutral-200/80">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-10">
          <ComparisonTable
            id="field-sensing-protocols"
            caption="BeeYield Field Sensing Protocols: In-Hive vs. In-Land vs. QR Traceability"
            subtext="Clear separation of roles across Apisense in-hive biological sensors, PLIP in-land pollination hardware, and HoneyTrace QR batch logs."
            columns={["Protocol Dimension", "In-Hive Apisense", "In-Land PLIP", "QR Traceability Logs"]}
            rows={[
              {
                feature: "Primary Location",
                values: [
                  "Inside brood chamber between frames (Langstroth and Kenyan log hives)",
                  "Under-hive load-cell scale and orchard-edge weather station",
                  "Harvest ledger, cold-extraction center, and sealed jar label",
                ],
              },
              {
                feature: "Core Measurements",
                values: [
                  "Brood temperature (34 to 36 °C), humidity, VOC/gas mix, and internal acoustics",
                  "Gross hive mass (up to 150 kg at 0.1 kg), nectar flow, microclimate, and GPS location",
                  "Apiary ID, floral season, harvest weight, moisture (<18%), extraction temp (<35 °C), and 50/50 reserve",
                ],
              },
              {
                feature: "Active Makueni Count",
                values: [
                  "20 biocompatible VitalSensor units live since June 2026",
                  "1 PLIP in-land station and 2 precision load-cell scales with solar LTE uplink",
                  "140+ QR-tagged hives linked to 423+ verified honey batches",
                ],
              },
              {
                feature: "Primary Decision Output",
                values: [
                  "Early alerts for Foulbrood, Nosema, Varroa, heat stress, and swarming",
                  "Bloom timing, hives-per-acre density, spray safety windows, and surplus confirmation",
                  "Public mobile origin verification and printable batch authenticity certificates",
                ],
              },
            ]}
          />

          <ExpertQuoteBlock
            quote="Managing crop pollination sustainably requires reliable field data linking floral bloom timing, healthy managed colonies, and local environmental conditions."
            author="FAO Global Action on Pollination Services"
            role="International Pollination Guidance"
            organization="Food and Agriculture Organization of the United Nations"
            sourceUrl="https://www.fao.org/pollination/en/"
            sourceLabel="FAO Pollination"
          />

          <AuthoritativeSourcesStrip
            id="media-authoritative-sources"
            heading="Authoritative Standards & Research Partners"
            subheading="Recognized international agricultural, apiculture, and food quality standards informing BeeYield field documentation."
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.CODEX_HONEY,
            ]}
          />
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default Media;
