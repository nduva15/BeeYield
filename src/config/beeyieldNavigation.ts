import type { LucideIcon } from 'lucide-react';
import {
  AudioLines,
  BarChart3,
  Bell,
  Calculator,
  CheckSquare,
  ClipboardList,
  CloudSun,
  Compass,
  FileBarChart,
  Flower2,
  HeartPulse,
  Hexagon,
  Home,
  LifeBuoy,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Plug,
  ScanEye,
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
        aliases: ['agro-intelligence', 'ceba-ai'],
        keywords: ['ai', 'chat', 'copilot', 'ceba', 'beegpt'],
      },
      {
        id: 'whatsapp',
        label: 'CEBA on WhatsApp',
        description: 'Poke-style WhatsApp AI agent, QR/vCard phone setup & proactive alerts',
        icon: MessageCircle,
        aliases: ['whatsapp-alerts', 'whatsapp-ceba', 'ceba-messaging', 'messaging-hub'],
        keywords: [
          'whatsapp',
          'messaging',
          'alerts',
          'ceba',
          'qr',
          'vcard',
          'recipes',
          'automations',
          'memory',
          'proactive',
          'notifications',
        ],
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
        id: 'weather',
        label: 'Weather & Agri-Forecast',
        description: '5-day forecast, 24h curve, UV, wind compass, AQI & crop spray windows',
        icon: CloudSun,
        aliases: ['live-weather', 'weather-app', 'agri-weather'],
        keywords: ['weather', 'forecast', 'uv', 'aqi', 'agriculture', 'spray', 'rain', 'humidity', 'pressure'],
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
    ],
  },
  {
    id: 'diagnostics-ai',
    label: 'Diagnostics AI',
    items: [
      {
        id: 'beevision-lab',
        label: 'Image Analysis',
        description: '6-class bee & brood screening, Varroa detection & FrameSense',
        icon: ScanEye,
        aliases: ['image-analysis', 'photo-triage', 'photo-analysis'],
        keywords: ['image analysis', 'vision', 'beevision', 'photo', 'camera', 'varroa', 'framesense', 'onnx'],
      },
      {
        id: 'sound-analysis',
        label: 'Sound Analysis',
        description: 'Edge sound queenless, swarming & colony stress analysis',
        icon: AudioLines,
        aliases: ['sound', 'sound-audit', 'acoustic-spectral'],
        keywords: ['sound analysis', 'acoustic', 'beesound', 'audio', 'microphone', 'frequency', 'piping', 'queenless'],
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
          'moa-view',
          'moa-viewer',
          'moa-compare',
        ],
        keywords: ['orchard', 'crops', 'stocking', 'density', 'klein', 'moa', 'pareto', 'compare'],
      },
      {
        id: 'precision-drilldown',
        label: 'Precision Pollination Grid',
        description: 'Sub-block coverage drilldown & spatial saturation',
        icon: Target,
        aliases: ['pollination-grid', 'precision-pollination-grid', 'precision-pollination'],
        keywords: ['blocks', 'coverage', 'drilldown', 'orchard'],
      },
      {
        id: 'pollination-calcs',
        label: 'Pollination Calcs',
        description: 'Scientific pollination stocking density, yield proof & ROI calculators',
        icon: Calculator,
        aliases: ['beeyield-calculators'],
        keywords: ['calculator', 'pollination', 'stocking', 'roi', 'math'],
      },
      {
        id: 'yield-projection',
        label: 'Harvest & Yield Projection',
        description: 'Unified realistic harvest calculator, mortality/anomaly adjustments & annual yield forecasting',
        icon: BarChart3,
        aliases: ['harvest-calculator', 'bee-calculator', 'yield-predict'],
        keywords: ['forecast', 'kg', 'harvest', 'projection', 'calculator', 'mortality', 'anomaly'],
      },
      {
        id: 'pollination-analytics',
        label: 'Pollination Data & Charts',
        description: 'Empirical crop pollination benchmarks, charts & stocking density (PSI)',
        icon: BarChart3,
        aliases: ['pollination-lookup'],
        keywords: ['charts', 'analytics', 'benchmarks', 'psi', 'stocking', 'density', 'lookup'],
      },
      {
        id: 'hpa-optimizer',
        label: 'Performance Optimizer (HPA)',
        description: 'Tree-density & colony-grade hives-per-acre optimizer',
        icon: Zap,
        keywords: ['hpa', 'optimizer', 'trees', 'grade'],
      },
      {
        id: 'site-reports-tactical',
        label: 'Pollination Audit Reports',
        description: 'Verification certificates, Bee-Hours SLA alerts & PDF/CSV export',
        icon: FileBarChart,
        aliases: ['pollination-reports'],
        keywords: ['report', 'certificate', 'audit', 'pdf', 'csv', 'sla'],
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
        aliases: ['hive-placement'],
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
        label: 'Flight Map & Activity Hub',
        description: 'Live aerial range, IoT bee crossings, VPM entrance counter & 7-day BFH forecast',
        icon: Navigation,
        aliases: ['flight-mapping-tactical', 'flight-tracker', 'vpm-counter', 'activity-counter', 'bfh-forecast', 'activity-forecast'],
        keywords: ['flight', 'aerial', 'wind', 'radius', 'vpm', 'bpm', 'counter', 'bfh', 'forecast'],
      },
      {
        id: 'bloom-phenology',
        label: 'Bloom Phenology',
        description: 'Crop anthesis synchrony & GDD bloom tracking',
        icon: Sprout,
        aliases: ['bloom-tracking'],
        keywords: ['bloom', 'anthesis', 'gdd', 'phenology'],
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
        id: 'support',
        label: 'Support & Tickets',
        description: 'Get technical or agronomic help from BeeYield',
        icon: LifeBuoy,
        keywords: ['help', 'ticket', 'contact', 'support'],
      },
      {
        id: 'settings',
        label: 'Settings — Control Center',
        description: 'Account, notifications, briefings & workspace config',
        icon: Settings,
        keywords: ['settings', 'profile', 'briefing', 'account', 'units', 'language', 'preferences', 'about', 'swarm', 'governance'],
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
  if (cleaned === 'about-ai' || cleaned === 'about-beeyield-ai') {
    return 'about-ai';
  }
  if (cleaned === 'preferences') {
    return 'preferences';
  }
  return ALIAS_TO_CANONICAL.get(cleaned) || cleaned;
}

export function findNavItem(tabId?: string | null): BeeYieldNavEntry | undefined {
  const canonical = resolveCanonicalTab(tabId);
  if (canonical === 'about-ai' || canonical === 'preferences') {
    return ALL_BEEYIELD_NAV_ITEMS.find((item) => item.id === 'settings');
  }
  return ALL_BEEYIELD_NAV_ITEMS.find((item) => item.id === canonical);
}
