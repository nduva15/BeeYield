
function generateAutonomousPollinationPlan({
  crop,
  acres,
  region,
  expectedBpm,
  selectedFlorage,
  calcs,
  radius,
}: {
  crop: string;
  acres: number;
  region: string;
  expectedBpm: number;
  selectedFlorage: string[];
  calcs: {
    acreM2: number;
    singleHiveArea: number;
    precisionHives: number;
    contractHives: number;
    expectedSet: number;
    yieldUplift: number;
    florageMult: number;
    activityMult: number;
    totalYieldGainKg?: number;
    grossRevenueLiftUsd?: number;
    netRoiRatio?: number;
    yieldLiftLowPct?: number;
    yieldLiftHighPct?: number;
    realizedVisitsPerFlower?: number;
    visitsFor95Set?: number;
    bbchLabel?: string;
    eppDays?: number;
    syncPct?: number;
    overlappingBfhHours?: number;
    citation?: string;
  };
  radius: number;
}): string {
  const hectareArea = (acres * 0.404686).toFixed(1);
  const hivesSaved = Math.max(0, calcs.contractHives - calcs.precisionHives);
  const dropSpacing = Math.round(radius * 0.85);
  const estYieldKg = Math.round(calcs.totalYieldGainKg ?? 0);
  const estRevenueUsd = Math.round(calcs.grossRevenueLiftUsd ?? 0);
  const netRoi = (calcs.netRoiRatio ?? 1).toFixed(1);
  const ciStr =
    calcs.yieldLiftLowPct != null && calcs.yieldLiftHighPct != null
      ? ` (95% CI: +${calcs.yieldLiftLowPct}% to +${calcs.yieldLiftHighPct}%)`
      : "";

  return `### Scientific Precision Pollination & Yield Proof Plan: ${crop}

**Target Region**: ${region} | **Total Field Area**: ${acres} acres (${hectareArea} ha)  
**Scientifically Derived Stocking (90% Stigmatic Saturation)**: **${calcs.precisionHives} Grade-A hives** (Contract Baseline: ${calcs.contractHives} hives${hivesSaved > 0 ? ` — saving **${hivesSaved} hives**` : ""})  
**Stigmatic Saturation**: **${(calcs.expectedSet * 100).toFixed(0)}%** (${calcs.realizedVisitsPerFlower ?? "—"} / ${calcs.visitsFor95Set ?? "—"} visits/flower) | **Projected Yield Lift**: **+${calcs.yieldUplift.toFixed(1)}%**${ciStr}  
**Bloom × Flight Sync**: **${calcs.syncPct ?? 85}%** | **Stage**: ${calcs.bbchLabel ?? "BBCH 61 (King Bloom)"} | **EPP**: ${calcs.eppDays ?? 1.5} days | **Overlapping BFH**: ${calcs.overlappingBfhHours ?? 6.0} h/day  
**Active Multipliers**: Floral Fidelity: **${calcs.florageMult.toFixed(2)}×** | Forager Activity: **${calcs.activityMult.toFixed(2)}×** (${expectedBpm} bees/min)

---

#### 1. Bloom Phenology & Hive Deployment Synchronization (Williams 1965; Meier 2001)
* **Deployment Timing**: Introduce Grade-A colonies (≥8 frames of adult bees, ≥4 frames capped brood, Varroa <1.5%) at **BBCH 61 (10–15% King Bloom)** so naive foragers imprint on the target crop before competing orchard-floor weeds lock fidelity.
* **Anisotropic Spatial Layout (Cunningham 2016; Riley 2005)**:
  * Distribute hives in pads of **6–8 colonies** spaced **≤${dropSpacing} m** along upwind/sheltered perimeters and internal service lanes to eliminate exponential distance-decay cold spots.
  * **Entrance Orientation**: Orient entrances to capture early morning solar radiation while sheltering from prevailing wind shear (>18 km/h) so foragers launch 30–45 minutes earlier during peak morning anthesis.
  * **Clean Water Provisioning**: Place shaded water stations with floating corks within 30–40 m of each pad to prevent dryland heat (>34°C) from diverting pollinators into long-distance water collection.

---

#### 2. Floral Competition & Off-Bloom Forage Buffers (Free 1993)
Surrounding forage baseline: **${selectedFlorage.join(", ") || "Standard field margin"}**
* **During Crop Bloom**: Mow or suppress high-nectar orchard-floor weeds 48 hours prior to hive drop to prevent 20–45% forager diversion away from low-nectar tree crops.
* **Pre-/Post-Bloom Nutrition Strips**: Maintain off-season staggered strips (*Phacelia*, *Trifolium*, native *Acacia*/sunflower margins) that bloom **before and after** the crop's BBCH 61–67 window to sustain colony brood nutrition without competing during king bloom.

---

#### 3. Microclimate & Pesticide Zero-Drift Protocol (Vicens & Bosch 2000)
* **Thermal/Wind Envelope**: Below 12°C or above 24 km/h wind, effective foraging collapses >50%; compensate by tightening internal pad spacing and feeding 1:1 stimulatory syrup during cold snaps.
* **Zero Daytime Spraying**: Enforce 48-hour grower spray notifications; any required fungicide or microbial application must occur strictly between **22:00 and 04:30** when bees are clustered inside the hive.

---

#### 4. Peer-Reviewed Yield & Economic Proof (${calcs.citation ?? "Klein 2007; Garibaldi 2013"})
* **Incremental Marketable Yield**: **+${estYieldKg.toLocaleString()} kg** above pollinator-excluded baseline across ${hectareArea} ha.
* **Estimated Gross Revenue Lift**: **+$${estRevenueUsd.toLocaleString()} USD** at regional farmgate pricing.
* **Modeled Net ROI Ratio**: **${netRoi}×** return per dollar of hive deployment cost (derived directly from Garibaldi 2013 saturating curve + Klein 2007 crop dependency — zero hardcoded multipliers).`;
}

