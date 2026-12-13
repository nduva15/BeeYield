import type { LucideIcon } from 'lucide-react';
import {
  AudioLines,
  BarChart3,
  Bell,
  Calculator,
  Camera,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Compass,
  Cpu,
  FileBarChart,
  FileText,
  Flower2,
  Globe,
  HeartPulse,
  HelpCircle,
  Hexagon,
  Home,
  Layers,
  LifeBuoy,
  MapPin,
  Navigation,
  Package,
  Plane,
  Plug,
  ScanEye,
  Server,
  Settings,
  Sprout,
  Tag,
  Target,
  Zap,
} from 'lucide-react';

export interface BeeYieldNavEntry {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  aliases?: string[];
  keywords?: string[];
}

export interface BeeYieldNavGroup {
  id: string;
  label: string;
  items: BeeYieldNavEntry[];
}

/**
 * Single canonical navigation source of truth for BeeYieldDashboard,
 * DashboardLayout (ToolSidebar), DashboardHeader dropdown, and the Ctrl+K Command Palette.
 */
export const BEEYIELD_NAV_GROUPS: BeeYieldNavGroup[] = [
  {
    id: 'apiary-operations',
    label: 'Apiary Operations',
    items: [
      {
        id: 'home',
        label: 'Dashboard Home',
        description: '4-Modality Colony Command Center, weather & field alerts',
        icon: Home,
        aliases: ['dashboard'],
        keywords: ['overview', 'command', 'fusion', 'briefing', 'home'],
      },
      {
        id: 'assistant',
        label: 'Ceba AI',
        description: 'Apicultural copilot grounded in live telemetry & IPM',
        icon: Hexagon,
        aliases: ['agro-intelligence'],
        keywords: ['ai', 'chat', 'copilot', 'ceba', 'beegpt'],
      },
      {
        id: 'places',
        label: 'Apiaries & Live Weather',
        description: 'Apiary stations, GPS sync & local weather windows',
        icon: Compass,
        aliases: ['apiaries', 'apiaries-weather'],
        keywords: ['sites', 'locations', 'gps', 'weather'],
      },
      {
        id: 'beeyield',
        label: 'Hives & Colonies',
        description: 'Colony registry, strength grading & hive telemetry',
        icon: Hexagon,
        aliases: ['hives'],
        keywords: ['colonies', 'langstroth', 'frames', 'queen'],
      },
      {
        id: 'inspections',
        label: 'Inspections & Diagnostics',
        description: 'Physical brood checks, FrameSense flags & audit logs',
        icon: ClipboardList,
        keywords: ['audit', 'brood', 'eggs', 'inspection'],
      },
      {
        id: 'harvests',
        label: 'Harvest Logs & Verification',
        description: 'Honey harvests, batches & HoneyTrace QR readiness',
        icon: Package,
        aliases: ['harvests-page'],
        keywords: ['honey', 'batches', 'yield', 'traceability'],
      },
      {
        id: 'tasks',
        label: 'My Tasks & Schedules',
        description: 'Apiary work orders, seasonal schedules & reminders',
        icon: CheckSquare,
        aliases: ['task'],
        keywords: ['todo', 'schedule', 'feeding', 'reminders'],
      },
      {
        id: 'notes',
        label: 'My Notes',
        description: 'Field notes & apiary observations',
        icon: FileText,
        keywords: ['journal', 'logbook', 'notes'],
      },
    ],
  },
  {
    id: 'diagnostics-ai',
    label: 'Diagnostics AI',
    items: [
      {
        id: 'beevision-lab',
        label: 'BeeVision CV Lab',
        description: 'BeeHealthAI v2.0 6-class screening, Varroa YOLO & FrameSense',
        icon: ScanEye,
        aliases: ['image-analysis', 'photo-triage', 'photo-analysis'],
        keywords: ['vision', 'photo', 'camera', 'varroa', 'framesense', 'onnx'],
      },
      {
        id: 'sound-analysis',
        label: 'Acoustic Monitor (BeeSound)',
        description: 'Edge acoustic queenless, swarming & stress analysis',
        icon: AudioLines,
        aliases: ['sound', 'sound-audit', 'acoustic-spectral'],
        keywords: ['audio', 'microphone', 'frequency', 'piping', 'queenless'],
      },
      {
        id: 'varroa-simulator',
        label: 'Varroa Tracker & Sim',
        description: 'COLOSS 300-bee mite wash calculator & IPM growth model',
        icon: HeartPulse,
        aliases: ['varroa'],
        keywords: ['mites', 'wash', 'ipm', 'oxalic', 'treatment'],
      },
      {
        id: 'hive-health',
        label: 'Hive Health Scorecard',
        description: 'Live sensor vitals, brood temperature & health index',
        icon: HeartPulse,
        aliases: ['sensor-vitals'],
        keywords: ['vitals', 'sensors', 'apisense', 'temperature', 'humidity'],
      },
      {
        id: 'sensor-alerts',
        label: 'Sensor Alerts',
        description: 'Automated anomaly alerts & threshold triggers',
        icon: Bell,
        aliases: ['alerts'],
        keywords: ['warnings', 'alarms', 'sms', 'notifications'],
      },
      {
        id: 'active-learning-hub',
        label: 'Active Learning Hub',
        description: 'Verify field ground-truth labels for model calibration',
        icon: CheckCircle2,
        keywords: ['ground truth', 'ubilab', 'labels', 'calibration', 'retrain'],
      },
    ],
  },
  {
    id: 'yield-pollination',
    label: 'Yield & Pollination',
    items: [
      {
        id: 'pollination-engine',
        label: 'Pollination Planner',
        description: 'Scientific stocking density, ROI & colony health gate',
        icon: Target,
        aliases: [
          'precision-pollination-folder',
          'precision-pollination-home',
          'pollination-planning',
          'pollination-planning-ai',
        ],
        keywords: ['orchard', 'crops', 'stocking', 'density', 'klein'],
      },
      {
        id: 'precision-drilldown',
        label: 'Precision Pollination Grid',
        description: 'Sub-block coverage drilldown & spatial saturation',
        icon: Target,
        aliases: ['pollination-grid', 'precision-pollination-grid'],
        keywords: ['blocks', 'coverage', 'drilldown', 'orchard'],
      },
      {
        id: 'hpa-optimizer',
        label: 'Performance Optimizer',
        description: 'Hives-per-acre (HPA) & colony allocation optimizer',
        icon: Zap,
        keywords: ['hpa', 'optimize', 'allocation'],
      },
      {
        id: 'beeyield-calculators',
        label: 'Calculator Hub',
        description: 'Pollination, syrup, stocking & ROI calculators',
        icon: Calculator,
        aliases: ['pollination-calcs'],
        keywords: ['calculator', 'syrup', 'roi', 'math'],
      },
      {
        id: 'yield-projection',
        label: 'Honey Yield Projection',
        description: 'Seasonal honey harvest forecasting & batch planning',
        icon: BarChart3,
        aliases: ['harvest-calculator', 'bee-calculator', 'yield-predict'],
        keywords: ['forecast', 'kg', 'harvest', 'projection'],
      },
      {
        id: 'pollination-analytics',
        label: 'Pollination Data & Charts',
        description: 'Empirical crop pollination benchmarks & charts',
        icon: BarChart3,
        keywords: ['charts', 'analytics', 'benchmarks'],
      },
      {
        id: 'pollination-lookup',
        label: 'Stocking Density Lookup (PSI)',
        description: 'Instant crop PSI & frames-per-acre reference',
        icon: Flower2,
        keywords: ['psi', 'lookup', 'crops', 'avocado', 'mango'],
      },
      {
        id: 'moa-view',
        label: 'MOA — Multi-Objective View',
        description: 'Multi-objective pollination & run comparison analysis',
        icon: Layers,
        aliases: ['moa-viewer', 'moa-compare'],
        keywords: ['pareto', 'moa', 'compare', 'runs'],
      },
      {
        id: 'site-reports-tactical',
        label: 'Pollination Reports',
        description: 'Auditable grower & orchard pollination certificates',
        icon: FileBarChart,
        keywords: ['pdf', 'certificate', 'grower', 'report'],
      },
    ],
  },
  {
    id: 'bloom-flight',
    label: 'Bloom & Flight',
    items: [
      {
        id: 'site-map',
        label: 'Hive Placement Map',
        description: 'GPS hive drop placement & decay radius coverage',
        icon: MapPin,
        keywords: ['map', 'placement', 'gps', 'drops'],
      },
      {
        id: 'forage-zones',
        label: 'Forage Zones & Floral Resources',
        description: 'Customer-scoped forage radii & apiary floral zones',
        icon: Flower2,
        aliases: ['forage-zones-page'],
        keywords: ['forage', 'nectar', 'pollen', 'zones'],
      },
      {
        id: 'flight-map',
        label: 'Flight Map (Live Aerial Range)',
        description: 'Live 3 km foraging range, wind & microclimate overlay',
        icon: Navigation,
        aliases: ['flight-mapping-tactical', 'flight-tracker'],
        keywords: ['flight', 'aerial', 'wind', 'radius'],
      },
      {
        id: 'bloom-phenology',
        label: 'Bloom Phenology',
        description: 'Crop anthesis synchrony & GDD bloom tracking',
        icon: Sprout,
        aliases: ['bloom-tracking'],
        keywords: ['bloom', 'anthesis', 'gdd', 'phenology'],
      },
      {
        id: 'vpm-counter',
        label: 'Activity Counter (IoT Synced)',
        description: 'Entrance bees-per-minute (VPM) counter & log',
        icon: Camera,
        aliases: ['activity-counter'],
        keywords: ['vpm', 'bpm', 'entrance', 'counter'],
      },
      {
        id: 'bfh-forecast',
        label: 'Bee Activity Forecaster',
        description: 'Weather-driven bee flight hours (BFH) forecast',
        icon: Plane,
        aliases: ['activity-forecast'],
        keywords: ['bfh', 'flight hours', 'forecast', 'weather'],
      },
    ],
  },
  {
    id: 'business-system',
    label: 'Business & System',
    items: [
      {
        id: 'reports-exports',
        label: 'Reports & Exports',
        description: 'Export CSV, PDF & audit packs for apiaries and harvests',
        icon: FileBarChart,
        keywords: ['export', 'csv', 'pdf', 'download'],
      },
      {
        id: 'label-generator',
        label: 'Labels & QR Codes',
        description: 'HoneyTrace QR jar labels & batch provenance cards',
        icon: Tag,
        aliases: ['labels'],
        keywords: ['qr', 'label', 'jar', 'traceability'],
      },
      {
        id: 'integrations',
        label: 'Integrations (Shopify, QuickBooks, eTIMS)',
        description: 'Connect commerce, accounting & tax compliance tools',
        icon: Plug,
        keywords: ['shopify', 'quickbooks', 'etims', 'oauth'],
      },
      {
        id: 'buy',
        label: 'Buy BeeYield Hub',
        description: 'Order ApiSense sensors, PLIP hive scales & gateways',
        icon: Cpu,
        keywords: ['hardware', 'sensors', 'plip', 'apisense', 'shop'],
      },
      {
        id: 'hardware-ops-ota',
        label: 'Hardware Ops & OTA',
        description: 'Edge gateway fleet health, telemetry & firmware OTA',
        icon: Cpu,
        keywords: ['ota', 'firmware', 'raspberry pi', 'esp32', 'fleet'],
      },
      {
        id: 'system-diagnostics',
        label: 'System Diagnostics & AI Health',
        description: 'Live Supabase, BeeHealthAI v2.0, BeeSound & sync checks',
        icon: Server,
        keywords: ['diagnostics', 'status', 'onnx', 'health', 'api'],
      },
      {
        id: 'requests',
        label: 'My Requests',
        description: 'Pollination & field service requests',
        icon: HelpCircle,
        keywords: ['requests', 'orders', 'service'],
      },
      {
        id: 'support',
        label: 'Support & Tickets',
        description: 'Get technical or agronomic help from BeeYield',
        icon: LifeBuoy,
        keywords: ['help', 'ticket', 'contact', 'support'],
      },
      {
        id: 'preferences',
        label: 'Language & Units',
        description: 'Regional units (°C/°F, kg/lb) & language preferences',
        icon: Globe,
        keywords: ['units', 'language', 'swahili', 'metric'],
      },
      {
        id: 'settings',
        label: 'Settings — Control Center',
        description: 'Account, notifications, briefings & workspace config',
        icon: Settings,
        aliases: ['about-beeyield-ai', 'about-ai'],
        keywords: ['settings', 'profile', 'briefing', 'account'],
      },
    ],
  },
];

export const ALL_BEEYIELD_NAV_ITEMS: BeeYieldNavEntry[] = BEEYIELD_NAV_GROUPS.flatMap((g) => g.items);

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const item of ALL_BEEYIELD_NAV_ITEMS) {
  ALIAS_TO_CANONICAL.set(item.id, item.id);
  for (const alias of item.aliases || []) {
    ALIAS_TO_CANONICAL.set(alias, item.id);
  }
}

export function resolveCanonicalTab(rawTab?: string | null): string {
  const cleaned = String(rawTab || '').trim().toLowerCase();
  if (!cleaned) return 'home';
  return ALIAS_TO_CANONICAL.get(cleaned) || cleaned;
}

export function findNavItem(tabId?: string | null): BeeYieldNavEntry | undefined {
  const canonical = resolveCanonicalTab(tabId);
  return ALL_BEEYIELD_NAV_ITEMS.find((item) => item.id === canonical);
}
