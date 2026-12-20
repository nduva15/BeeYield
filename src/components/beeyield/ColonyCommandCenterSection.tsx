import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardList,
  Compass,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Apiary, IoTDevice, SensorReading } from '@/services/beeyieldService';
import { useBeeYieldWorkspace } from '@/contexts/BeeYieldWorkspaceContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  evaluateHiveAirDiseases,
  type HiveAirReading,
} from '@/lib/hive-air-disease-model';
import {
  fuseColonyModalities,
  type AcousticModalityInput,
  type VisionModalityInput,
} from '@/lib/multimodal-colony-fusion';
import { getLatestAiScans } from '@/lib/beeyield-ai-scan-sync';
import { getAllHiveFrameSenseFlags } from '@/services/frameSenseHiveFlagService';
import { resolveRegionFromCoords } from '@/lib/africanRegionsPollination';
import { evaluateColonyHealthGate } from '@/lib/colony-health-pollination-gate';
import { deferInputTask } from '@/lib/yieldToMain';
import { ColonyHealthPollinationGateCard } from './ColonyHealthPollinationGateCard';
import { SiteMicroclimateTopographyBanner } from './SiteMicroclimateTopographyBanner';
import { cn } from '@/lib/utils';

interface ColonyCommandCenterSectionProps {
  primaryApiary?: Apiary | null;
  devices: IoTDevice[];
  readings: SensorReading[];
  broodTempC?: number | null;
  onTabChange: (tab: string, message?: string, action?: string) => void;
}