import React from 'react';
import { DailyPollinationWeatherBanner } from './DailyPollinationWeatherBanner';
import { CebaDataDrivenPollinationCard } from './CebaDataDrivenPollinationCard';
import { useLiveWeather } from '@/services/weatherService';
import {
  Binary,
  Calculator,
  ChevronDown,
  ChevronUp,
  Hexagon,
  Layers,
  Leaf,
  Loader2,
  MapPin,
  Sparkles,
  Target,
  TrendingUp,
  X,
  Zap,
  ArrowLeftRight,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';

import { useApiaries, useHives } from '@/hooks/useHives';
import { useFlightPotential } from '@/hooks/useFlightPotential';
import { beeyieldService, CropPollinationRequirement } from '@/services/beeyieldService';
import {
  calculateCurrentFPA,
  calculateSuccessProbability,
  estimateYieldLoss,
} from '@/lib/apicultureModels';
import { dashboardPollinationCropNames } from '@/data/beePollinationData';
import {
  buildCebaPollinationPrompt,
  getLinkedBloomPhenology,
  saveLinkedPollinationScenario,
} from '@/lib/bloom-pollination-bridge';
import { computeForageFlightBiophysics } from '@/lib/pollinationScience';
import { ColonyHealthPollinationGateCard } from './ColonyHealthPollinationGateCard';
import { cn } from '@/lib/utils';
import { resolveTargetFpa } from '@/lib/pollinationInsights';
import { glass, PageHeader } from './GlassTheme';
import MarkdownRenderer from '@/components/beeyield/lovable_ai/MarkdownRenderer';
import {
  computeScientificYieldProof,
  getScientificCrop,
} from '@/lib/pollinationScience';
import {
  evaluateBloomPhenologySync,
  loadSharedPollinationContext,
  saveSharedPollinationContext,
  subscribePollinationContext,
  type SharedPollinationContext,
} from '@/lib/pollinationPhenologyAndReports';
import { getEmpiricalCropBenchmark } from '@/lib/pollinationBenchmarks';
import { CropYieldCausalityPanel } from './CropYieldCausalityPanel';

const LazyMOAView = React.lazy(() => import('@/components/beeyield/lovable_ai/MOAView'));
const LazyMOACompare = React.lazy(() => import('@/components/beeyield/lovable_ai/MOACompare'));

type ForageReferencePlant = { name: string; nectar: number; pollen: number };

const FLORAGE: ForageReferencePlant[] = [
  { name: 'Black Locust', nectar: 10, pollen: 4 },
  { name: 'Manuka', nectar: 9, pollen: 5 },
  { name: 'Sidr', nectar: 10, pollen: 6 },
  { name: 'Sunflower', nectar: 7, pollen: 9 },
  { name: 'Almond', nectar: 5, pollen: 10 },
  { name: 'Apple', nectar: 6, pollen: 8 },
  { name: 'Canola', nectar: 9, pollen: 9 },
  { name: 'Linden', nectar: 10, pollen: 5 },
  { name: 'Eucalyptus', nectar: 9, pollen: 7 },
  { name: 'White Clover', nectar: 9, pollen: 7 },
  { name: 'Borage', nectar: 10, pollen: 7 },
  { name: 'Phacelia', nectar: 9, pollen: 9 },
  { name: 'Coffee', nectar: 7, pollen: 6 },
  { name: 'Mango', nectar: 6, pollen: 7 },
  { name: 'Macadamia', nectar: 7, pollen: 7 },
  { name: 'Citrus', nectar: 9, pollen: 7 },
  { name: 'Lavender', nectar: 8, pollen: 5 },
  { name: 'Goldenrod', nectar: 8, pollen: 7 },
  { name: 'Willow', nectar: 7, pollen: 10 },
  { name: 'Raspberry', nectar: 8, pollen: 7 },
];

// ─── Florage-weighted precision pollination model ────────────────────────
//
// Required hives (precision) =
//   (acreage_m² / single_hive_effective_area) × florageDeficitFactor × cropDemandFactor
//
// where:
//   single_hive_effective_area = π × radius² × florageMultiplier × activityMultiplier
//   florageMultiplier         = avg(nectar+pollen score)/10  (limits effective foraging)
//   activityMultiplier        = expectedBpm / 100  (compared to baseline 100 bees/min)
//   cropDemandFactor          = crop-specific multiplier (almonds 1.5, blueberries 1.3, …)
//
// Contract baseline (industry stocking density) shown alongside for comparison.

const FLORAGE_CROP_DATA: Record<string, { radius: number; contractPerAc: number; demand: number; setBoost: number }> = {
  Almonds:     { radius: 800,  contractPerAc: 2.0, demand: 1.5, setBoost: 0.85 },
  Apples:      { radius: 600,  contractPerAc: 1.0, demand: 1.2, setBoost: 0.70 },
  Blueberries: { radius: 500,  contractPerAc: 3.0, demand: 1.3, setBoost: 0.75 },
  Avocado:     { radius: 700,  contractPerAc: 2.5, demand: 1.2, setBoost: 0.65 },
  Sunflower:   { radius: 1200, contractPerAc: 1.0, demand: 0.8, setBoost: 0.60 },
  Coffee:      { radius: 600,  contractPerAc: 1.5, demand: 0.7, setBoost: 0.30 },
  Mango:       { radius: 700,  contractPerAc: 1.5, demand: 1.0, setBoost: 0.55 },
  Macadamia:   { radius: 800,  contractPerAc: 4.0, demand: 1.4, setBoost: 0.80 },
  Sidr:        { radius: 1500, contractPerAc: 0.5, demand: 0.5, setBoost: 0.20 },
  Watermelon:  { radius: 700,  contractPerAc: 1.0, demand: 1.1, setBoost: 0.90 },
  Strawberry:  { radius: 400,  contractPerAc: 1.5, demand: 1.0, setBoost: 0.30 },
  Canola:      { radius: 1500, contractPerAc: 0.5, demand: 0.6, setBoost: 0.25 },
};

// ─── Component types ─────────────────────────────────────────────────────

interface PollinationEngineProps {
  onTabChange?: (tab: string, message?: string, action?: string) => void;
  /** When true the component is visible (modal/overlay mode). */
  isOpen?: boolean;
  /** Close callback for overlay mode. */
  onClose?: () => void;
  /** When true renders inline for dashboard embedding (no overlay shell). */
  embedded?: boolean;
  /** Initial workspace sub-tab inside Pollination Planning. */
  initialSection?: 'planner' | 'moa' | 'moa-compare';
}

interface Scenario {
  hivesPerAcre: number;
  framesPerHive: number;
  label: string;
  colonyGrade: 'A' | 'B' | 'C';
}

// ─── Constants ───────────────────────────────────────────────────────────

const EMPTY_APIARIES: any[] = [];
const EMPTY_APIARY_HIVES: any[] = [];

// ─── Helpers ─────────────────────────────────────────────────────────────

const CircularGauge: React.FC<{ value: number; max: number; label: string; accent: string }> = ({
  value,
  max,
  label,
  accent,
}) => {
  const pct = Math.min(1, value / max);
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * pct;

  return (
    <div className="flex flex-col items-center gap-2">
      <svg width="84" height="84" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity={0.08} strokeWidth="8" />
        <motion.circle
          initial={{ strokeDasharray: `0 ${circumference}` }}
          animate={{ strokeDasharray: `${dash} ${circumference}` }}
          transition={{ duration: 1.1, ease: 'circOut' }}
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={accent}
          strokeWidth="8"
          strokeLinecap="round"
          transform="rotate(-90 50 50)"
        />
        <text x="50" y="52" textAnchor="middle" dominantBaseline="central" fontSize="20" fill="currentColor" className="font-bold text-foreground">
          {Math.round(pct * 100)}%
        </text>
      </svg>
      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground/70">{label}</p>
    </div>
  );
};

const gradeFromFrames = (framesPerHive: number): Scenario['colonyGrade'] => {
  if (framesPerHive >= 11) return 'A';
  if (framesPerHive >= 8) return 'B';
  return 'C';
};

// Small field helper components
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="text-xs text-muted-foreground mb-1.5 block">{label}</label>{children}</div>
);

