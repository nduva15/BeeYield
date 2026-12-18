import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Flower2,
  KeyRound,
  Loader2,
  Plus,
  QrCode,
  Radio,
  Rocket,
  Send,
  ShieldCheck,
  Smartphone,
  Webhook,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  formatRelativeTime,
  renderMessagingFormattedText,
} from '@/components/beeyield/messaging/messagingUtils';

export type HardwareProtocol = 'lorawan' | 'mqtt' | 'webhook' | 'apisense' | 'plip' | string;

export type TraceabilityHookType =
  | 'qr_traceability_batch'
  | 'erp_inventory_sync'
  | 'mpesa_payout_trigger'
  | string;

export interface CropRecipePack {
  slug: string;
  crop_type: 'avocado' | 'macadamia' | 'coffee' | 'sunflower' | 'melons' | string;
  name: string;
  version: string;
  description: string;
  json_logic_rule: Record<string, unknown>;
  deployed_blocks?: string[];
  installed?: boolean;
}

export interface HardwareDevice {
  id: string;
  device_uid: string;
  name: string;
  protocol: HardwareProtocol;
  device_type: string;
  hive_name?: string | null;
  farm_block?: string | null;
  mqtt_topic?: string | null;
  status?: 'active' | 'offline' | 'pending' | string;
  last_seen_at?: string | null;
  created_at?: string;
}

export interface RegisterDeviceInput {
  device_uid: string;
  name: string;
  protocol: HardwareProtocol;
  device_type: string;
  hive_name?: string;
  farm_block?: string;
  mqtt_topic?: string;
}

export interface TelemetryIngestInput {
  device_uid: string;
  protocol?: HardwareProtocol;
  payload: Record<string, unknown>;
}

export interface TelemetryIngestResult {
  ok?: boolean;
  device_uid?: string;
  sensors_connected: boolean;
  matched_recipes?: Array<{
    slug?: string;
    name: string;
    matched?: boolean;
    message?: string;
  }>;
  watchdog_alert?: {
    severity?: string;
    alert_title?: string;
    farmer_message?: string;
  } | null;
  normalized_metrics?: Record<string, unknown>;
}

export interface TraceabilityHook {
  id: string;
  name: string;
  hook_type: TraceabilityHookType;
  target_url?: string | null;
  enabled: boolean;
  last_dispatched_at?: string | null;
  created_at?: string;
}

export interface CreateTraceabilityHookInput {
  name: string;
  hook_type: TraceabilityHookType;
  target_url?: string;
}

export interface TraceabilityDispatchInput {
  hook_type: TraceabilityHookType;
  hook_id?: string;
  batch_weight_kg?: number;
  moisture_pct?: number;
  floral_source?: string;
  target_url?: string;
  kes_per_kg?: number;
  farmer_phone?: string;
}

export interface TraceabilityDispatchResult {
  hook_type: TraceabilityHookType;
  status?: string;
  qr_batch_code?: string | null;
  sha256_digest?: string | null;
  signed_erp_payload?: Record<string, unknown> | null;
  payout_preview?: {
    amount_kes: number;
    weight_kg: number;
    rate_kes_per_kg: number;
    phone: string;
    reference?: string;
  } | null;
  message?: string;
}

export interface RbacRoleSpec {
  role: 'viewer' | 'field_officer' | 'agronomist' | 'coop_admin' | 'developer' | string;
  label: string;
  scopes: string[];
  description: string;
}