export const ColonyCommandCenterSection: React.FC<ColonyCommandCenterSectionProps> = React.memo(({
  primaryApiary,
  devices,
  readings,
  broodTempC = null,
  onTabChange,
}) => {
  const workspace = useBeeYieldWorkspace();
  const { t } = useLanguage();
  const activeApiary = workspace?.selectedApiary || primaryApiary || null;
  const activeHive = workspace?.selectedHive || null;

  const lat =
    typeof activeApiary?.latitude === 'number' && Number.isFinite(activeApiary.latitude)
      ? activeApiary.latitude
      : -2.4167;
  const lon =
    typeof activeApiary?.longitude === 'number' && Number.isFinite(activeApiary.longitude)
      ? activeApiary.longitude
      : 37.9667;

  const regionalProfile = useMemo(() => resolveRegionFromCoords(lat, lon), [lat, lon]);

  // Build real Hive-Air readings from IoT sensor telemetry (zero synthetic data)
  const hiveAirAssessment = useMemo(() => {
    const airReadings: HiveAirReading[] = [];
    for (const r of readings || []) {
      const anyR = r as any;
      const tempC = Number(anyR.temperature ?? anyR.temperature_c ?? anyR.brood_temp_c);
      const humidityPct = Number(anyR.humidity ?? anyR.humidity_pct);
      const ts = String(anyR.recorded_at || anyR.timestamp || anyR.created_at || '');
      if (Number.isFinite(tempC) && Number.isFinite(humidityPct) && ts) {
        airReadings.push({
          timestamp: ts,
          tempC,
          humidityPct,
          gasResistanceOhm: typeof anyR.gas_resistance_ohm === 'number' ? anyR.gas_resistance_ohm : null,
          vocIndex: typeof anyR.voc_index === 'number' ? anyR.voc_index : null,
          weightKg: typeof anyR.weight === 'number' ? anyR.weight : (typeof anyR.weight_kg === 'number' ? anyR.weight_kg : null),
        });
      }
    }
    if (airReadings.length === 0) return null;
    return evaluateHiveAirDiseases(airReadings);
  }, [readings]);

  // Build latest Vision & Acoustic modality inputs from real local AI scan sync & FrameSense flags
  const { visionInput, acousticInput, scanCount, broodSolidityPct } = useMemo(() => {
    const rawScans = getLatestAiScans();
    const scans = Array.isArray(rawScans) ? rawScans : [];
    const rawFrameFlags = getAllHiveFrameSenseFlags();
    const frameFlags = Array.isArray(rawFrameFlags)
      ? rawFrameFlags
      : Object.values(rawFrameFlags || {});

    const matchesScope = (hiveId?: string | null, hiveCode?: string | null) => {
      if (!activeHive) return true;
      const targetId = String(activeHive.id || '').toLowerCase();
      const targetCode = String(activeHive.hive_code || activeHive.name || '').toLowerCase();
      return (
        String(hiveId || '').toLowerCase() === targetId ||
        String(hiveCode || '').toLowerCase() === targetCode
      );
    };

    const latestAcousticScan = scans.find(
      (s) => s.scanData.scanType === 'acoustic_audio' && matchesScope(s.scanData.hiveId, s.scanData.hiveCode),
    );
    let acoustic: AcousticModalityInput | null = null;
    if (latestAcousticScan) {
      const m = latestAcousticScan.scanData.metrics || {};
      const state = String(m.predictedState || m.state || 'Healthy').toLowerCase();
      const conf = Math.max(0.45, Math.min(0.99, Number(m.confidence ?? 0.72)));
      acoustic = {
        beeGateConfidence: Math.max(0.5, Math.min(1, Number(m.beeGateConfidence ?? 0.8))),
        probabilities: {
          Healthy: state.includes('healthy') ? conf : Math.max(0.05, 1 - conf),
          Queenless: state.includes('queenless') ? conf : 0.05,
          Swarming: state.includes('swarm') ? conf : 0.05,
          Stressed: state.includes('stress') || state.includes('distress') ? conf : 0.05,
        },
        snrDb: typeof m.snrDb === 'number' ? m.snrDb : undefined,
      };
    }

    const latestVisionScan = scans.find(
      (s) => s.scanData.scanType === 'framesense_comb' && matchesScope(s.scanData.hiveId, s.scanData.hiveCode),
    );
    const matchedFlag = frameFlags.find((f) => matchesScope(f.hiveId, f.hiveCode));
    let vision: VisionModalityInput | null = null;
    if (latestVisionScan) {
      const m = latestVisionScan.scanData.metrics || {};
      const varroaCount = Number(m.varroaMites ?? m.varroa_count ?? 0);
      vision = {
        beeCount: Number(m.beeCount ?? m.bee_count ?? 20),
        varroaMitesDetected: Number.isFinite(varroaCount) ? varroaCount : 0,
        calibratedClass: varroaCount >= 2 ? 'varroa' : String(m.predictedClass || 'healthy'),
        calibratedConfidence: Math.max(0.5, Math.min(0.99, Number(m.confidence ?? 0.8))),
        uncertain: false,
      };
    } else if (matchedFlag) {
      const isRisk = matchedFlag.severity === 'critical' || matchedFlag.severity === 'warning';
      vision = {
        beeCount: 25,
        varroaMitesDetected: matchedFlag.severity === 'critical' ? 3 : 0,
        calibratedClass: isRisk ? 'varroa' : 'healthy',
        calibratedConfidence: 0.78,
        uncertain: false,
      };
    }

    // Resolve real Brood Solidity % from latest FrameSense comb scan or persisted hive flag
    let resolvedBroodSolidity: number | null = null;
    if (latestVisionScan) {
      const m = latestVisionScan.scanData.metrics || {};
      const candidate = Number(m.broodSolidityPct ?? m.brood_solidity_pct ?? m.broodPct);
      if (Number.isFinite(candidate) && candidate >= 0 && candidate <= 100) {
        resolvedBroodSolidity = candidate;
      }
    }
    if (resolvedBroodSolidity === null && matchedFlag && typeof matchedFlag.broodPct === 'number') {
      resolvedBroodSolidity = matchedFlag.broodPct;
    }
    if (resolvedBroodSolidity === null) {
      const withBrood = frameFlags.filter((f) => typeof f.broodPct === 'number' && Number.isFinite(f.broodPct));
      if (withBrood.length > 0) {
        resolvedBroodSolidity =
          withBrood.reduce((sum, f) => sum + Number(f.broodPct), 0) / withBrood.length;
      }
    }

    return {
      visionInput: vision,
      acousticInput: acoustic,
      scanCount: scans.length,
      broodSolidityPct: resolvedBroodSolidity,
    };
  }, [activeHive]);

  const fusionAssessment = useMemo(
    () =>
      fuseColonyModalities({
        acoustic: acousticInput,
        vision: visionInput,
        hiveAir: hiveAirAssessment,
      }),
    [acousticInput, visionInput, hiveAirAssessment],
  );

  const hasAnyModality = fusionAssessment.modalitiesUsed.length > 0;

  const handleOpenMorningBrief = () => {
    deferInputTask(() => {
      const gate = evaluateColonyHealthGate({
        iotBroodTempC: broodTempC,
        iotDevicesSynced: devices.length,
      });
      const scopeLabel = activeHive
        ? `${activeApiary?.name || 'Primary Apiary'} / Hive ${activeHive.hive_code || activeHive.name}`
        : activeApiary?.name || 'Managed Apiary';
      const risksText =
        fusionAssessment.dominantRisks.length > 0
          ? fusionAssessment.dominantRisks
              .slice(0, 3)
              .map((r) => `${r.condition} (${Math.round(r.score * 100)}%, ${r.severity})`)
              .join('; ')
          : 'No acute cross-modal risks detected';
      const prompt =
        `Generate a concise Morning Apiary Briefing for ${scopeLabel} (${regionalProfile.regionName}, ${regionalProfile.subspecies}). ` +
        `Active modalities: ${fusionAssessment.modalitiesUsed.join(', ') || 'none yet'}. ` +
        `Fused colony status: ${hasAnyModality ? `${fusionAssessment.status} (${fusionAssessment.fusedHealthScore}/100)` : 'Awaiting fresh scans/telemetry'}. ` +
        `Dominant risks: ${risksText}. ` +
        `Pollination readiness gate: ${gate.gradeLabel} (eta_health=${gate.healthMultiplier}, Varroa=${gate.varroaLoadPct}%). ` +
        `Provide 3 prioritized 48-hour field actions respecting COLOSS BEEBOOK & honey-flow safety.`;
      onTabChange('assistant', prompt);
    });
  };

  const statusTone = !hasAnyModality
    ? 'border-border/80 bg-white dark:bg-card shadow-xs'
    : fusionAssessment.status === 'Healthy'
      ? 'border-emerald-200 dark:border-emerald-500/35 bg-white dark:bg-card shadow-xs ring-1 ring-emerald-500/10'
      : fusionAssessment.status === 'Critical'
        ? 'border-rose-300 dark:border-rose-500/45 bg-rose-50/40 dark:bg-rose-500/10 shadow-xs'
        : 'border-amber-300 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/10 shadow-xs';

  return (
    <section className="space-y-4 mt-4">
      {/* 1. 4-Modality Cross-Modal Colony Fusion Verdict & Morning Brief */}
      <div className={cn('rounded-2xl border p-4 sm:p-5 transition-colors', statusTone)}>
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                <Activity className="w-3.5 h-3.5" />
                4-Modality Colony Command Center
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 dark:bg-muted border border-border text-foreground">
                {activeApiary?.name || 'All Apiaries'}
                {activeHive ? ` · ${activeHive.hive_code || activeHive.name}` : ''}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300">
                {regionalProfile.subspecies} ({regionalProfile.cellPitchMm} mm)
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3 pt-0.5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {hasAnyModality
                  ? `${fusionAssessment.status} — ${fusionAssessment.fusedHealthScore}/100 Fused Colony Score`
                  : 'Awaiting Modality Telemetry or Field Scans'}
              </h2>
              {hasAnyModality && (
                <span className="text-xs font-mono font-medium text-muted-foreground">
                  Cross-modal agreement: {Math.round(fusionAssessment.crossModalAgreement * 100)}%
                </span>
              )}
            </div>

            {/* Brood Solidity (Sikiökakun tiiviys) Live Biometric Strip */}
            <div className="mt-2.5 p-3 rounded-xl border border-border/80 bg-neutral-50/80 dark:bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {t('brood_solidity')}
                  </span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[11px] font-bold font-mono',
                      broodSolidityPct === null
                        ? 'bg-neutral-200/70 dark:bg-muted text-muted-foreground'
                        : broodSolidityPct >= 85
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : broodSolidityPct >= 75
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                    )}
                  >
                    {broodSolidityPct !== null ? `${broodSolidityPct.toFixed(1)}%` : '—'}
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {broodSolidityPct === null
                      ? t('brood_solidity_unscanned')
                      : broodSolidityPct >= 85
                        ? t('brood_solidity_optimal')
                        : broodSolidityPct >= 75
                          ? t('brood_solidity_fair')
                          : t('brood_solidity_spotty')}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-200/80 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all',
                      broodSolidityPct === null
                        ? 'bg-neutral-400/50 w-0'
                        : broodSolidityPct >= 85
                          ? 'bg-emerald-500'
                          : broodSolidityPct >= 75
                            ? 'bg-amber-500'
                            : 'bg-rose-500',
                    )}
                    style={{ width: `${broodSolidityPct !== null ? Math.min(100, Math.max(4, broodSolidityPct)) : 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('brood_solidity_desc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('beevision-lab')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold transition-colors shrink-0 self-start sm:self-center cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {t('run_comb_scan')}
              </button>
            </div>

            {/* Active Modality Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border',
                  visionInput
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-neutral-50 dark:bg-muted/60 border-border text-muted-foreground',
                )}
              >
                <Camera className="w-3 h-3" />
                Image Analysis {visionInput ? 'Active' : 'No Scan'}
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border',
                  acousticInput
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-neutral-50 dark:bg-muted/60 border-border text-muted-foreground',
                )}
              >
                <AudioLines className="w-3 h-3" />
                Sound Analysis {acousticInput ? 'Active' : 'No Scan'}
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border',
                  hiveAirAssessment
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-neutral-50 dark:bg-muted/60 border-border text-muted-foreground',
                )}
              >
                <Radio className="w-3 h-3" />
                Hive-Air ({hiveAirAssessment ? `${hiveAirAssessment.dailySeries.length}d` : 'No IoT'})
              </span>
              {hiveAirAssessment && (
                <span className="text-xs text-muted-foreground font-mono pl-1">
                  Chalkbrood {Math.round(hiveAirAssessment.chalkbrood.risk * 100)}% · Nosema{' '}
                  {Math.round(hiveAirAssessment.nosema.risk * 100)}%
                </span>
              )}
            </div>

            {hasAnyModality && fusionAssessment.recommendations.length > 0 && (
              <p className="text-xs text-muted-foreground leading-relaxed pt-0.5 max-w-3xl">
                {fusionAssessment.recommendations[0]}
              </p>
            )}
            {!hasAnyModality && (
              <p className="text-xs text-muted-foreground leading-relaxed pt-0.5 max-w-3xl">
                Run an Image Analysis frame photo scan, a 10-second Sound Analysis check, or sync an ApiSense sensor to generate a corroborated cross-modal colony verdict.
              </p>
            )}
          </div>

          {/* Direct Action Cluster */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenMorningBrief}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold shadow-xs transition-colors active:scale-[0.98] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Morning Brief (Ceba AI)
            </button>
            <button
              type="button"
              onClick={() => onTabChange('beevision-lab')}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-white dark:bg-background hover:border-emerald-500/50 hover:bg-neutral-50 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors active:scale-[0.98] cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-600" />
              Image Analysis
            </button>
            <button
              type="button"
              onClick={() => onTabChange('sound-analysis')}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-white dark:bg-background hover:border-amber-500/50 hover:bg-neutral-50 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors active:scale-[0.98] cursor-pointer"
            >
              <AudioLines className="w-3.5 h-3.5 text-amber-600" />
              Sound Analysis
            </button>
            <button
              type="button"
              onClick={() => onTabChange('inspections')}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-white dark:bg-background hover:border-sky-500/50 hover:bg-neutral-50 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors active:scale-[0.98] cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
              Verify Scans ({scanCount})
            </button>
          </div>
        </div>

        {/* Dominant Risks Strip if any */}
        {fusionAssessment.dominantRisks.length > 0 && (
          <div className="mt-3 pt-3 border-t border-border/60 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-foreground inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Active Signals:
            </span>
            {fusionAssessment.dominantRisks.slice(0, 3).map((risk) => (
              <span
                key={risk.condition}
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-xs font-semibold border',
                  risk.severity === 'Critical' || risk.severity === 'High'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300',
                )}
              >
                {risk.condition}: {Math.round(risk.score * 100)}% ({risk.sources.join(' + ')})
              </span>
            ))}
            <button
              type="button"
              onClick={() => onTabChange('inspections')}
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Log Physical Check
            </button>
          </div>
        )}
      </div>

      {/* 2. Colony Health -> Pollination Readiness Gate */}
      <ColonyHealthPollinationGateCard
        iotBroodTempC={broodTempC}
        iotDevicesSynced={devices.length}
        onTabChange={onTabChange}
      />

      {/* 3. Live Site Microclimate, Topography & 7-AEZ Subspecies Envelope */}
      <div className="space-y-2">
        <SiteMicroclimateTopographyBanner
          latitude={activeApiary?.latitude}
          longitude={activeApiary?.longitude}
          compact={true}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-border bg-white dark:bg-card shadow-xs text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <strong className="text-foreground">{regionalProfile.regionName}:</strong> Optimal flight{' '}
            {regionalProfile.optimalTempLowC}–{regionalProfile.optimalTempHighC}°C · Absconding risk{' '}
            <strong className="text-foreground">{regionalProfile.abscondingRiskTier}</strong>
          </span>
          <span className="inline-flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{regionalProfile.flagshipCrops.slice(0, 4).join(', ')}</span>
            <button
              type="button"
              onClick={() => onTabChange('pollination-engine')}
              className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <Bot className="w-3 h-3" />
              Open Pollination Planner
            </button>
          </span>
        </div>
      </div>
    </section>
  );
});

ColonyCommandCenterSection.displayName = 'ColonyCommandCenterSection';

export default ColonyCommandCenterSection;