const KPI = ({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) => (
  <div className={`p-3 rounded-lg border ${highlight ? 'border-honey/40 bg-honey/5' : 'border-border bg-card'}`}>
    <div className="text-xs uppercase text-muted-foreground tracking-wide">{label}</div>
    <div className={`font-sans text-xl font-bold ${highlight ? 'text-honey' : 'text-foreground'}`}>{value}</div>
  </div>
);

const inputCls = 'w-full bg-background border border-border rounded-lg px-3 py-2 text-sm outline-none focus:border-primary/50 transition-colors';

// ─── Main Component ──────────────────────────────────────────────────────

const PollinationEngine: React.FC<PollinationEngineProps> = ({
  onTabChange,
  isOpen,
  onClose,
  embedded,
  initialSection = 'planner',
}) => {
  // ── Top-level workspace tab: Planner | MOA View | MOA Run Comparison
  const [plannerTab, setPlannerTab] = React.useState<'planner' | 'moa' | 'moa-compare'>(initialSection);
  React.useEffect(() => {
    setPlannerTab(initialSection);
  }, [initialSection]);

  // ── Mode: "external" = typed fields (no apiary), "apiary" = database-driven
  const [mode, setMode] = React.useState<'apiary' | 'external'>('apiary');

  // ── Apiary-driven state
  const [selectedApiaryId, setSelectedApiaryId] = React.useState('');
  const [selectedCrop, setSelectedCrop] = React.useState('');
  const [cropRequirements, setCropRequirements] = React.useState<CropPollinationRequirement[]>([]);
  const [acreage, setAcreage] = React.useState(1);
  const [weatherFactor, setWeatherFactor] = React.useState(0.9);
  const [bloomIntensity, setBloomIntensity] = React.useState(1);
  const [isSaving, setIsSaving] = React.useState(false);

  // ── Florage-weighted model state (from PollinationPlanning)
  const [florageCrop, setFlorageCrop] = React.useState('Almonds');
  const [externalAcres, setExternalAcres] = React.useState(40);
  const [externalRegion, setExternalRegion] = React.useState('');
  const [expectedBpm, setExpectedBpm] = React.useState(100);
  const [selectedFlorage, setSelectedFlorage] = React.useState<string[]>(['Clover (White)', 'Phacelia']);

  // ── AI generation state
  const [aiText, setAiText] = React.useState('');
  const [aiLoading, setAiLoading] = React.useState(false);

  // ── Collapsible sections
  const [showFlorage, setShowFlorage] = React.useState(true);
  const [showScenarios, setShowScenarios] = React.useState(true);
  const [showAI, setShowAI] = React.useState(true);

  // ── Scenario state
  const [schemeA, setSchemeA] = React.useState<Scenario>({
    hivesPerAcre: 1,
    framesPerHive: 8,
    label: 'Current field plan',
    colonyGrade: 'B',
  });
  const [schemeB, setSchemeB] = React.useState<Scenario>({
    hivesPerAcre: 1.5,
    framesPerHive: 10,
    label: 'Recommended plan',
    colonyGrade: 'A',
  });

  // ── Hooks
  const apiariesQuery = useApiaries();
  const apiaries = apiariesQuery.data ?? EMPTY_APIARIES;
  const activeApiary = React.useMemo(
    () => apiaries.find((apiary) => apiary.id === selectedApiaryId) || null,
    [apiaries, selectedApiaryId],
  );
  const activeApiaryForWeather = activeApiary || apiaries[0] || null;
  const { weather: livePlanWeather, loading: livePlanWeatherLoading } = useLiveWeather(
    Number((activeApiaryForWeather as any)?.latitude ?? -2.4167),
    Number((activeApiaryForWeather as any)?.longitude ?? 37.9667),
    5 * 60 * 1000
  );

  const hivesQuery = useHives(selectedApiaryId || undefined);
  const apiaryHives = hivesQuery.data ?? EMPTY_APIARY_HIVES;
  const flightPotentialQuery = useFlightPotential(selectedApiaryId || undefined);
  const flightPotential = flightPotentialQuery.data;

  // ── Effective values (merge apiary & external modes)
  const effectiveAcres = mode === 'apiary' ? acreage : externalAcres;
  const effectiveCrop = mode === 'apiary' ? (selectedCrop || activeApiary?.forage_type || 'Almonds') : florageCrop;
  const effectiveRegion = mode === 'apiary' ? (activeApiary?.name || 'Selected Apiary') : (externalRegion || 'Not specified');

  // ── Florage-weighted calculations
  const florageData = React.useMemo(() => {
    const picks = FLORAGE.filter((f) => selectedFlorage.includes(f.name));
    const avgScore = picks.length ? picks.reduce((s, p) => s + (p.nectar + p.pollen), 0) / (picks.length * 2) : 5;
    return { picks, avgScore, multiplier: avgScore / 10 };
  }, [selectedFlorage]);

  const florageCropData = FLORAGE_CROP_DATA[effectiveCrop] || FLORAGE_CROP_DATA['Almonds'];

  // Live synced Bloom Phenology, Weather & Flight Context from BloomPhenology / ActivityForecaster / HivePlacementMap
  const [sharedCtx, setSharedCtx] = React.useState<SharedPollinationContext>(() => loadSharedPollinationContext());
  React.useEffect(() => subscribePollinationContext(setSharedCtx), []);

  const scientificCrop = React.useMemo(() => getScientificCrop(effectiveCrop), [effectiveCrop]);
  const phenologyEval = React.useMemo(
    () =>
      evaluateBloomPhenologySync({
        cropIdOrName: scientificCrop.id,
        bbchStage: sharedCtx.bbchStage,
        ambientTempC: sharedCtx.ambientTempC,
        windKmh: sharedCtx.windKmh,
        precipMm: sharedCtx.precipMm,
        bloomIntensityPct: Math.round(bloomIntensity * 100),
        observedDailyBfhHours: sharedCtx.observedDailyBfhHours,
      }),
    [scientificCrop.id, sharedCtx.bbchStage, sharedCtx.ambientTempC, sharedCtx.windKmh, sharedCtx.precipMm, sharedCtx.observedDailyBfhHours, bloomIntensity],
  );

  const florageCalcs = React.useMemo(() => {
    const linked = sharedCtx.precisePlacement;
    const hectares = Math.max(
      0.2,
      linked && linked.hectares > 0 ? linked.hectares : effectiveAcres * 0.404686
    );
    const acreM2 = (linked && linked.acres > 0 ? linked.acres : effectiveAcres) * 4046.86;
    const florageMult = Math.max(0.4, florageData.multiplier);
    const activityMult = Math.max(0.3, expectedBpm / 100);
    const activeLambda = linked?.effectiveDecayLambdaM || scientificCrop.decayLambdaM;
    const singleHiveArea = Math.PI * activeLambda * activeLambda * florageMult * activityMult;
    const deployedHives =
      linked && linked.totalHives > 0
        ? linked.totalHives
        : Math.max(
            1,
            Math.round(effectiveAcres * Math.max(0.5, schemeA.hivesPerAcre || florageCropData.contractPerAc))
          );
    const spatialCoverage =
      linked != null
        ? Math.min(1, Math.max(0.4, linked.meanFieldSaturationPct / 100))
        : sharedCtx.placementMeanSatPct != null
        ? Math.min(1, Math.max(0.4, sharedCtx.placementMeanSatPct / 100))
        : 0.88;
    const yieldProof = computeScientificYieldProof({
      crop: scientificCrop,
      hectares,
      hives: deployedHives,
      framesPerHive: schemeA.framesPerHive || sharedCtx.framesPerHive || 8,
      ambientTempC: sharedCtx.ambientTempC,
      windKmh: sharedCtx.windKmh,
      competingFloraPressure: sharedCtx.competingFloraPressure,
      spatialCoverageFactor: Math.min(1, spatialCoverage * (0.7 + 0.3 * phenologyEval.syncIndex)),
      hiveCostUsd: sharedCtx.hiveCostUsd,
    });
    const precisionHives = yieldProof.optimalHivesFor90Saturation;
    const contractHives = Math.ceil(effectiveAcres * florageCropData.contractPerAc);
    const expectedSet = yieldProof.stigmaticSaturation;
    const yieldUplift = yieldProof.yieldLiftPct;
    return {
      acreM2,
      singleHiveArea,
      precisionHives,
      contractHives,
      expectedSet,
      yieldUplift,
      florageMult,
      activityMult,
      totalYieldGainKg: yieldProof.totalYieldGainKg,
      grossRevenueLiftUsd: yieldProof.grossRevenueLiftUsd,
      netRoiRatio: yieldProof.netRoiRatio,
      yieldLiftLowPct: yieldProof.yieldLiftLowPct,
      yieldLiftHighPct: yieldProof.yieldLiftHighPct,
      realizedVisitsPerFlower: yieldProof.realizedVisitsPerFlower,
      visitsFor95Set: scientificCrop.visitsFor95Set,
      bbchLabel: `${phenologyEval.stageMeta.code} (${phenologyEval.stageMeta.label})`,
      eppDays: phenologyEval.effectivePollinationPeriodDays,
      syncPct: Math.round(phenologyEval.syncIndex * 100),
      overlappingBfhHours: phenologyEval.overlappingBfhHours,
      citation: scientificCrop.citation,
      yieldProof,
    };
  }, [effectiveAcres, florageCropData, florageData, expectedBpm, scientificCrop, schemeA.hivesPerAcre, schemeA.framesPerHive, sharedCtx, phenologyEval]);

  // Publish planner updates to shared cross-tool context
  React.useEffect(() => {
    const hectares = Math.max(0.2, Math.round(effectiveAcres * 0.404686 * 10) / 10);
    saveSharedPollinationContext({
      cropId: scientificCrop.id,
      region: effectiveRegion,
      hectares,
      hives: Math.max(1, florageCalcs.precisionHives),
      framesPerHive: schemeA.framesPerHive || 8,
      observedBpm: expectedBpm,
    });
  }, [scientificCrop.id, effectiveRegion, effectiveAcres, florageCalcs.precisionHives, schemeA.framesPerHive, expectedBpm]);

  // ── Apiary-driven effects
  React.useEffect(() => {
    if (!selectedApiaryId && apiaries.length > 0) {
      setSelectedApiaryId(apiaries[0].id);
    }
  }, [apiaries, selectedApiaryId]);

  React.useEffect(() => {
    let mounted = true;
    const loadCropRequirements = async () => {
      try {
        const data = await beeyieldService.getCropRequirements();
        if (mounted) setCropRequirements(data || []);
      } catch (error) {
        console.error(error);
        if (mounted) setCropRequirements([]);
      }
    };
    loadCropRequirements();
    return () => { mounted = false; };
  }, []);

  const selectedCropRequirement = React.useMemo(() => {
    const normalized = String(selectedCrop || '').trim().toLowerCase();
    return cropRequirements.find((crop) => String(crop.crop_name || '').trim().toLowerCase() === normalized) || null;
  }, [cropRequirements, selectedCrop]);

  const targetFpa = React.useMemo(
    () => resolveTargetFpa(selectedCrop || activeApiary?.forage_type, cropRequirements) ?? 8,
    [activeApiary?.forage_type, cropRequirements, selectedCrop],
  );

  React.useEffect(() => {
    if (!activeApiary || mode === 'external') return;

    const resolvedAcreage = Math.max(1, Number(activeApiary.size_acres || 0) || 1);
    const avgFrames = apiaryHives.length
      ? apiaryHives.reduce((sum, hive) => sum + (Number(hive.frame_count) || 8), 0) / apiaryHives.length
      : Number(selectedCropRequirement?.target_frames_per_hive || 8);
    const currentHpa = apiaryHives.length ? apiaryHives.length / resolvedAcreage : Number(selectedCropRequirement?.hives_per_acre_recommended || 1);
    const recommendedFrames = Math.max(Number(selectedCropRequirement?.target_frames_per_hive || avgFrames || 8), 8);
    const recommendedHpa = Math.max(Number(selectedCropRequirement?.hives_per_acre_recommended || 0), targetFpa / Math.max(1, recommendedFrames));
    const baselineWeather = typeof flightPotential?.score === 'number'
      ? Math.max(0.4, Math.min(1, flightPotential.score / 100))
      : 0.9;

    setAcreage(resolvedAcreage);
    setWeatherFactor(Number(baselineWeather.toFixed(2)));
    setSelectedCrop((current) => {
      if (current) return current;
      if (activeApiary.forage_type) return String(activeApiary.forage_type);
      return selectedCropRequirement?.crop_name || cropRequirements[0]?.crop_name || dashboardPollinationCropNames[0];
    });
    setSchemeA({
      hivesPerAcre: Number(currentHpa.toFixed(2)),
      framesPerHive: Math.round(avgFrames || 8),
      label: 'Current field plan',
      colonyGrade: gradeFromFrames(avgFrames || 8),
    });
    setSchemeB({
      hivesPerAcre: Number(Math.max(currentHpa, recommendedHpa || 1).toFixed(2)),
      framesPerHive: Math.round(recommendedFrames),
      label: 'Recommended plan',
      colonyGrade: gradeFromFrames(recommendedFrames),
    });
  }, [activeApiary, apiaryHives, cropRequirements, flightPotential?.score, selectedCropRequirement, targetFpa, mode]);

  // ── Scenario math
  const calculateStats = React.useCallback(
    (scenario: Scenario) => {
      const currentFpa = calculateCurrentFPA(scenario.hivesPerAcre, scenario.framesPerHive, 1);
      const successProb = calculateSuccessProbability(currentFpa, targetFpa, weatherFactor, bloomIntensity);
      const yieldLoss = estimateYieldLoss(successProb);
      const costPerAcre = scenario.hivesPerAcre * 180;
      return { fpa: currentFpa, successProb, yieldLoss, costPerAcre };
    },
    [bloomIntensity, targetFpa, weatherFactor],
  );

  const statsA = calculateStats(schemeA);
  const statsB = calculateStats(schemeB);
  const betterPlan = statsA.successProb > statsB.successProb ? schemeA : schemeB;

  // ── Save plan
  const handleCommitPlan = async (scenario: Scenario, stats: ReturnType<typeof calculateStats>) => {
    setIsSaving(true);
    try {
      const { error } = await beeyieldService.savePollinationDeployment({
        field_name: activeApiary?.name || `Pollination plan ${new Date().toLocaleDateString()}`,
        crop_type: effectiveCrop,
        total_acres: effectiveAcres,
        target_fpa: targetFpa,
        actual_fpa: stats.fpa,
        bloom_intensity: bloomIntensity,
        forage_condition: weatherFactor,
        status: 'planned',
        metrics_json: {
          apiary_id: selectedApiaryId,
          apiary_name: activeApiary?.name,
          scheme: scenario,
          stats,
          live_hives: apiaryHives.length,
          florage_multiplier: florageCalcs.florageMult,
          activity_multiplier: florageCalcs.activityMult,
          precision_hives: florageCalcs.precisionHives,
          precise_placement_pads: sharedCtx.precisePlacement?.pads ?? [],
          mean_field_saturation_pct: sharedCtx.precisePlacement?.meanFieldSaturationPct ?? null,
          cold_spot_pct: sharedCtx.precisePlacement?.coldSpotPct ?? null,
        },
      });

      if (error) throw error;
      toast.success('Pollination plan saved.');
      onTabChange?.('precision-pollination-home', 'Plan saved to pollination overview.', 'view-registry');
    } catch (error) {
      console.error(error);
      toast.error('Could not save the plan.');
    } finally {
      setIsSaving(false);
    }
  };

  // ── AI generation
  const runAI = async () => {
    setAiLoading(true);
    setAiText('');
    const prompt = `As Beeyield AI, write a **Florage-Weighted Pollination Plan** for **${effectiveCrop}** on **${effectiveAcres} acres** in **${effectiveRegion}**.

Computed inputs:
- Field area: ${florageCalcs.acreM2.toFixed(0)} m² (${effectiveAcres} ac)
- Crop foraging radius: ${florageCropData.radius} m
- Florage diversity multiplier: ${florageCalcs.florageMult.toFixed(2)} (selected: ${selectedFlorage.join(', ') || 'none'})
- Activity multiplier: ${florageCalcs.activityMult.toFixed(2)} (expected ${expectedBpm} bees/min)
- Effective area per hive: ${(florageCalcs.singleHiveArea / 10000).toFixed(2)} ha
- **Precision hive requirement: ${florageCalcs.precisionHives} hives**
- Contract baseline (industry standard): ${florageCalcs.contractHives} hives
- Expected fruit/seed set: ${(florageCalcs.expectedSet * 100).toFixed(0)}%
- Yield uplift vs unpollinated baseline: ${florageCalcs.yieldUplift.toFixed(0)}%

Required sections:
1. **Hive Deployment Schedule** — when to place, in what configuration (perimeter vs grid vs strip).
2. **Florage Enhancement Plan** — 3 specific cover-crop or hedgerow species to plant for season-long support.
3. **Risk Mitigation** — 3 risks (weather, pesticides, pest pressure) with mitigations.
4. **ROI Estimate** — projected yield uplift in tons or kg per acre, marketable value vs hive rental cost.`;

    try {
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/beegpt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], promptVariant: 'bloom_flight' }),
      });
      if (!resp.ok || !resp.body) { toast.error('AI generation failed'); setAiLoading(false); return; }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let acc = '';
      let done = false;
      while (!done) {
        const { done: rd, value } = await reader.read();
        if (rd) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith('\r')) line = line.slice(0, -1);
          if (!line.startsWith('data: ')) continue;
          const j = line.slice(6).trim();
          if (j === '[DONE]') { done = true; break; }
          try {
            const p = JSON.parse(j);
            const c = p.choices?.[0]?.delta?.content;
            if (c) { acc += c; setAiText(acc); }
          } catch { /* partial JSON */ }
        }
      }
    } catch {
      toast.error('AI generation failed');
    } finally {
      setAiLoading(false);
    }
  };

  const toggleFlorage = (name: string) => {
    setSelectedFlorage((cur) => cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]);
  };

  const loading = apiariesQuery.isLoading || hivesQuery.isLoading;

  // ── If used as modal and not open, return null
  if (typeof isOpen === 'boolean' && !isOpen) return null;

  // ── Render
  const content = (
    <div className="space-y-6 relative z-10 pb-20">

      {/* ── Workspace Tabs: Planner | MOA View | MOA Run Comparison ── */}
      <div className="border-b border-border flex items-center gap-1 overflow-x-auto">
        {[
          { id: 'planner' as const, label: 'Pollination Planner', Icon: Target },
          { id: 'moa' as const, label: 'MOA View', Icon: Layers },
          { id: 'moa-compare' as const, label: 'MOA Run Comparison', Icon: ArrowLeftRight },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setPlannerTab(id)}
            className={cn(
              'h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 -mb-px transition-colors shrink-0',
              plannerTab === id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {plannerTab === 'moa' ? (
        <React.Suspense
          fallback={
            <div className="min-h-[320px] rounded-2xl border border-border bg-card flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> Loading MOA View...
            </div>
          }
        >
          <LazyMOAView isOpen={true} onClose={() => setPlannerTab('planner')} embedded={true} />
        </React.Suspense>
      ) : plannerTab === 'moa-compare' ? (
        <React.Suspense
          fallback={
            <div className="min-h-[320px] rounded-2xl border border-border bg-card flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> Loading MOA Run Comparison...
            </div>
          }
        >
          <LazyMOACompare isOpen={true} onClose={() => setPlannerTab('planner')} embedded={true} />
        </React.Suspense>
      ) : (
        <>

      {/* ── Live Scientific Yield Proof & Bloom-Flight Sync Banner ──── */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-foreground">
              {scientificCrop.name} · {phenologyEval.stageMeta.label}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Flowers stay open {phenologyEval.effectivePollinationPeriodDays} days · {phenologyEval.overlappingBfhHours} good bee hrs/day · Target {getEmpiricalCropBenchmark(scientificCrop.id).targetBeeHoursPerHaDay} bee hrs/ha
            </div>
          </div>
          {onTabChange && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button onClick={() => onTabChange('bloom-tracking')} className="h-9 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0">
                Bloom
              </button>
              <button onClick={() => onTabChange('precision-drilldown')} className="h-9 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0">
                Drill-Down
              </button>
              <button onClick={() => onTabChange('pollination-calcs')} className="h-9 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0">
                Calcs
              </button>
              <button onClick={() => onTabChange('site-map')} className="h-9 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0">
                Hive Map
              </button>
              <button onClick={() => onTabChange('flight-map')} className="h-9 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0">
                Flight Map
              </button>
              <button
                onClick={() => {
                  const flight = computeForageFlightBiophysics({
                    crop: scientificCrop,
                    ambientTempC: sharedCtx.ambientTempC,
                    windKmh: sharedCtx.windKmh,
                    relativeHumidityPct: sharedCtx.relativeHumidityPct ?? 58,
                    framesPerHive: schemeA.framesPerHive,
                  });
                  const linked = saveLinkedPollinationScenario({
                    sourceTool: 'pollination-engine',
                    cropId: scientificCrop.id,
                    cropName: scientificCrop.name,
                    acres: effectiveAcres,
                    hectares: Number((effectiveAcres * 0.404686).toFixed(2)),
                    hives: florageCalcs.precisionHives,
                    framesPerHive: schemeA.framesPerHive,
                    hivesPerAcre: Number((florageCalcs.precisionHives / Math.max(0.5, effectiveAcres)).toFixed(2)),
                    framesPerAcre: Number(((florageCalcs.precisionHives * schemeA.framesPerHive) / Math.max(0.5, effectiveAcres)).toFixed(1)),
                    recommendedHivesPerAcre: flight.recommendedHivesPerAcre,
                    optimalHives: florageCalcs.precisionHives,
                    gapHives: Math.max(0, florageCalcs.precisionHives - apiaryHives.length),
                    ambientTempC: sharedCtx.ambientTempC,
                    windKmh: sharedCtx.windKmh,
                    relativeHumidityPct: sharedCtx.relativeHumidityPct ?? 58,
                    competingFloraPct: Math.round((sharedCtx.competingFloraPressure ?? 0.2) * 100),
                    stigmaticSaturationPct: Math.round(florageCalcs.expectedSet * 100),
                    yieldLiftPct: Number(florageCalcs.yieldUplift.toFixed(1)),
                    yieldLiftLowPct: florageCalcs.yieldLiftLowPct,
                    yieldLiftHighPct: florageCalcs.yieldLiftHighPct,
                    netRoi: Number(florageCalcs.netRoiRatio.toFixed(1)),
                    optimalClusterSpacingM: flight.optimalClusterSpacingM,
                    effectiveForagingRadiusM: flight.effectiveForagingRadiusM,
                    effectiveFlightHoursPerDay: flight.effectiveFlightHoursPerDay,
                    flightStatus: flight.flightStatus,
                  });
                  onTabChange(
                    'assistant',
                    buildCebaPollinationPrompt({
                      bloom: getLinkedBloomPhenology(),
                      scenario: linked,
                      questionFocus: `EPP ${phenologyEval.effectivePollinationPeriodDays}d, Bloom x Flight Sync ${florageCalcs.syncPct}%, ${phenologyEval.overlappingBfhHours}h BFH/day.`,
                    })
                  );
                }}
                className="h-9 inline-flex items-center gap-1 px-3 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Ask Ceba
              </button>
              <button onClick={() => onTabChange('site-reports-tactical')} className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0">
                Report
              </button>
            </div>
          )}
        </div>
        <ColonyHealthPollinationGateCard onTabChange={onTabChange} />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-background/60 border border-border">
            <div className="text-xs text-muted-foreground">Yield Lift</div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">+{florageCalcs.yieldUplift.toFixed(1)}%</div>
            <div className="text-xs text-muted-foreground">CI +{florageCalcs.yieldLiftLowPct}–{florageCalcs.yieldLiftHighPct}%</div>
          </div>
          <div className="p-3 rounded-xl bg-background/60 border border-border">
            <div className="text-xs text-muted-foreground">Harvest Gain</div>
            <div className="text-lg font-bold text-foreground tabular-nums">+{florageCalcs.totalYieldGainKg.toLocaleString()} kg</div>
            <div className="text-xs text-muted-foreground">+${florageCalcs.grossRevenueLiftUsd.toLocaleString()}</div>
          </div>
          <div className="p-3 rounded-xl bg-background/60 border border-border">
            <div className="text-xs text-muted-foreground">Saturation</div>
            <div className="text-lg font-bold text-foreground tabular-nums">{Math.round(florageCalcs.expectedSet * 100)}%</div>
            <div className="text-xs text-muted-foreground">{florageCalcs.realizedVisitsPerFlower} / {florageCalcs.visitsFor95Set} visits</div>
          </div>
          <div className="p-3 rounded-xl bg-background/60 border border-border">
            <div className="text-xs text-muted-foreground">Bloom Sync</div>
            <div className={cn("text-lg font-bold tabular-nums", phenologyEval.syncStatus === 'optimal' ? 'text-emerald-600' : phenologyEval.syncStatus === 'moderate' ? 'text-amber-600' : 'text-red-600')}>
              {florageCalcs.syncPct}%
            </div>
            <div className="text-xs text-muted-foreground">{phenologyEval.overlappingBfhHours}h / {phenologyEval.receptivityWindowHours}h</div>
          </div>
          <div className="p-3 rounded-xl bg-background/60 border border-border col-span-2 lg:col-span-1">
            <div className="text-xs text-muted-foreground">90% Stocking</div>
            <div className="text-lg font-bold text-foreground tabular-nums">{florageCalcs.precisionHives} hives</div>
            <div className="text-xs text-muted-foreground">ROI {florageCalcs.netRoiRatio.toFixed(1)}×</div>
          </div>
        </div>
      </div>

      {/* ── Individual Crop Weather, VPD, Pressure & Forage Yield Causality ── */}
      <CropYieldCausalityPanel showCropSelector={true} />

      {/* ── Mode Toggle ─────────────────────────────────────────────── */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-card border border-border shadow-xs w-fit">
        <button
          onClick={() => setMode('apiary')}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            mode === 'apiary' ? 'bg-[#1B9157] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <MapPin className="w-3.5 h-3.5 inline-block mr-1.5" /> From Apiary
        </button>
        <button
          onClick={() => setMode('external')}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            mode === 'external' ? 'bg-[#1B9157] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Calculator className="w-3.5 h-3.5 inline-block mr-1.5" /> External Field
        </button>
      </div>

      {/* ── Input Fields ────────────────────────────────────────────── */}
      {mode === 'external' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl border border-border bg-muted/30">
          <Field label="Crop">
            <select value={florageCrop} onChange={(e) => setFlorageCrop(e.target.value)} className={inputCls}>
              {Object.keys(FLORAGE_CROP_DATA).map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Region / Location">
            <input value={externalRegion} onChange={(e) => setExternalRegion(e.target.value)} className={inputCls} placeholder="e.g. Your region or county" />
          </Field>
          <Field label="Field area (acres)">
            <input type="number" value={externalAcres} onChange={(e) => setExternalAcres(+e.target.value)} className={inputCls} />
          </Field>
          <Field label={`Expected colony activity: ${expectedBpm} bees/min`}>
            <input type="range" min={20} max={300} value={expectedBpm} onChange={(e) => setExpectedBpm(+e.target.value)} className="w-full accent-honey" />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              label: 'Acreage',
              value: acreage,
              accent: 'accent-primary',
              icon: MapPin,
              step: 1,
              min: 1,
              max: Math.max(10, Math.ceil(acreage * 2)),
              onChange: (value: number) => setAcreage(value),
            },
            {
              label: 'Weather factor',
              value: weatherFactor,
              display: `${Math.round(weatherFactor * 100)}%`,
              accent: 'accent-primary',
              icon: TrendingUp,
              step: 0.05,
              min: 0.2,
              max: 1,
              onChange: (value: number) => setWeatherFactor(value),
            },
            {
              label: 'Bloom intensity',
              value: bloomIntensity,
              display: `${Math.round(bloomIntensity * 100)}%`,
              accent: 'accent-honey',
              icon: Sparkles,
              step: 0.05,
              min: 0.3,
              max: 1.5,
              onChange: (value: number) => setBloomIntensity(value),
            },
          ].map((control) => (
            <div key={control.label} className={cn(glass.section, 'p-4')}>
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <control.icon className="h-4 w-4 text-foreground/70" />
                  <span className={glass.microLabel}>{control.label}</span>
                </div>
                <span className="text-base font-bold text-foreground">
                  {control.display || control.value}
                </span>
              </div>
              <input
                type="range"
                min={control.min}
                max={control.max}
                step={control.step}
                value={control.value}
                onChange={(event) => control.onChange(Number(event.target.value))}
                className={cn('w-full h-2 cursor-pointer rounded-full', control.accent)}
              />
            </div>
          ))}
        </div>
      )}

      {/* ── Activity BPM slider (apiary mode) ───────────────────────── */}
      {mode === 'apiary' && (
        <div className={cn(glass.section, 'p-4')}>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Zap className="h-4 w-4 text-honey" />
              <span className={glass.microLabel}>Expected colony activity: {expectedBpm} bees/min</span>
            </div>
            <span className="text-base font-bold text-honey">{florageCalcs.activityMult.toFixed(2)}×</span>
          </div>
          <input type="range" min={20} max={300} value={expectedBpm} onChange={(e) => setExpectedBpm(+e.target.value)} className="w-full h-2 cursor-pointer accent-honey" />
        </div>
      )}

      {/* ── Florage Diversity Selector ───────────────────────────────── */}
      <div className={cn(glass.section, 'p-5')}>
        <button
          onClick={() => setShowFlorage(!showFlorage)}
          className="flex items-center justify-between w-full"
        >
          <div className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-bold text-foreground">Surrounding Florage</h3>
            <span className="text-xs text-muted-foreground ml-1">({selectedFlorage.length} selected · {florageCalcs.florageMult.toFixed(2)}× multiplier)</span>
          </div>
          {showFlorage ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>
        <AnimatePresence>
          {showFlorage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <p className="text-xs text-muted-foreground mt-3 mb-3">Select all melliferous plants present within 1 km of the field</p>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto custom-scroll">
                {FLORAGE.map((f) => (
                  <button
                    key={f.name}
                    onClick={() => toggleFlorage(f.name)}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-xs border transition-all',
                      selectedFlorage.includes(f.name)
                        ? 'bg-honey/20 border-honey text-honey font-semibold'
                        : 'border-border text-muted-foreground hover:border-primary/50'
                    )}
                  >
                    {f.name} <span className="opacity-60">({((f.nectar + f.pollen) / 2).toFixed(0)})</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Florage-Weighted KPIs ───────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Precision hives" value={`${florageCalcs.precisionHives}`} highlight />
        <KPI label="Contract baseline" value={`${florageCalcs.contractHives}`} />
        <KPI label="Expected set" value={`${(florageCalcs.expectedSet * 100).toFixed(0)}%`} />
        <KPI label="Yield uplift" value={`+${florageCalcs.yieldUplift.toFixed(0)}%`} />
        <KPI label="Per-hive coverage" value={`${(florageCalcs.singleHiveArea / 10000).toFixed(2)} ha`} />
        <KPI label="Crop radius" value={`${florageCropData.radius} m`} />
        <KPI label="Florage mult" value={`${florageCalcs.florageMult.toFixed(2)}×`} />
        <KPI label="Activity mult" value={`${florageCalcs.activityMult.toFixed(2)}×`} />
      </div>

      {/* ── Scenario Comparison (Scheme A vs B) ─────────────────────── */}
      {mode === 'apiary' && (
        <div className={cn(glass.section, 'p-0 overflow-hidden')}>
          <button
            onClick={() => setShowScenarios(!showScenarios)}
            className="flex items-center justify-between w-full p-5"
          >
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">Scenario Comparison</h3>
              <span className="text-xs text-muted-foreground ml-1">Scheme A vs B · FPA analysis</span>
            </div>
            {showScenarios ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          <AnimatePresence>
            {showScenarios && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-5 pt-0">
                  {[
                    { scenario: schemeA, setScenario: setSchemeA, stats: statsA, accent: 'var(--primary)', accentClass: 'accent-primary', muted: 'text-primary' },
                    { scenario: schemeB, setScenario: setSchemeB, stats: statsB, accent: 'var(--honey)', accentClass: 'accent-honey', muted: 'text-honey' },
                  ].map(({ scenario, setScenario, stats, accent, accentClass, muted }) => (
                    <div key={scenario.label} className={cn(glass.section, 'p-6 space-y-6')}>
                      <div className="flex items-center justify-between border-b border-border pb-4">
                        <div>
                          <h3 className="text-sm font-bold tracking-tight text-foreground">{scenario.label}</h3>
                          <p className={cn(glass.microLabel, 'mt-1')}>
                            {effectiveCrop}
                          </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/20">
                          <Target className="h-5 w-5" style={{ color: accent }} />
                        </div>
                      </div>

                      <div className="space-y-5">
                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <label className={glass.microLabel}>Hives per acre</label>
                            <span className={cn('text-xl font-bold tabular-nums', muted)}>{scenario.hivesPerAcre.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min="0.5"
                            max="5"
                            step="0.1"
                            value={scenario.hivesPerAcre}
                            onChange={(event) => setScenario((current) => ({ ...current, hivesPerAcre: Number(event.target.value) }))}
                            className={cn('w-full h-2 cursor-pointer', accentClass)}
                          />
                        </div>

                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <label className={glass.microLabel}>Frames per hive</label>
                            <span className={cn('text-xl font-bold tabular-nums', muted)}>{scenario.framesPerHive}</span>
                          </div>
                          <input
                            type="range"
                            min="4"
                            max="18"
                            step="1"
                            value={scenario.framesPerHive}
                            onChange={(event) =>
                              setScenario((current) => {
                                const frames = Number(event.target.value);
                                return { ...current, framesPerHive: frames, colonyGrade: gradeFromFrames(frames) };
                              })
                            }
                            className={cn('w-full h-2 cursor-pointer', accentClass)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-border pt-4">
                        <CircularGauge value={stats.successProb} max={100} label="Success" accent={accent} />
                        <div className="rounded-2xl border border-border bg-muted/30 p-4 text-center">
                          <p className={glass.microLabel}>FPA</p>
                          <p className="mt-2 text-2xl font-bold text-foreground">{stats.fpa.toFixed(1)}</p>
                        </div>
                        <div className="rounded-2xl border border-border bg-muted/30 p-4 text-center">
                          <p className={glass.microLabel}>Yield loss</p>
                          <p className="mt-2 text-2xl font-bold text-red-500">-{stats.yieldLoss.toFixed(1)}%</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCommitPlan(scenario, stats)}
                        disabled={isSaving}
                        className={cn(glass.btnPrimary, 'h-11 w-full rounded-xl')}
                      >
                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                        <span>Save {scenario.label.toLowerCase()}</span>
                      </button>
                    </div>
                  ))}
                </div>

                {/* Plan comparison summary */}
                <div className={cn(glass.card, 'p-6 mx-5 mb-5')}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-2">
                      <p className={glass.microLabel}>Plan comparison</p>
                      <h3 className="text-2xl font-bold tracking-tight text-foreground">
                        Best projected result: <span className="text-primary">{betterPlan.label}</span>
                      </h3>
                      <p className="text-sm text-muted-foreground max-w-xl">
                        Target FPA is {targetFpa.toFixed(1)}. Current apiary inventory is {apiaryHives.length} hives across{' '}
                        {effectiveAcres} acres.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-4 lg:min-w-[320px]">
                      <div className="rounded-2xl border border-border bg-muted/10 p-4">
                        <p className={glass.microLabel}>Yield delta</p>
                        <p className="mt-2 text-2xl font-bold text-foreground">
                          {Math.abs(statsA.yieldLoss - statsB.yieldLoss).toFixed(1)}%
                        </p>
                      </div>
                      <div className="rounded-2xl border border-border bg-muted/10 p-4">
                        <p className={glass.microLabel}>Cost delta</p>
                        <p className="mt-2 text-2xl font-bold text-foreground">
                          ${Math.abs(statsA.costPerAcre - statsB.costPerAcre).toFixed(0)}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <span className={glass.badge}>{effectiveCrop}</span>
                    <span className={cn(glass.badge, 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20')}>{activeApiary?.name || 'No apiary selected'}</span>
                    <span className={cn(glass.badge, flightPotential?.status === 'optimal' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-amber-500/10 text-amber-600 border-amber-500/20')}>
                      {flightPotential?.status || 'Flight potential pending'}
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* ── AI Deployment Plan ──────────────────────────────────────── */}
      <div className={cn(glass.section, 'p-5')}>
        <button
          onClick={() => setShowAI(!showAI)}
          className="flex items-center justify-between w-full"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-honey" />
            <h3 className="text-sm font-bold text-foreground">AI Deployment Plan</h3>
            <span className="text-xs text-muted-foreground ml-1">Generate a full deployment strategy with ROI estimates</span>
          </div>
          {showAI ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>

        <AnimatePresence>
          {showAI && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-4">
                <button
                  onClick={runAI}
                  disabled={aiLoading}
                  className="w-full px-4 py-2.5 rounded-lg bg-gradient-amber text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Generate AI deployment plan
                </button>

                {aiText && (
                  <div className="p-5 rounded-xl border border-honey/30 bg-card mt-4">
                    <MarkdownRenderer content={aiText} />
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Linked tools footer ────────────────────────────────────── */}
      <div className="p-3 rounded-lg border border-border bg-card text-xs text-muted-foreground">
        <strong className="text-foreground">Linked tools:</strong> Pulls activity from <strong className="text-foreground">Activity Counter</strong>/<strong className="text-foreground">Forecaster</strong> and feeds hive plans into <strong className="text-foreground">Hive Placement Map</strong> and <strong className="text-foreground">Precision Drilldown</strong>.
      </div>
        </>
      )}
    </div>
  );

  // ── Wrapper: embedded dashboard page vs modal overlay
  if (embedded || (!isOpen && typeof isOpen !== 'boolean')) {
    // Dashboard page mode (embedded or no isOpen prop = default dashboard rendering)
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={glass.page}>
        <PageHeader
          icon={Binary}
          label="Pollination Planning"
          title={<>Pollination <span className="text-primary">Planning</span></>}
          subtitle="Florage-weighted precision model with scenario planning, AI deployment strategy, and plan comparison."
          actions={
            mode === 'apiary' ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={selectedApiaryId}
                  onChange={(event) => setSelectedApiaryId(event.target.value)}
                  className={cn(glass.input, 'h-10 min-w-[220px]')}
                  aria-label="Select apiary"
                  title="Select apiary"
                >
                  {apiaries.map((apiary) => (
                    <option key={apiary.id} value={apiary.id}>
                      {apiary.name}
                    </option>
                  ))}
                </select>
                <span className={cn(glass.badge, 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20')}>
                  {loading ? 'Loading...' : `${apiaryHives.length} live hives`}
                </span>
              </div>
            ) : (
              <span className={cn(glass.badge, 'bg-amber-500/10 text-amber-600 border-amber-500/20')}>
                External Field Mode
              </span>
            )
          }
        />
        <DailyPollinationWeatherBanner
          weather={livePlanWeather}
          locationLabel={activeApiaryForWeather?.name || livePlanWeather?.locationName}
          hives={apiaryHives as any}
          isLoading={livePlanWeatherLoading}
        />
        <CebaDataDrivenPollinationCard
          apiaryName={activeApiaryForWeather?.name || livePlanWeather?.locationName}
          latitude={activeApiaryForWeather?.latitude ?? null}
          longitude={activeApiaryForWeather?.longitude ?? null}
          hivesCount={apiaryHives.length}
          weather={livePlanWeather}
          cropName={selectedCrop || florageCrop}
          onApplyLiveCalibration={(prof) => {
            const wf = Math.max(0.45, Math.min(1.0, Number((prof.optimalFlightHours / 7.5).toFixed(2))));
            setWeatherFactor(wf);
            setSchemeB((prev) => ({
              ...prev,
              hivesPerAcre: Number(Math.max(1, prev.hivesPerAcre * prof.hiveDensityMultiplier).toFixed(2)),
            }));
            toast.success(`Applied today's trained data points (${prof.hiveDensityMultiplier}× hive density, ${prof.optimalFlightHours}h flight) to Pollination Planning.`);
          }}
          onAskCeba={onTabChange ? (prompt) => onTabChange('assistant', prompt) : undefined}
        />
        {content}
      </motion.div>
    );
  }

  // Modal overlay mode (BeeYield AI tools)
  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll">
      <div className="max-w-5xl mx-auto p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Target className="w-7 h-7 text-honey" />
            <div>
              <h1 className="font-sans text-2xl font-bold text-honey">Pollination Planning</h1>
              <p className="text-xs text-muted-foreground">Florage-weighted precision model · scenario comparison · AI deployment plan</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="w-9 h-9 rounded-xl border border-border hover:border-primary/50 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'apiary' && (
          <div className="flex items-center gap-3 mb-6">
            <select
              value={selectedApiaryId}
              onChange={(event) => setSelectedApiaryId(event.target.value)}
              className={cn(inputCls, 'max-w-xs')}
              aria-label="Select apiary"
              title="Select apiary"
            >
              {apiaries.map((apiary) => (
                <option key={apiary.id} value={apiary.id}>
                  {apiary.name}
                </option>
              ))}
            </select>
            <span className={cn(glass.badge, 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20')}>
              {loading ? 'Loading...' : `${apiaryHives.length} live hives`}
            </span>
          </div>
        )}

        <DailyPollinationWeatherBanner
          weather={livePlanWeather}
          locationLabel={activeApiaryForWeather?.name || livePlanWeather?.locationName}
          hives={apiaryHives as any}
          isLoading={livePlanWeatherLoading}
          className="mb-4"
        />

        <CebaDataDrivenPollinationCard
          apiaryName={activeApiaryForWeather?.name || livePlanWeather?.locationName}
          latitude={activeApiaryForWeather?.latitude ?? null}
          longitude={activeApiaryForWeather?.longitude ?? null}
          hivesCount={apiaryHives.length}
          weather={livePlanWeather}
          cropName={selectedCrop || florageCrop}
          onApplyLiveCalibration={(prof) => {
            const wf = Math.max(0.45, Math.min(1.0, Number((prof.optimalFlightHours / 7.5).toFixed(2))));
            setWeatherFactor(wf);
            setSchemeB((prev) => ({
              ...prev,
              hivesPerAcre: Number(Math.max(1, prev.hivesPerAcre * prof.hiveDensityMultiplier).toFixed(2)),
            }));
            toast.success(`Applied today's trained data points (${prof.hiveDensityMultiplier}× hive density, ${prof.optimalFlightHours}h flight) to Pollination Planning.`);
          }}
          onAskCeba={onTabChange ? (prompt) => onTabChange('assistant', prompt) : undefined}
          className="mb-6"
        />

        {content}
      </div>
    </div>
  );
};

export default PollinationEngine;
