/**
 * pollinationContent.ts
 * ─────────────────────────────────────────────────────────────────
 * Centralized content store for the Precision Pollination page.
 * All marketing copy, feature arrays, and configuration data
 * are maintained here instead of being hardcoded in components.
 * ─────────────────────────────────────────────────────────────────
 */

import type { LucideIcon } from 'lucide-react';
import {
  Cpu, Wifi, LayoutDashboard, Calculator, Thermometer, Mic,
  BarChart3, MapPin, Activity, Shield, Search, Sparkles,
  Map, Layers, Volume2, Navigation, FileBarChart,
} from 'lucide-react';

/* ── Showcase Slides (BeeHUB Feature Carousel) ─────────────────── */

export interface ShowcaseSlide {
  image: string;
  title: string;
  description: string;
}

export const SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    image: '/images/dashboard/dashboard-hive-telemetry.png',
    title: 'In-Hive IoT Telemetry & Biometrics',
    description:
      'Continuous sensor telemetry displaying brood chamber temperature, in-hive humidity, colony scale weight, acoustic audits, and automated Varroa & Asian hornet threat detection in real time.',
  },
  {
    image: '/images/dashboard/dashboard-hive-directory.png',
    title: 'Live Colony Directory & FrameSense',
    description:
      'Verified apiary hive registry tracking colony frames (Langstroth), cumulative honey harvest batches, instant hive inspections, syrup calculations, and FrameSense AI comb diagnostics.',
  },
  {
    image: '/images/dashboard/dashboard-beeyield-ai.png',
    title: 'BeeYield AI Knowledge & Disease Diagnostics',
    description:
      'The world\'s most comprehensive apiculture AI model covering every bee species, honey variety, Varroa destructor lifecycle, Colony Collapse Disorder remedies, and pathogen treatment protocols.',
  },
  {
    image: '/images/dashboard/dashboard-microclimate-forecast.png',
    title: 'Hourly Microclimate & 5-Day Foraging Forecast',
    description:
      'Hyper-local hourly temperature curves and 5-day diurnal meteorological forecasts to precisely map optimal bee flight windows and anticipate nectar flow shifts across orchards.',
  },
  {
    image: '/images/dashboard/dashboard-apiary-tasks.png',
    title: 'Apiary Field Operations & Task Scheduling',
    description:
      'Streamlined field task management allowing apiary operators to schedule colony feeding, mite treatments, super box rotations, and routine yard workflows with real-time priority tracking.',
  },
  {
    image: '/images/dashboard/dashboard-commerce-integrations.png',
    title: 'Shopify, ERP & Tax Integrations',
    description:
      'Enterprise apiary commerce sync connecting field harvests directly with Shopify stores, QuickBooks Online ledger accounting, and KRA eTIMS regulatory compliance for honey and nuc sales.',
  },
];

/* ── Feature Badges ────────────────────────────────────────────── */

export interface FeatureBadge {
  label: string;
  icon: LucideIcon;
}

export const FEATURE_BADGES: FeatureBadge[] = [
  { label: 'AI swarm detection', icon: Sparkles },
  { label: 'Flight-radius map', icon: Map },
  { label: 'Unlimited apiaries/hives', icon: Layers },
  { label: 'Image & sound analytics', icon: Volume2 },
];

/* ── Professional Suite Tools ──────────────────────────────────── */

export interface ProfessionalTool {
  label: string;
  icon: LucideIcon;
  path: string;
  description: string;
}

export const PROFESSIONAL_TOOLS: ProfessionalTool[] = [
  { label: 'Tactical Grid', icon: Layers, path: '/beeyield-dashboard?tab=pollination-grid', description: 'Live device monitoring' },
  { label: 'Pollination Calcs', icon: Calculator, path: '/beeyield-dashboard?tab=pollination-calcs', description: 'Yield & FPA analysis' },
  { label: 'Flight Mapping', icon: Navigation, path: '/beeyield-dashboard?tab=flight-mapping-tactical', description: 'Geospatial movement' },
  { label: 'Site Reports', icon: FileBarChart, path: '/beeyield-dashboard?tab=site-reports-tactical', description: 'Audit & compliance' },
];

/* ── How It Works Items ────────────────────────────────────────── */

export interface HowItWorksItem {
  title: string;
  description: string;
  icon: LucideIcon;
}