export interface CebaKitchenPanelProps {
  cropPacks: CropRecipePack[];
  devices: HardwareDevice[];
  hooks: TraceabilityHook[];
  telemetryResult?: TelemetryIngestResult | null;
  dispatchResult?: TraceabilityDispatchResult | null;
  deployingPackSlug?: string | null;
  registeringDevice?: boolean;
  ingestingTelemetry?: boolean;
  creatingHook?: boolean;
  dispatchingHook?: boolean;
  onDeployCropPack: (slug: string, farmBlocks: string[]) => Promise<void>;
  onRegisterDevice: (device: RegisterDeviceInput) => Promise<boolean | void>;
  onIngestTelemetry: (
    input: TelemetryIngestInput
  ) => Promise<TelemetryIngestResult | boolean | void>;
  onCreateHook: (hook: CreateTraceabilityHookInput) => Promise<boolean | void>;
  onDispatchHook: (
    input: TraceabilityDispatchInput
  ) => Promise<TraceabilityDispatchResult | boolean | void>;
}

const FALLBACK_CROP_PACKS: CropRecipePack[] = [
  {
    slug: 'avocado_pollination_pack',
    crop_type: 'avocado',
    name: 'Avocado Bloom & Flight Pack',
    version: 'v1.0.0',
    description:
      'Monitors Hass/Fuerte bloom foraging dips, cool-morning flight delay (<14°C), and afternoon spray drift.',
    json_logic_rule: {
      and: [{ '==': [{ var: 'crop_type' }, 'avocado'] }, { '<': [{ var: 'foraging_index' }, 0.45] }],
    },
  },
  {
    slug: 'macadamia_pollination_pack',
    crop_type: 'macadamia',
    name: 'Macadamia Raceme Pollination Pack',
    version: 'v1.0.0',
    description:
      'Alerts when raceme nectar flow peaks or hive brood temp drops >2.5°C during night chill.',
    json_logic_rule: {
      and: [
        { '==': [{ var: 'crop_type' }, 'macadamia'] },
        { '>': [{ var: 'brood_temp_swing_c' }, 2.5] },
      ],
    },
  },
  {
    slug: 'coffee_bloom_pack',
    crop_type: 'coffee',
    name: 'Coffee Rain-Trigger Bloom Pack',
    version: 'v1.0.0',
    description:
      'Tracks post-rain 7-day coffee blossom surge and guards against daytime fungicide application.',
    json_logic_rule: {
      and: [{ '==': [{ var: 'crop_type' }, 'coffee'] }, { '>=': [{ var: 'rain_mm_7d' }, 15] }],
    },
  },
  {
    slug: 'sunflower_nectar_pack',
    crop_type: 'sunflower',
    name: 'Sunflower Nectar & Super Pack',
    version: 'v1.0.0',
    description:
      'Triggers super-space check when daily hive weight gain exceeds +0.7 kg during peak sunflower head open.',
    json_logic_rule: {
      and: [{ '==': [{ var: 'crop_type' }, 'sunflower'] }, { '>=': [{ var: 'weight_delta_24h_kg' }, 0.7] }],
    },
  },
  {
    slug: 'melons_cucurbit_pack',
    crop_type: 'melons',
    name: 'Melons Morning Window Pack',
    version: 'v1.0.0',
    description:
      'Focuses on 06:30–11:00 female flower receptivity window and heat stress >34°C alerts.',
    json_logic_rule: {
      and: [{ '==': [{ var: 'crop_type' }, 'melons'] }, { '>=': [{ var: 'ambient_temp_c' }, 34] }],
    },
  },
];

const LORAWAN_SAMPLE_JSON = JSON.stringify(
  {
    hive_name: 'Hive 12',
    farm_block: 'Block B',
    weight_kg: 31.4,
    weight_delta_24h_kg: -0.9,
    brood_temp_c: 31.8,
    brood_temp_swing_c: 3.1,
    humidity_pct: 61,
    battery_v: 3.92,
  },
  null,
  2
);

const APISENSE_SAMPLE_JSON = JSON.stringify(
  {
    hive_name: 'Hive 9',
    farm_block: 'Block A',
    acoustic_peak_hz: 550,
    acoustic_event: 'swarming',
    brood_temp_c: 35.4,
    flight_index: 0.78,
    foraging_index: 0.38,
    crop_type: 'avocado',
  },
  null,
  2
);