export const HOW_IT_WORKS: HowItWorksItem[] = [
  {
    title: 'Apisense VitalSensor',
    description:
      'In-hive Apisense sensor paired with solar LTE gateway and offline buffer. Measures internal/external temperature, internal humidity, acoustics, weight (via hive scale), and location with movement/theft alerts.',
    icon: Cpu,
  },
  {
    title: 'BeeYield Sense (Coming Soon)',
    description:
      'Upcoming BeeYield expansion sensor module designed to pair with our gateways and mobile/web app for extra temperature/humidity points and custom field inputs.',
    icon: Mic,
  },
  {
    title: 'Secure Transmission',
    description:
      'Apisense gateways send telemetry info securely via LTE to our cloud system for real-time review, with offline buffering for remote locations.',
    icon: Wifi,
  },
  {
    title: 'Dashboard Visibility',
    description:
      'All key metrics — hive weight, sound spectrum/FFT, GPS location, battery level, and solar charging status — processed and displayed for complete accountability.',
    icon: LayoutDashboard,
  },
];

/* ── Pollination Advantages ────────────────────────────────────── */

export interface PollinationAdvantage {
  title: string;
  description: string;
  icon: LucideIcon;
  badge: string;
}

export const POLLINATION_ADVANTAGES: PollinationAdvantage[] = [
  {
    title: 'Frames-Per-Acre Count',
    description:
      'Knowing the exact strength of every hive in your field means pollination can be calculated using a precise frames-per-acre model.',
    icon: Calculator,
    badge: 'Precision Calculation',
  },
  {
    title: 'Financial Prudence',
    description:
      'It\'s accurate, efficient, and cost-effective. You stop paying for "boxes" and start paying for actual pollination power.',
    icon: Shield,
    badge: 'Cost Effectiveness',
  },
  {
    title: 'Unmatched Transparency',
    description:
      'From the day the bees are delivered until the day they are removed, we are accountable to you for optimal pollination outcomes.',
    icon: Search,
    badge: 'Full Accountability',
  },
];

/* ── Advantage Table (Feature Comparison) ──────────────────────── */

export interface AdvantageRow {
  feature: string;
  technology: string;
  benefit: string;
  icon: LucideIcon;
}

export const ADVANTAGE_TABLE: AdvantageRow[] = [
  {
    feature: 'Internal Temperature',
    technology: 'Apisense in-hive sensors track colony condition and brood development in real time (BeeYield Sense expansion coming soon).',
    benefit: 'Early detection of stress, disease risk, and optimal brood-rearing conditions.',
    icon: Thermometer,
  },
  {
    feature: 'Sound Spectrum (FFT)',
    technology: 'Apisense VitalSensor captures acoustic signatures for pre-swarm detection and colony mood analysis.',
    benefit: 'Prevents swarming losses and identifies queenless colonies before visual inspection.',
    icon: Mic,
  },
  {
    feature: 'Hive Weight',
    technology: 'Continuous weight monitoring tracks forage intake, harvest timing, robbing events, and migrations.',
    benefit: 'Optimal harvest timing and immediate alerts for robbing or sudden weight drops.',
    icon: BarChart3,
  },
  {
    feature: 'GPS Location',
    technology: 'Apisense gateways track moves, theft attempts, and maintain historical route data.',
    benefit: 'Anti-theft protection with instant vandalism alerts and geofencing capability.',
    icon: MapPin,
  },
  {
    feature: 'Battery & Solar Status',
    technology: 'Device battery level and solar charging status monitored continuously for proactive maintenance.',
    benefit: 'Plan logistics and maintenance proactively — continuous operation with solar add-on.',
    icon: Activity,
  },
];

/* ── AI Capabilities List ──────────────────────────────────────── */

export const AI_CAPABILITIES: string[] = [
  'Precision Calculation — accurate frames-per-acre modeling based on hive data',
  'Financial Prudence — pay for actual pollination power, not just boxes',
  'Accountability — rapid deployment and replacement of non-performing hives',
  'Interactive Reporting — easy-to-understand metrics for drop points and activity',
  'Complete Transparency — insight from the day bees are delivered until removal',
];

/* ── BeeHUB Product Image Paths (Authentic Devices, Hives & Bees Only) ────────── */