const RBAC_ROLES: RbacRoleSpec[] = [
  {
    role: 'viewer',
    label: 'Viewer',
    scopes: ['telemetry:read', 'recipes:read', 'checklist:read'],
    description: 'Read-only access to hive telemetry, alerts, and morning checklists.',
  },
  {
    role: 'field_officer',
    label: 'Field Officer',
    scopes: ['telemetry:read', 'jobs:write', 'episodes:verify', 'watchdog:act'],
    description: 'Logs inspections, completes scheduled jobs, and verifies Watchdog follow-ups.',
  },
  {
    role: 'agronomist',
    label: 'Agronomist',
    scopes: ['recipes:deploy', 'pollination:plan', 'watchdog:evaluate', 'hooks:dispatch'],
    description: 'Deploys crop JsonLogic packs, schedules pollination/spray plans, and exports QA batches.',
  },
  {
    role: 'coop_admin',
    label: 'Co-op Admin',
    scopes: ['coop:share', 'payouts:trigger', 'devices:manage', 'rbac:assign'],
    description: 'Shares recipes across 50+ farmer co-ops, manages devices, and triggers M-Pesa payouts.',
  },
  {
    role: 'developer',
    label: 'Developer',
    scopes: ['kitchen:all', 'webhooks:keys', 'telemetry:ingest', 'erp:sync'],
    description: 'Full CEBA Kitchen API key, LoRaWAN/MQTT ingestion, and signed ERP webhook access.',
  },
];

function parseFarmBlocks(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const CebaKitchenPanel: React.FC<CebaKitchenPanelProps> = ({
  cropPacks,
  devices,
  hooks,
  telemetryResult,
  dispatchResult,
  deployingPackSlug = null,
  registeringDevice = false,
  ingestingTelemetry = false,
  creatingHook = false,
  dispatchingHook = false,
  onDeployCropPack,
  onRegisterDevice,
  onIngestTelemetry,
  onCreateHook,
  onDispatchHook,
}) => {
  const effectivePacks = cropPacks.length > 0 ? cropPacks : FALLBACK_CROP_PACKS;

  // Crop packs UI state
  const [expandedPackSlug, setExpandedPackSlug] = useState<string | null>(null);
  const [packBlocksMap, setPackBlocksMap] = useState<Record<string, string>>({});

  // Hardware device registration state
  const [deviceUid, setDeviceUid] = useState('LORAWAN-HIVE12-01');
  const [deviceName, setDeviceName] = useState('ApiSense Scale Node 12');
  const [deviceProtocol, setDeviceProtocol] = useState<HardwareProtocol>('lorawan');
  const [deviceType, setDeviceType] = useState('scale_brood_sensor');
  const [deviceHiveName, setDeviceHiveName] = useState('Hive 12');
  const [deviceFarmBlock, setDeviceFarmBlock] = useState('Block B');
  const [mqttTopic, setMqttTopic] = useState('beeyield/yard1/hive12/telemetry');

  // Telemetry simulator state
  const [simDeviceUid, setSimDeviceUid] = useState('LORAWAN-HIVE12-01');
  const [simProtocol, setSimProtocol] = useState<HardwareProtocol>('lorawan');
  const [simJson, setSimJson] = useState(LORAWAN_SAMPLE_JSON);
  const [localTelemetryResult, setLocalTelemetryResult] = useState<TelemetryIngestResult | null>(
    null
  );

  // Hooks & quick-test dispatch state
  const [hookName, setHookName] = useState('');
  const [hookType, setHookType] = useState<TraceabilityHookType>('qr_traceability_batch');
  const [hookTargetUrl, setHookTargetUrl] = useState('');

  const [dispatchType, setDispatchType] = useState<TraceabilityHookType>('qr_traceability_batch');
  const [batchWeightKg, setBatchWeightKg] = useState('42.5');
  const [moisturePct, setMoisturePct] = useState('17.4');
  const [floralSource, setFloralSource] = useState('Avocado & Acacia Blossom');
  const [erpUrl, setErpUrl] = useState('https://erp.beeyield-coop.example/hooks/harvest');
  const [kesPerKg, setKesPerKg] = useState('680');
  const [farmerPhone, setFarmerPhone] = useState('+254712345678');
  const [localDispatchResult, setLocalDispatchResult] =
    useState<TraceabilityDispatchResult | null>(null);

  const effectiveTelemetryResult = telemetryResult ?? localTelemetryResult;
  const effectiveDispatchResult = dispatchResult ?? localDispatchResult;

  const activeSimDeviceOptions = useMemo(() => {
    const uids = new Set<string>(['LORAWAN-HIVE12-01', 'APISENSE-HIVE09-01']);
    for (const d of devices) {
      if (d.device_uid) uids.add(d.device_uid);
    }
    return Array.from(uids);
  }, [devices]);

  const handleRegisterDeviceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceUid.trim() || !deviceName.trim() || registeringDevice) return;
    const ok = await onRegisterDevice({
      device_uid: deviceUid.trim(),
      name: deviceName.trim(),
      protocol: deviceProtocol,
      device_type: deviceType.trim() || 'multi_sensor',
      hive_name: deviceHiveName.trim() || undefined,
      farm_block: deviceFarmBlock.trim() || undefined,
      mqtt_topic: deviceProtocol === 'mqtt' ? mqttTopic.trim() || undefined : undefined,
    });
    if (ok !== false) {
      setSimDeviceUid(deviceUid.trim());
    }
  };

  const handleIngestTelemetrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simDeviceUid.trim() || ingestingTelemetry) return;
    let parsed: Record<string, unknown>;
    try {
      const raw = JSON.parse(simJson) as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        toast.error('Telemetry JSON must be an object.');
        return;
      }
      parsed = raw as Record<string, unknown>;
    } catch {
      toast.error('Invalid telemetry JSON syntax.');
      return;
    }

    const res = await onIngestTelemetry({
      device_uid: simDeviceUid.trim(),
      protocol: simProtocol,
      payload: parsed,
    });
    if (res && typeof res === 'object') {
      setLocalTelemetryResult(res);
    }
  };

  const handleCreateHookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hookName.trim() || creatingHook) return;
    const ok = await onCreateHook({
      name: hookName.trim(),
      hook_type: hookType,
      target_url: hookTargetUrl.trim() || undefined,
    });
    if (ok !== false) {
      setHookName('');
      setHookTargetUrl('');
    }
  };

  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dispatchingHook) return;

    const weight = Number.parseFloat(batchWeightKg) || 0;
    const moisture = Number.parseFloat(moisturePct) || 0;
    const rate = Number.parseFloat(kesPerKg) || 0;

    const matchingHook = hooks.find((h) => h.hook_type === dispatchType && h.enabled);

    const res = await onDispatchHook({
      hook_type: dispatchType,
      hook_id: matchingHook?.id,
      batch_weight_kg: weight,
      moisture_pct: dispatchType === 'qr_traceability_batch' ? moisture : undefined,
      floral_source:
        dispatchType === 'qr_traceability_batch' ? floralSource.trim() || undefined : undefined,
      target_url:
        dispatchType === 'erp_inventory_sync' ? erpUrl.trim() || undefined : undefined,
      kes_per_kg: dispatchType === 'mpesa_payout_trigger' ? rate : undefined,
      farmer_phone:
        dispatchType === 'mpesa_payout_trigger' ? farmerPhone.trim() || undefined : undefined,
    });
    if (res && typeof res === 'object') {
      setLocalDispatchResult(res);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Crop-Specific JsonLogic Recipe Packs */}
      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/50 via-card to-card dark:from-emerald-950/20 p-5 space-y-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <Code2 className="w-4 h-4 text-amber-500" />
            <span>Pillar 5 · CEBA Kitchen &amp; Crop JsonLogic Packs</span>
          </div>
          <h2 className="text-base font-bold text-foreground">
            Versioned Crop-Specific Recipe Packs
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            Deploy crop-calibrated JsonLogic threshold packs across farm blocks for Avocado, Macadamia, Coffee, Sunflower, and Melons.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {effectivePacks.map((pack) => {
            const expanded = expandedPackSlug === pack.slug;
            const blocksRaw =
              packBlocksMap[pack.slug] ??
              (pack.deployed_blocks?.length ? pack.deployed_blocks.join(', ') : 'Block A, Block B');
            const busy = deployingPackSlug === pack.slug;

            return (
              <div
                key={pack.slug}
                className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-300">
                        <Flower2 className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {pack.crop_type}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                        {pack.version || 'v1.0.0'}
                      </span>
                      {pack.installed && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-foreground">{pack.name}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{pack.description}</p>

                  <button
                    type="button"
                    onClick={() => setExpandedPackSlug(expanded ? null : pack.slug)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    <span>{expanded ? 'Hide JsonLogic Rule' : 'Preview JsonLogic Rule'}</span>
                    {expanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {expanded && (
                    <pre className="p-2.5 rounded-lg bg-stone-950 text-emerald-300 text-[10px] font-mono overflow-x-auto border border-stone-800">
                      {JSON.stringify(pack.json_logic_rule, null, 2)}
                    </pre>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Farm Blocks
                    </span>
                    <input
                      type="text"
                      value={blocksRaw}
                      onChange={(e) =>
                        setPackBlocksMap((prev) => ({ ...prev, [pack.slug]: e.target.value }))
                      }
                      placeholder="Block A, Block B"
                      className="w-full h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDeployCropPack(pack.slug, parseFarmBlocks(blocksRaw))}
                    className="w-full h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Rocket className="w-3.5 h-3.5" />
                    )}
                    <span>Deploy Pack</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Third-Party Hardware Ingestion (LoRaWAN / MQTT / Webhook / ApiSense / PLIP) */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-5 border-b border-border space-y-1">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-bold text-foreground">
              Third-Party Hardware Ingestion (LoRaWAN / MQTT / Webhook / ApiSense / PLIP)
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Register field telemetry nodes and simulate live JSON payloads to verify JsonLogic rule matching and Watchdog triggers.
          </p>
        </div>

        <div className="p-5 space-y-5">
          {/* Register Device Form */}
          <form
            onSubmit={handleRegisterDeviceSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Device UID</span>
              <input
                type="text"
                value={deviceUid}
                onChange={(e) => setDeviceUid(e.target.value)}
                required
                placeholder="LORAWAN-HIVE12-01"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Device Name</span>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                required
                placeholder="ApiSense Scale Node 12"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Protocol</span>
              <Select value={deviceProtocol} onValueChange={setDeviceProtocol}>
                <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="lorawan" className="text-xs">
                    LoRaWAN
                  </SelectItem>
                  <SelectItem value="mqtt" className="text-xs">
                    MQTT
                  </SelectItem>
                  <SelectItem value="webhook" className="text-xs">
                    HTTPS Webhook
                  </SelectItem>
                  <SelectItem value="apisense" className="text-xs">
                    ApiSense Node
                  </SelectItem>
                  <SelectItem value="plip" className="text-xs">
                    PLIP Edge Camera
                  </SelectItem>
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Device Type</span>
              <input
                type="text"
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                placeholder="scale_brood_sensor"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Hive Name</span>
              <input
                type="text"
                value={deviceHiveName}
                onChange={(e) => setDeviceHiveName(e.target.value)}
                placeholder="Hive 12"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Farm Block</span>
              <input
                type="text"
                value={deviceFarmBlock}
                onChange={(e) => setDeviceFarmBlock(e.target.value)}
                placeholder="Block B"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">
                MQTT Topic (if MQTT)
              </span>
              <input
                type="text"
                value={mqttTopic}
                onChange={(e) => setMqttTopic(e.target.value)}
                placeholder="beeyield/yard1/hive12/telemetry"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={registeringDevice || !deviceUid.trim() || !deviceName.trim()}
                className="w-full h-9 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {registeringDevice ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Register Device</span>
              </button>
            </div>
          </form>

          {/* Registered Devices List */}
          <div className="rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-2.5 bg-muted/30 border-b border-border flex items-center justify-between text-xs font-semibold text-foreground">
              <span>Registered Hardware Nodes ({devices.length})</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                LoRaWAN / MQTT / ApiSense / PLIP
              </span>
            </div>

            {devices.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No hardware nodes registered yet. Register a sensor node above or test with the Telemetry Simulator below.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/20"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-foreground">{dev.name}</span>
                        <code className="px-2 py-0.5 rounded bg-stone-900 text-amber-300 text-[10px] font-mono">
                          {dev.device_uid}
                        </code>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/40 text-muted-foreground uppercase">
                          {dev.protocol}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {[
                          dev.device_type,
                          dev.hive_name,
                          dev.farm_block,
                          dev.mqtt_topic ? `Topic: ${dev.mqtt_topic}` : null,
                          dev.last_seen_at ? `Seen ${formatRelativeTime(dev.last_seen_at)}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSimDeviceUid(dev.device_uid);
                        setSimProtocol(dev.protocol);
                      }}
                      className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-center"
                    >
                      Select in Simulator
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Telemetry Simulator */}
          <form
            onSubmit={handleIngestTelemetrySubmit}
            className="rounded-xl border border-border bg-background/60 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-foreground">Live Telemetry Simulator</h4>
                <p className="text-[11px] text-muted-foreground">
                  Push a LoRaWAN or ApiSense payload through the CEBA Kitchen ingestion pipeline.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSimProtocol('lorawan');
                    setSimJson(LORAWAN_SAMPLE_JSON);
                  }}
                  className="px-2.5 py-1 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold cursor-pointer"
                >
                  Load LoRaWAN Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSimProtocol('apisense');
                    setSimJson(APISENSE_SAMPLE_JSON);
                  }}
                  className="px-2.5 py-1 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold cursor-pointer"
                >
                  Load ApiSense Sample
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Target Device UID
                </span>
                <Select value={simDeviceUid} onValueChange={setSimDeviceUid}>
                  <SelectTrigger className="h-9 rounded-xl text-xs font-mono bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {activeSimDeviceOptions.map((uid) => (
                      <SelectItem key={uid} value={uid} className="text-xs font-mono">
                        {uid}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground">Protocol</span>
                <Select value={simProtocol} onValueChange={setSimProtocol}>
                  <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lorawan" className="text-xs">
                      LoRaWAN
                    </SelectItem>
                    <SelectItem value="apisense" className="text-xs">
                      ApiSense
                    </SelectItem>
                    <SelectItem value="mqtt" className="text-xs">
                      MQTT
                    </SelectItem>
                    <SelectItem value="plip" className="text-xs">
                      PLIP
                    </SelectItem>
                    <SelectItem value="webhook" className="text-xs">
                      Webhook
                    </SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </div>

            <textarea
              rows={6}
              value={simJson}
              onChange={(e) => setSimJson(e.target.value)}
              className="w-full rounded-xl border border-border bg-stone-950 text-emerald-300 p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={ingestingTelemetry}
                className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {ingestingTelemetry ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Ingest Telemetry Payload</span>
              </button>
            </div>

            {effectiveTelemetryResult && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-card p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-foreground">
                    Ingestion Result ({effectiveTelemetryResult.device_uid || simDeviceUid})
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-mono text-[11px] font-semibold">
                    <Cpu className="w-3 h-3" />
                    <span>
                      sensors_connected: {String(effectiveTelemetryResult.sensors_connected)}
                    </span>
                  </span>
                </div>

                {effectiveTelemetryResult.matched_recipes &&
                  effectiveTelemetryResult.matched_recipes.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Matched JsonLogic Recipes:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {effectiveTelemetryResult.matched_recipes.map((r, idx) => (
                          <span
                            key={r.slug || idx}
                            className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                          >
                            {r.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                {effectiveTelemetryResult.watchdog_alert?.farmer_message && (
                  <div className="rounded-lg bg-[#0B141A] text-stone-100 p-3 border border-white/10 text-xs whitespace-pre-line">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#25D366] mb-1">
                      Triggered Watchdog Alert (
                      {effectiveTelemetryResult.watchdog_alert.severity || 'warning'})
                    </span>
                    {renderMessagingFormattedText(
                      effectiveTelemetryResult.watchdog_alert.farmer_message
                    )}
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* 3. Traceability, ERP & M-Pesa Payout Hooks */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-5 border-b border-border space-y-1">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-foreground">
              Traceability, ERP &amp; M-Pesa Payout Hooks
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Create and test-dispatch QR honey batch traceability seals, signed HTTPS ERP inventory syncs, and M-Pesa harvest payout triggers.
          </p>
        </div>

        <div className="p-5 space-y-5">
          {/* Create Hook Form */}
          <form
            onSubmit={handleCreateHookSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Hook Name</span>
              <input
                type="text"
                value={hookName}
                onChange={(e) => setHookName(e.target.value)}
                required
                placeholder="Co-op M-Pesa Payout Hook"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">Hook Type</span>
              <Select value={hookType} onValueChange={setHookType}>
                <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qr_traceability_batch" className="text-xs">
                    QR Traceability Batch
                  </SelectItem>
                  <SelectItem value="erp_inventory_sync" className="text-xs">
                    ERP Inventory Sync (HTTPS)
                  </SelectItem>
                  <SelectItem value="mpesa_payout_trigger" className="text-xs">
                    M-Pesa Payout Trigger
                  </SelectItem>
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground">
                Target HTTPS URL (optional)
              </span>
              <input
                type="url"
                value={hookTargetUrl}
                onChange={(e) => setHookTargetUrl(e.target.value)}
                placeholder="https://erp.example.com/webhook"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={creatingHook || !hookName.trim()}
                className="w-full h-9 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {creatingHook ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Webhook className="w-3.5 h-3.5" />
                )}
                <span>Create Hook</span>
              </button>
            </div>
          </form>

          {hooks.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {hooks.map((h) => (
                <span
                  key={h.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-border bg-muted/40 text-xs"
                >
                  <span className="font-semibold text-foreground">{h.name}</span>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    ({h.hook_type})
                  </span>
                </span>
              ))}
            </div>
          )}

          {/* Quick-Test Dispatch */}
          <form
            onSubmit={handleDispatchSubmit}
            className="rounded-xl border border-border bg-background/60 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-foreground">Quick-Test Hook Dispatch</h4>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'qr_traceability_batch', label: 'QR Traceability', icon: QrCode },
                    { id: 'erp_inventory_sync', label: 'ERP Sync', icon: Webhook },
                    { id: 'mpesa_payout_trigger', label: 'M-Pesa Payout', icon: Smartphone },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDispatchType(item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer',
                        dispatchType === item.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-card text-muted-foreground border-border hover:text-foreground'
                      )}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Batch Weight (kg)
                </span>
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  value={batchWeightKg}
                  onChange={(e) => setBatchWeightKg(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground"
                />
              </label>

              {dispatchType === 'qr_traceability_batch' && (
                <>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Moisture (%)
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      value={moisturePct}
                      onChange={(e) => setMoisturePct(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Crop / Floral Source
                    </span>
                    <input
                      type="text"
                      value={floralSource}
                      onChange={(e) => setFloralSource(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground"
                    />
                  </label>
                </>
              )}

              {dispatchType === 'erp_inventory_sync' && (
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    ERP HTTPS Endpoint URL
                  </span>
                  <input
                    type="url"
                    value={erpUrl}
                    onChange={(e) => setErpUrl(e.target.value)}
                    placeholder="https://erp.example.com/hooks/inventory"
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-mono text-foreground"
                  />
                </label>
              )}

              {dispatchType === 'mpesa_payout_trigger' && (
                <>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Rate (KES / kg)
                    </span>
                    <input
                      type="number"
                      step="1"
                      value={kesPerKg}
                      onChange={(e) => setKesPerKg(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Farmer M-Pesa Phone
                    </span>
                    <input
                      type="text"
                      value={farmerPhone}
                      onChange={(e) => setFarmerPhone(e.target.value)}
                      placeholder="+254712345678"
                      className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-mono text-foreground"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={dispatchingHook}
                className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {dispatchingHook ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>Dispatch Test Hook</span>
              </button>
            </div>

            {effectiveDispatchResult && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-card p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    Hook Output ({effectiveDispatchResult.hook_type})
                  </span>
                  {effectiveDispatchResult.status && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      {effectiveDispatchResult.status}
                    </span>
                  )}
                </div>

                {effectiveDispatchResult.message && (
                  <p className="text-muted-foreground">{effectiveDispatchResult.message}</p>
                )}

                {effectiveDispatchResult.qr_batch_code && (
                  <div className="rounded-lg border border-border bg-muted/40 p-2.5 space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground block">
                      QR Batch Code
                    </span>
                    <code className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {effectiveDispatchResult.qr_batch_code}
                    </code>
                  </div>
                )}

                {effectiveDispatchResult.sha256_digest && (
                  <div className="rounded-lg border border-border bg-muted/40 p-2.5 space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground block">
                      SHA-256 Traceability Digest
                    </span>
                    <code className="font-mono text-[11px] break-all text-foreground">
                      {effectiveDispatchResult.sha256_digest}
                    </code>
                  </div>
                )}

                {effectiveDispatchResult.payout_preview && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-2.5 space-y-1">
                    <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 block">
                      M-Pesa KES Payout Preview
                    </span>
                    <p className="text-xs text-foreground">
                      <strong>
                        KES {effectiveDispatchResult.payout_preview.amount_kes.toLocaleString()}
                      </strong>{' '}
                      ({effectiveDispatchResult.payout_preview.weight_kg} kg @ KES{' '}
                      {effectiveDispatchResult.payout_preview.rate_kes_per_kg}/kg) →{' '}
                      <code className="font-mono">
                        {effectiveDispatchResult.payout_preview.phone}
                      </code>
                    </p>
                  </div>
                )}

                {effectiveDispatchResult.signed_erp_payload && (
                  <pre className="p-2.5 rounded-lg bg-stone-950 text-stone-100 text-[10px] font-mono overflow-x-auto border border-stone-800">
                    {JSON.stringify(effectiveDispatchResult.signed_erp_payload, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* 4. Scoped RBAC Summary */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h3 className="text-sm font-bold text-foreground">Scoped RBAC Summary</h3>
            <p className="text-xs text-muted-foreground">
              Least-privilege cooperative &amp; developer permission scopes across BeeYield CEBA Kitchen.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 px-4 font-semibold">Role</th>
                <th className="py-2.5 px-4 font-semibold">Granted Scopes</th>
                <th className="py-2.5 px-4 font-semibold">Responsibilities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {RBAC_ROLES.map((item) => (
                <tr key={item.role} className="hover:bg-muted/20">
                  <td className="py-3 px-4 font-bold text-foreground whitespace-nowrap">
                    <span className="block">{item.label}</span>
                    <code className="text-[10px] font-mono font-normal text-muted-foreground">
                      {item.role}
                    </code>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {item.scopes.map((scope) => (
                        <code
                          key={scope}
                          className="px-1.5 py-0.5 rounded bg-muted border border-border text-[10px] font-mono text-foreground"
                        >
                          {scope}
                        </code>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{item.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