export const BEEHUB_IMAGES = {
  apiaryHero: '/images/pollination/hive-comb-inspection-8.png',
  queenDetail: '/images/pollination/gateway-solar-node.png',
  senseUnit: '/images/pollination/hive-scale-loadcell.png',
  deployed: '/images/pollination/hive-comb-inspection-6.png',
  dashboard: '/images/pollination/hive-comb-inspection-7.png',
  solarGateway: '/images/pollination/gateway-solar-node.png',
  hiveScale: '/images/pollination/hive-scale-loadcell.png',
  broodProbe: '/images/diseases/hive-inspection-1.png',
  activeCluster: '/images/diseases/hive-inspection-2.png',
  combIntegration: '/images/pollination/hive-comb-inspection-7.png',
} as const;

/* ── In-Hive Real Field Telemetry Slideshow Dataset ─────────────── */

export interface InHiveFieldSlide {
  image: string;
  title: string;
  subtitle: string;
  badge: string;
  description: string;
}

export const IN_HIVE_FIELD_SLIDES: InHiveFieldSlide[] = [
  {
    image: '/images/pollination/gateway-solar-node.png',
    title: 'Autonomous Solar IoT Gateway',
    subtitle: 'High-gain dual antenna LTE gateway with integrated solar harvest panel',
    badge: 'Solar IoT Gateway',
    description: 'Weatherproof off-grid transmission hub communicating with up to 100 in-hive sensors across an entire commercial apiary with zero grid power required.',
  },
  {
    image: '/images/pollination/hive-scale-loadcell.png',
    title: 'Precision Under-Hive Scale Mount',
    subtitle: 'Continuous industrial load cell scale installed below hive floor frame',
    badge: 'Hive Weight Telemetry',
    description: 'Tracks daily honey accumulation, nectar flow dynamics, robbing alerts, and colony biomass changes in real time with gram-level precision.',
  },
  {
    image: '/images/diseases/hive-inspection-1.png',
    title: 'In-Hive Sensor Deployment',
    subtitle: 'Vertical telemetry probe positioned directly between active brood frames',
    badge: 'Brood Core Telemetry',
    description: 'Measures continuous internal temperature, relative humidity, volatile organic compounds, and acoustics right at the colony core.',
  },
  {
    image: '/images/diseases/hive-inspection-2.png',
    title: 'Live Colony & Worker Bee Cluster',
    subtitle: 'Natural worker bee cluster and active inspection around sensor housing',
    badge: 'Colony Health & Vitality',
    description: 'Bees embrace the food-grade biocompatible casing, maintaining standard brood care, queen attendance, and foraging without behavioral disruption.',
  },
  {
    image: '/images/pollination/hive-comb-inspection-7.png',
    title: 'Comb Disease Detection',
    subtitle: 'Early brood pathology screening on drawn comb frames',
    badge: 'Disease Detection',
    description: 'Sensor-equipped frames enable early identification of American Foulbrood, chalkbrood, and Varroa-related brood abnormalities directly on drawn comb.',
  },
  {
    image: '/images/pollination/hive-comb-inspection-6.png',
    title: 'Acoustic Diagnostic Sampling',
    subtitle: 'High-fidelity audio sampling for swarm and stress detection',
    badge: 'Acoustic AI Analysis',
    description: 'Analyzes colony buzzing frequencies in real time to detect queenlessness, pre-swarm piping, and defensive agitation days in advance.',
  },
  {
    image: '/images/diseases/hive-inspection-3.png',
    title: 'Early Disease & Pathogen Defense',
    subtitle: 'Gas & VOC monitoring for Foulbrood, Varroa, and Nosema',
    badge: 'Pathogen Defense',
    description: 'Continuous chemical signatures detect microbial decay and pathogen presence up to 2-3 weeks before visual symptoms manifest.',
  },
  {
    image: '/images/pollination/hive-comb-inspection-8.png',
    title: 'Top-Down Multi-Frame Coverage',
    subtitle: 'Broad-spectrum colony monitoring for commercial precision pollination',
    badge: 'Precision Pollination',
    description: 'Guarantees growers verified frames-per-acre strength and continuous pollination performance throughout the crop flowering window.',
  }
];

/* ── Honey Types & Color Grades (Used in Harvest Forms) ────────── */

export const HONEY_TYPES = ['Acacia', 'Multifloral', 'Sunflower', 'Forest', 'Rapeseed', 'Wildflower'] as const;

export const COLOR_GRADES = ['Extra Light Amber', 'Light Amber', 'Amber', 'Dark Amber'] as const;
