import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calculator, Download, FileJson, Droplet, Flame, Wallet, History, ArrowUpRight, Zap, Activity, TrendingUp, Flower2, Truck, ShieldCheck, Gauge } from 'lucide-react';
import { toast } from 'sonner';
import { glass } from '@/components/beeyield/GlassTheme';
import { BeeYieldPageHeader, BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import SEO from '@/components/SEO';
import { cn } from '@/lib/utils';
import { exportCsvFile, exportJsonFile, sanitizeFiniteNumber } from '@/lib/dashboardExport';
import VarroaWashInterpreter from '@/components/calculators/VarroaWashInterpreter';
import {
    calculateHealthyHiveIndex,
    calculatePollinationMetrics,
    computeFrameAccountingLedger,
    HealthyHiveInputs,
} from '@/lib/pollinationCalculations';
import {
    fetchLiveIoTColonyHealth,
    summarizeIoTColonyHealth,
    type IoTColonyHealthSummary,
} from '@/lib/iot-colony-health-sync';
import { IoTColonyHealthStatusCard } from '@/components/beeyield/IoTColonyHealthStatusCard';
import { FrameAccountingLedgerCard } from '@/components/beeyield/FrameAccountingLedgerCard';

type FeedRatio = '1:1' | '2:1';

const NumberField = ({ label, value, min, max, step = 1, suffix, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; suffix?: string; onChange: (value: number) => void }) => {
    const lowerBound = typeof min === 'number' && Number.isFinite(min) ? min : 0;
    const upperBound = typeof max === 'number' && Number.isFinite(max) ? max : Number.MAX_SAFE_INTEGER;
    const safeDisplayValue = sanitizeFiniteNumber(value, lowerBound, upperBound, lowerBound);

    return (
        <label className="space-y-1.5 block">
            <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
            <div className="rounded-xl border border-border/80 bg-[#FAF8F3] dark:bg-muted/30 px-3.5 py-2.5 focus-within:border-[#1B9157] focus-within:ring-2 focus-within:ring-[#1B9157]/15 transition-all">
                <div className="flex items-center justify-between gap-3">
                    <input
                        type="number"
                        value={safeDisplayValue}
                        min={min}
                        max={max}
                        step={step}
                        onChange={(event) => {
                            const raw = event.target.value;
                            if (raw.trim() === '') {
                                onChange(lowerBound);
                                return;
                            }
                            onChange(sanitizeFiniteNumber(raw, lowerBound, upperBound, safeDisplayValue));
                        }}
                        className="w-full bg-transparent text-base font-bold text-foreground tabular-nums outline-none"
                    />
                    {suffix && <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground shrink-0">{suffix}</span>}
                </div>
            </div>
        </label>
    );
};

const RangeField = ({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) => {
    const safeValue = sanitizeFiniteNumber(value, 0.2, 1, 0.5);
    return (
        <label className="space-y-2 block">
            <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
                <span className="text-xs font-bold text-[#1B9157] tabular-nums">{Math.round(safeValue * 100)}%</span>
            </div>
            <input
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                value={safeValue}
                onChange={(event) => onChange(sanitizeFiniteNumber(event.target.value, 0.2, 1, safeValue))}
                className="w-full accent-[#1B9157] cursor-pointer"
            />
        </label>
    );
};

const BeeCalculatorSuite = () => {
    const [feedRatio, setFeedRatio] = React.useState<FeedRatio>('1:1');
    const [feedColonies, setFeedColonies] = React.useState(24);
    const [feedDays, setFeedDays] = React.useState(10);
    const [dailyFeedLiters, setDailyFeedLiters] = React.useState(0.75);
    const [proteinGrams, setProteinGrams] = React.useState(180);

    const [economicAcres, setEconomicAcres] = React.useState(180);
    const [economicHives, setEconomicHives] = React.useState(24);
    const [economicFrames, setEconomicFrames] = React.useState(9);
    const [targetFpa, setTargetFpa] = React.useState(10);
    const [contractPrice, setContractPrice] = React.useState(185);
    const [cropValuePerAcre, setCropValuePerAcre] = React.useState(1450);
    const [bloomIntensity, setBloomIntensity] = React.useState(0.92);
    const [forageCondition, setForageCondition] = React.useState(0.88);
    const [weatherRisk, setWeatherRisk] = React.useState(0.22);

    const [healthInputs, setHealthInputs] = React.useState<HealthyHiveInputs>({
        colonyFrames: 11,
        broodFrames: 5,
        queenPresenceScore: 0.95,
        weeklyFlightHours: 39,
        weatherQuality: 0.84,
        orientation: 'east',
    });

    const [hivesPerPallet, setHivesPerPallet] = React.useState(4);
    const [deploymentSpeed, setDeploymentSpeed] = React.useState(18);
    const [laneTurns, setLaneTurns] = React.useState(12);
    const [siteSpacingMeters, setSiteSpacingMeters] = React.useState(220);

    const [iotHealth, setIotHealth] = React.useState<IoTColonyHealthSummary>(() =>
        summarizeIoTColonyHealth([], []),
    );
    const [iotLoading, setIotLoading] = React.useState(false);
    const [frameOverrides, setFrameOverrides] = React.useState<Record<string, { beeFrames?: number; broodFrames?: number }>>({});

    const refreshIoTHealth = React.useCallback(async () => {
        setIotLoading(true);
        try {
            const summary = await fetchLiveIoTColonyHealth(economicFrames);
            setIotHealth(summary);
            if (summary.hasConnectedIoT && summary.connectedDeviceCount > 0) {
                setEconomicHives(summary.connectedDeviceCount);
            }
        } finally {
            setIotLoading(false);
        }
    }, [economicFrames]);

    React.useEffect(() => {
        void refreshIoTHealth();
    }, [refreshIoTHealth]);

    const accountedHives = React.useMemo(
        () =>
            iotHealth.hiveUnits.map((h) => {
                const key = h.hiveId || '';
                const ov = key ? frameOverrides[key] : undefined;
                if (!ov) return h;
                const cap = h.boxCapacityFrames ?? 10;
                const nextBee = Math.max(0, Math.min(cap, ov.beeFrames ?? h.frameCount));
                const nextBrood = Math.max(0, Math.min(nextBee, ov.broodFrames ?? h.broodFrames ?? Math.round(nextBee * 0.5)));
                return { ...h, frameCount: nextBee, broodFrames: nextBrood };
            }),
        [iotHealth.hiveUnits, frameOverrides],
    );

    const handleAdjustHiveFrames = React.useCallback(
        (hiveId: string, field: 'beeFrames' | 'broodFrames', delta: number) => {
            const base = accountedHives.find((h) => h.hiveId === hiveId);
            if (!base) return;
            const cap = base.boxCapacityFrames ?? 10;
            const curBee = base.frameCount;
            const curBrood = base.broodFrames ?? Math.round(curBee * 0.5);
            const nextBee = field === 'beeFrames' ? Math.max(0, Math.min(cap, curBee + delta)) : curBee;
            const nextBrood = field === 'broodFrames' ? Math.max(0, Math.min(nextBee, curBrood + delta)) : Math.min(nextBee, curBrood);
            setFrameOverrides((prev) => ({
                ...prev,
                [hiveId]: { beeFrames: nextBee, broodFrames: nextBrood },
            }));
        },
        [accountedHives],
    );

    const frameLedger = React.useMemo(
        () => computeFrameAccountingLedger(accountedHives, economicAcres, targetFpa),
        [accountedHives, economicAcres, targetFpa],
    );

    const economicMetrics = React.useMemo(() => calculatePollinationMetrics({
        totalAcres: economicAcres,
        targetFpa,
        averageFramesPerHive: economicFrames,
        bloomIntensity,
        forageCondition,
        weatherRisk,
        hives: accountedHives,
        colonyHealthMultiplier: iotHealth.colonyHealthMultiplier ?? undefined,
        requireIoT: true,
    }), [accountedHives, bloomIntensity, economicAcres, economicFrames, forageCondition, iotHealth.colonyHealthMultiplier, targetFpa, weatherRisk]);

    const healthyHiveMetrics = React.useMemo(() => calculateHealthyHiveIndex(healthInputs), [healthInputs]);

    const syrupLiters = React.useMemo(() => Number((feedColonies * feedDays * dailyFeedLiters).toFixed(1)), [dailyFeedLiters, feedColonies, feedDays]);
    const sugarKg = React.useMemo(() => Number((syrupLiters * (feedRatio === '1:1' ? 0.8 : 1.33)).toFixed(1)), [feedRatio, syrupLiters]);
    const proteinPattiesKg = React.useMemo(() => Number(((feedColonies * proteinGrams) / 1000).toFixed(1)), [feedColonies, proteinGrams]);
    const projectedPollinationRevenue = React.useMemo(() => Number((economicAcres * cropValuePerAcre * (economicMetrics.projectedYieldLiftPercent / 100)).toFixed(0)), [cropValuePerAcre, economicAcres, economicMetrics.projectedYieldLiftPercent]);
    const deploymentCost = React.useMemo(() => Number((economicHives * contractPrice).toFixed(0)), [contractPrice, economicHives]);
    const projectedRoi = React.useMemo(() => deploymentCost ? Number((((projectedPollinationRevenue - deploymentCost) / deploymentCost) * 100).toFixed(1)) : 0, [deploymentCost, projectedPollinationRevenue]);
    const palletsRequired = React.useMemo(() => Math.max(1, Math.ceil(economicMetrics.hivesRequired / Math.max(hivesPerPallet, 1))), [economicMetrics.hivesRequired, hivesPerPallet]);
    const routeDistanceKm = React.useMemo(() => Number(((palletsRequired * laneTurns * siteSpacingMeters) / 1000).toFixed(1)), [laneTurns, palletsRequired, siteSpacingMeters]);
    const fieldHours = React.useMemo(() => Number((routeDistanceKm / Math.max(deploymentSpeed, 1)).toFixed(1)), [deploymentSpeed, routeDistanceKm]);
    const overlapRisk = React.useMemo(() => Math.max(0, Math.round((siteSpacingMeters < 180 ? 28 : siteSpacingMeters < 220 ? 16 : 8) + (economicMetrics.saturationRisk === 'high' ? 12 : 0))), [economicMetrics.saturationRisk, siteSpacingMeters]);

    const buildCalculatorSnapshot = React.useCallback(() => {
        const sensorsConnected = Boolean(iotHealth.hasConnectedIoT);
        const provenanceLabel = sensorsConnected
            ? `iot_connected (${iotHealth.connectedDeviceCount} device${iotHealth.connectedDeviceCount === 1 ? '' : 's'})`
            : 'no_iot_connected (sensors_connected=false)';
        const dateStamp = new Date().toISOString().slice(0, 10);

        return {
            dateStamp,
            provenanceLabel,
            payload: {
                exported_at: new Date().toISOString(),
                sensors_connected: sensorsConnected,
                iot_connected_devices: iotHealth.connectedDeviceCount,
                iot_status_label: iotHealth.statusLabel,
                nutritional: {
                    feed_ratio: feedRatio,
                    colonies: feedColonies,
                    feed_days: feedDays,
                    daily_feed_liters_per_hive: dailyFeedLiters,
                    protein_grams_per_hive: proteinGrams,
                    total_syrup_liters: syrupLiters,
                    dry_sugar_kg: sugarKg,
                    protein_patties_kg: proteinPattiesKg,
                },
                treatment_healthy_hive_index: {
                    inputs: healthInputs,
                    healthy_hive_index_pct: healthyHiveMetrics.healthyHiveIndex,
                    weather_normalized_flight_score_pct: healthyHiveMetrics.weatherNormalizedFlightScore,
                    colony_strength_score_pct: healthyHiveMetrics.colonyStrengthScore,
                    brood_health_score_pct: healthyHiveMetrics.broodHealthScore,
                    deployment_readiness: healthyHiveMetrics.deploymentReadiness,
                    recommendation: healthyHiveMetrics.recommendation,
                },
                economic_roi: {
                    orchard_acres: economicAcres,
                    colonies_deployed: economicHives,
                    average_frames_per_hive: economicFrames,
                    target_fpa: targetFpa,
                    contract_price_usd: contractPrice,
                    crop_value_per_acre_usd: cropValuePerAcre,
                    bloom_intensity: bloomIntensity,
                    forage_condition: forageCondition,
                    weather_risk: weatherRisk,
                    has_iot_data: economicMetrics.hasData,
                    readiness_score_pct: economicMetrics.hasData ? economicMetrics.readinessScore : null,
                    effective_hives_per_acre: economicMetrics.hasData ? economicMetrics.effectiveHivesPerAcre : null,
                    effective_fpa: economicMetrics.hasData ? economicMetrics.effectiveFPA : null,
                    coverage_gap_hives: economicMetrics.hasData ? economicMetrics.coverageGapHives : null,
                    projected_pollination_revenue_usd: economicMetrics.hasData ? projectedPollinationRevenue : null,
                    deployment_cost_usd: deploymentCost,
                    projected_roi_pct: economicMetrics.hasData ? projectedRoi : null,
                    recommendation: economicMetrics.recommendation,
                },
                deployment_logistics: {
                    hives_per_pallet: hivesPerPallet,
                    deployment_speed_kmh: deploymentSpeed,
                    lane_turns: laneTurns,
                    site_spacing_meters: siteSpacingMeters,
                    pallets_required: palletsRequired,
                    route_distance_km: routeDistanceKm,
                    field_hours: fieldHours,
                    overlap_risk_pct: overlapRisk,
                },
            },
        };
    }, [
        bloomIntensity,
        contractPrice,
        cropValuePerAcre,
        dailyFeedLiters,
        deploymentCost,
        deploymentSpeed,
        economicAcres,
        economicFrames,
        economicHives,
        economicMetrics,
        feedColonies,
        feedDays,
        feedRatio,
        fieldHours,
        forageCondition,
        healthInputs,
        healthyHiveMetrics,
        hivesPerPallet,
        iotHealth.connectedDeviceCount,
        iotHealth.hasConnectedIoT,
        iotHealth.statusLabel,
        laneTurns,
        overlapRisk,
        palletsRequired,
        projectedPollinationRevenue,
        projectedRoi,
        proteinGrams,
        proteinPattiesKg,
        routeDistanceKm,
        siteSpacingMeters,
        sugarKg,
        syrupLiters,
        targetFpa,
        weatherRisk,
    ]);

    const handleExportPlanJson = React.useCallback(() => {
        const snap = buildCalculatorSnapshot();
        exportJsonFile(`beeyield-calculator-plan-${snap.dateStamp}.json`, snap.payload);
        toast.success('Calculator plan exported as JSON');
    }, [buildCalculatorSnapshot]);

    const handleExportPlanCsv = React.useCallback(() => {
        const snap = buildCalculatorSnapshot();
        const p = snap.payload;
        const rows: Array<[string, string, string | number | boolean | null, string, string]> = [
            ['Provenance', 'sensors_connected', p.sensors_connected, 'bool', snap.provenanceLabel],
            ['Provenance', 'iot_connected_devices', p.iot_connected_devices, 'devices', snap.provenanceLabel],
            ['Nutritional', 'feed_ratio', p.nutritional.feed_ratio, 'ratio', 'calculator_input'],
            ['Nutritional', 'total_syrup_liters', p.nutritional.total_syrup_liters, 'L', 'calculator_output'],
            ['Nutritional', 'dry_sugar_kg', p.nutritional.dry_sugar_kg, 'kg', 'calculator_output'],
            ['Nutritional', 'protein_patties_kg', p.nutritional.protein_patties_kg, 'kg', 'calculator_output'],
            ['Treatment / Healthy Hive Index', 'healthy_hive_index_pct', p.treatment_healthy_hive_index.healthy_hive_index_pct, '%', 'calculator_output'],
            ['Treatment / Healthy Hive Index', 'weather_normalized_flight_score_pct', p.treatment_healthy_hive_index.weather_normalized_flight_score_pct, '%', 'calculator_output'],
            ['Treatment / Healthy Hive Index', 'colony_strength_score_pct', p.treatment_healthy_hive_index.colony_strength_score_pct, '%', 'calculator_output'],
            ['Treatment / Healthy Hive Index', 'brood_health_score_pct', p.treatment_healthy_hive_index.brood_health_score_pct, '%', 'calculator_output'],
            ['Treatment / Healthy Hive Index', 'deployment_readiness', p.treatment_healthy_hive_index.deployment_readiness, 'tier', 'calculator_output'],
            ['Economic ROI', 'orchard_acres', p.economic_roi.orchard_acres, 'acres', 'calculator_input'],
            ['Economic ROI', 'colonies_deployed', p.economic_roi.colonies_deployed, 'hives', snap.provenanceLabel],
            ['Economic ROI', 'readiness_score_pct', p.economic_roi.readiness_score_pct ?? 'awaiting_iot', '%', snap.provenanceLabel],
            ['Economic ROI', 'effective_hives_per_acre', p.economic_roi.effective_hives_per_acre ?? 'awaiting_iot', 'hives/ac', snap.provenanceLabel],
            ['Economic ROI', 'effective_fpa', p.economic_roi.effective_fpa ?? 'awaiting_iot', 'fpa', snap.provenanceLabel],
            ['Economic ROI', 'projected_pollination_revenue_usd', p.economic_roi.projected_pollination_revenue_usd ?? 'awaiting_iot', 'USD', snap.provenanceLabel],
            ['Economic ROI', 'deployment_cost_usd', p.economic_roi.deployment_cost_usd, 'USD', 'calculator_output'],
            ['Economic ROI', 'projected_roi_pct', p.economic_roi.projected_roi_pct ?? 'awaiting_iot', '%', snap.provenanceLabel],
            ['Deployment Logistics', 'pallets_required', p.deployment_logistics.pallets_required, 'pallets', 'calculator_output'],
            ['Deployment Logistics', 'route_distance_km', p.deployment_logistics.route_distance_km, 'km', 'calculator_output'],
            ['Deployment Logistics', 'field_hours', p.deployment_logistics.field_hours, 'hours', 'calculator_output'],
            ['Deployment Logistics', 'overlap_risk_pct', p.deployment_logistics.overlap_risk_pct, '%', 'calculator_output'],
        ];
        exportCsvFile(
            `beeyield-calculator-plan-${snap.dateStamp}.csv`,
            ['Section', 'Metric', 'Value', 'Unit', 'Provenance'],
            rows,
        );
        toast.success('Calculator plan exported as CSV');
    }, [buildCalculatorSnapshot]);

    return (
        <BeeYieldPageShell className="space-y-6">
            <SEO
                title="Hives Per Acre Calculator & Precision Pollination Suite"
                description="Calculate exact hives per acre requirements, economic ROI, and in-hive pollination metrics. Plan apiary placements, feed ratios, and treatments while protecting bees."
                keywords="hives per acre model, precision pollination, bees, apiary, protecting bees, in hive pollination, in land pollination, pollination calculator, bee colony health calculator"
                url="/bee-calculator"
            />
            <BeeYieldPageHeader
                icon={Calculator}
                label="Universal Calculator Suite"
                title={<>Precision <span className="text-[#1B9157]">Forecasting</span></>}
                subtitle="Feeding math · Weather-normalized pollination · Deployment calculus"
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            onClick={handleExportPlanJson}
                            className={cn(glass.btnSecondary, 'h-9 text-xs')}
                            aria-label="Export Plan (JSON)"
                            title="Export Plan (JSON)"
                        >
                            <FileJson className="w-3.5 h-3.5 text-[#1B9157]" />
                            Export Plan (JSON)
                        </Button>
                        <Button
                            type="button"
                            onClick={handleExportPlanCsv}
                            className={cn(glass.btnSecondary, 'h-9 text-xs')}
                            aria-label="Export Plan (CSV)"
                            title="Export Plan (CSV)"
                        >
                            <Download className="w-3.5 h-3.5 text-[#1B9157]" />
                            Export Plan (CSV)
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void refreshIoTHealth()}
                            className={cn(glass.btnSecondary, 'h-9 text-xs')}
                            aria-label="Refresh live IoT data"
                            title="Refresh live IoT data"
                        >
                            <History className="w-3.5 h-3.5 text-[#1B9157]" />
                            Refresh Live Sync
                        </Button>
                    </div>
                }
            />

            <IoTColonyHealthStatusCard
                summary={iotHealth}
                loading={iotLoading}
                onRefresh={() => void refreshIoTHealth()}
            />

            <FrameAccountingLedgerCard
                ledger={frameLedger}
                targetFpa={targetFpa}
                totalAcres={economicAcres}
                onAdjustHiveFrames={handleAdjustHiveFrames}
            />

            <Tabs defaultValue="economic" className="w-full">
                <TabsList className="w-full h-12 p-1.5 bg-white dark:bg-card border border-border/80 shadow-xs rounded-2xl flex gap-1.5 mb-6 overflow-x-auto">
                    {[
                        { id: 'feeding', label: 'Nutritional', icon: Droplet },
                        { id: 'health', label: 'Treatment', icon: Flame },
                        { id: 'economic', label: 'Economic ROI', icon: Wallet },
                        { id: 'logistics', label: 'Deployment', icon: Zap },
                    ].map((tab) => (
                        <TabsTrigger key={tab.id} value={tab.id} className="flex-1 h-full rounded-xl data-[state=active]:bg-[#1B9157] data-[state=active]:text-white data-[state=active]:shadow-xs text-xs font-semibold text-muted-foreground hover:text-foreground transition-all flex items-center justify-center gap-2 whitespace-nowrap px-3">
                            <tab.icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{tab.label}</span>
                        </TabsTrigger>
                    ))}
                </TabsList>

                <TabsContent value="economic" className="mt-0 space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                        <Card className={cn(glass.card, 'xl:col-span-5 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                            <CardHeader className="border-b border-border/70"><CardTitle className="text-sm font-bold text-foreground">Pollination contract optimizer</CardTitle></CardHeader>
                            <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                                <NumberField label="Orchard size" value={economicAcres} min={10} max={1000000} step={5} suffix="ac" onChange={setEconomicAcres} />
                                <NumberField label="Colonies deployed" value={economicHives} min={1} max={100000} step={1} suffix="hives" onChange={setEconomicHives} />
                                <NumberField label="Average frames per hive" value={economicFrames} min={5} max={16} step={1} suffix="frames" onChange={setEconomicFrames} />
                                <NumberField label="Target frames per acre" value={targetFpa} min={4} max={16} step={1} suffix="fpa" onChange={setTargetFpa} />
                                <NumberField label="Contract price per hive" value={contractPrice} min={80} max={10000} step={5} suffix="usd" onChange={setContractPrice} />
                                <NumberField label="Crop value per acre" value={cropValuePerAcre} min={100} max={1000000} step={50} suffix="usd" onChange={setCropValuePerAcre} />
                                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                                    <RangeField label="Bloom intensity" value={bloomIntensity} onChange={setBloomIntensity} />
                                    <RangeField label="Forage condition" value={forageCondition} onChange={setForageCondition} />
                                    <RangeField label="Weather confidence" value={1 - weatherRisk} onChange={(value) => setWeatherRisk(Number((1 - value).toFixed(2)))} />
                                </div>
                            </CardContent>
                        </Card>

                        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[
                                { label: 'Readiness score', value: economicMetrics.hasData ? `${economicMetrics.readinessScore}%` : '—', icon: ShieldCheck, tone: 'text-[#1B9157]' },
                                { label: 'Effective Hives / Acre', value: economicMetrics.hasData ? economicMetrics.effectiveHivesPerAcre.toString() : '—', icon: Activity, tone: 'text-amber-700 dark:text-amber-400' },
                                { label: 'Coverage gap', value: economicMetrics.hasData ? `${economicMetrics.coverageGapHives} hives` : '—', icon: Flower2, tone: 'text-amber-700 dark:text-amber-400' },
                                { label: 'Effective FPA', value: economicMetrics.hasData ? `${economicMetrics.effectiveFPA} FPA` : '—', icon: Gauge, tone: 'text-sky-700 dark:text-sky-400' },
                            ].map((item) => (
                                <Card key={item.label} className={cn(glass.card, 'bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                    <CardContent className="p-5 space-y-2.5">
                                        <div className="flex items-center justify-between"><span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{item.label}</span><item.icon className={cn('w-4 h-4', item.tone)} /></div>
                                        <p className={cn('text-3xl font-bold tracking-tight tabular-nums', item.tone)}>{item.value}</p>
                                    </CardContent>
                                </Card>
                            ))}

                            <Card className={cn(glass.card, 'md:col-span-2 bg-[#12261E] border-emerald-900/50 text-white rounded-2xl')}>
                                <CardContent className="p-6 space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div><p className="text-xs font-bold uppercase tracking-wide text-[#F4D03F]">Projected season upside</p><h3 className="text-2xl font-bold tracking-tight tabular-nums mt-1.5">{economicMetrics.hasData ? `$${projectedPollinationRevenue.toLocaleString()}` : '—'}</h3></div>
                                        <Badge className="bg-white/10 text-white border border-white/15">{economicMetrics.hasData ? `ROI ${projectedRoi}%` : 'No IoT Data'}</Badge>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {[
                                            { label: 'Fruit set forecast', value: economicMetrics.hasData ? `${economicMetrics.predictedFruitSetPercent}%` : '—' },
                                            { label: 'Yield lift', value: economicMetrics.hasData ? `${economicMetrics.projectedYieldLiftPercent}%` : '—' },
                                            { label: 'Flight hours normalized', value: economicMetrics.hasData ? `${economicMetrics.normalizedFlightHours} h` : '—' },
                                        ].map((item) => <div key={item.label} className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-[11px] font-bold uppercase tracking-wide text-white/60">{item.label}</p><p className="mt-1.5 text-xl font-bold tabular-nums">{item.value}</p></div>)}
                                    </div>
                                    <div className="rounded-xl border border-[#F4D03F]/25 bg-[#F4D03F]/10 p-4 space-y-1.5">
                                        <p className="text-xs font-bold uppercase tracking-wide text-[#F4D03F]">Recommendation</p>
                                        <p className="text-sm font-semibold leading-relaxed">{economicMetrics.recommendation}</p>
                                        <p className="text-[11px] text-white/75">{economicMetrics.hasData ? `Recommended contract band: ${economicMetrics.recommendedHivesLow}-${economicMetrics.recommendedHivesHigh} hives.` : 'Connect an IoT hive sensor to compute live contract recommendations.'}</p>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="health" className="mt-0 space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                        <Card className={cn(glass.card, 'xl:col-span-5 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                            <CardHeader className="border-b border-border/70"><CardTitle className="text-sm font-bold text-foreground">Weather-normalized hive readiness</CardTitle></CardHeader>
                            <CardContent className="p-5 space-y-4">
                                <NumberField label="Populated frames" value={healthInputs.colonyFrames} min={3} max={16} step={1} suffix="frames" onChange={(value) => setHealthInputs((prev) => ({ ...prev, colonyFrames: value }))} />
                                <NumberField label="Brood frames" value={healthInputs.broodFrames} min={1} max={8} step={1} suffix="frames" onChange={(value) => setHealthInputs((prev) => ({ ...prev, broodFrames: value }))} />
                                <NumberField label="Weekly flight hours" value={healthInputs.weeklyFlightHours} min={8} max={60} step={1} suffix="hours" onChange={(value) => setHealthInputs((prev) => ({ ...prev, weeklyFlightHours: value }))} />
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <RangeField label="Queen certainty" value={healthInputs.queenPresenceScore} onChange={(value) => setHealthInputs((prev) => ({ ...prev, queenPresenceScore: value }))} />
                                    <RangeField label="Weather quality" value={healthInputs.weatherQuality} onChange={(value) => setHealthInputs((prev) => ({ ...prev, weatherQuality: value }))} />
                                </div>
                                <label className="space-y-1.5 block">
                                    <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Hive orientation</span>
                                    <select className="h-11 w-full rounded-xl border border-border/80 bg-[#FAF8F3] dark:bg-muted/30 px-3.5 text-sm font-semibold text-foreground outline-none focus:border-[#1B9157]" value={healthInputs.orientation} onChange={(event) => setHealthInputs((prev) => ({ ...prev, orientation: event.target.value as HealthyHiveInputs['orientation'] }))}>
                                        <option value="east">East facing</option>
                                        <option value="south">South facing</option>
                                        <option value="west">West facing</option>
                                        <option value="north">North facing</option>
                                    </select>
                                </label>
                            </CardContent>
                        </Card>

                        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[
                                { label: 'Healthy Hive Index', value: `${healthyHiveMetrics.healthyHiveIndex}%`, icon: ShieldCheck, tone: 'text-[#1B9157]' },
                                { label: 'Flight score', value: `${healthyHiveMetrics.weatherNormalizedFlightScore}%`, icon: Activity, tone: 'text-sky-700 dark:text-sky-400' },
                                { label: 'Colony strength', value: `${healthyHiveMetrics.colonyStrengthScore}%`, icon: TrendingUp, tone: 'text-amber-700 dark:text-amber-400' },
                                { label: 'Brood health', value: `${healthyHiveMetrics.broodHealthScore}%`, icon: Flower2, tone: 'text-amber-700 dark:text-amber-400' },
                            ].map((item) => (
                                <Card key={item.label} className={cn(glass.card, 'bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                    <CardContent className="p-5 space-y-2.5">
                                        <div className="flex items-center justify-between"><span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{item.label}</span><item.icon className={cn('w-4 h-4', item.tone)} /></div>
                                        <p className={cn('text-3xl font-bold tracking-tight tabular-nums', item.tone)}>{item.value}</p>
                                    </CardContent>
                                </Card>
                            ))}
                            <Card className={cn(glass.card, 'md:col-span-2 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                <CardContent className="p-6 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div><p className="text-xs font-bold uppercase tracking-wide text-[#1B9157]">Deployment readiness</p><h3 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-foreground">{healthyHiveMetrics.deploymentReadiness === 'deploy' ? 'Ready for premium bloom' : healthyHiveMetrics.deploymentReadiness === 'watch' ? 'Ready with monitoring' : 'Hold and strengthen'}</h3></div>
                                        <Badge className={cn(healthyHiveMetrics.deploymentReadiness === 'deploy' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200')}>{healthyHiveMetrics.deploymentReadiness}</Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground leading-relaxed">{healthyHiveMetrics.recommendation}</p>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                    <VarroaWashInterpreter />
                </TabsContent>

                <TabsContent value="feeding" className="mt-0 space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                        <Card className={cn(glass.card, 'xl:col-span-5 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                            <CardHeader className="border-b border-border/70"><CardTitle className="text-sm font-bold text-foreground">Feeding inventory planner</CardTitle></CardHeader>
                            <CardContent className="p-5 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <NumberField label="Colonies" value={feedColonies} min={1} max={100000} step={1} suffix="hives" onChange={setFeedColonies} />
                                    <NumberField label="Feed days" value={feedDays} min={1} max={365} step={1} suffix="days" onChange={setFeedDays} />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <NumberField label="Daily syrup per hive" value={dailyFeedLiters} min={0.1} max={25} step={0.05} suffix="liters" onChange={setDailyFeedLiters} />
                                    <NumberField label="Protein grams per hive" value={proteinGrams} min={50} max={5000} step={10} suffix="grams" onChange={setProteinGrams} />
                                </div>
                                <label className="space-y-2 block">
                                    <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Syrup ratio</span>
                                    <div className="grid grid-cols-2 gap-3">
                                        {(['1:1', '2:1'] as const).map((ratio) => <button key={ratio} type="button" onClick={() => setFeedRatio(ratio)} className={cn('h-11 rounded-xl border text-sm font-bold transition-all cursor-pointer', feedRatio === ratio ? 'border-[#1B9157] bg-emerald-50 text-[#1B9157]' : 'border-border/80 bg-[#FAF8F3] text-muted-foreground hover:text-foreground')}>{ratio}</button>)}
                                    </div>
                                </label>
                            </CardContent>
                        </Card>

                        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-4">
                            {[
                                { label: 'Total syrup', value: `${syrupLiters} L`, icon: Droplet, tone: 'text-sky-700 dark:text-sky-400' },
                                { label: 'Dry sugar needed', value: `${sugarKg} kg`, icon: Flame, tone: 'text-amber-700 dark:text-amber-400' },
                                { label: 'Protein patties', value: `${proteinPattiesKg} kg`, icon: Activity, tone: 'text-[#1B9157]' },
                            ].map((item) => (
                                <Card key={item.label} className={cn(glass.card, 'bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                    <CardContent className="p-5 space-y-2.5">
                                        <div className="flex items-center justify-between"><span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{item.label}</span><item.icon className={cn('w-4 h-4', item.tone)} /></div>
                                        <p className={cn('text-3xl font-bold tracking-tight tabular-nums', item.tone)}>{item.value}</p>
                                    </CardContent>
                                </Card>
                            ))}
                            <Card className={cn(glass.card, 'md:col-span-3 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                <CardContent className="p-6 space-y-2.5">
                                    <p className="text-xs font-bold uppercase tracking-wide text-[#1B9157]">Feed recommendation</p>
                                    <p className="text-sm text-muted-foreground leading-relaxed">Use {feedRatio} syrup while brood is building, then switch to 2:1 only if stores stay below target before transport. Protein demand stays highest during strong brood expansion, so keep patties distributed before the bloom rush.</p>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="logistics" className="mt-0 space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                        <Card className={cn(glass.card, 'xl:col-span-5 bg-white dark:bg-card border-border/80 rounded-2xl')}>
                            <CardHeader className="border-b border-border/70"><CardTitle className="text-sm font-bold text-foreground">Deployment calculus</CardTitle></CardHeader>
                            <CardContent className="p-5 space-y-4">
                                <NumberField label="Hives per pallet" value={hivesPerPallet} min={1} max={8} step={1} suffix="hives" onChange={setHivesPerPallet} />
                                <NumberField label="Average field speed" value={deploymentSpeed} min={4} max={40} step={1} suffix="km/h" onChange={setDeploymentSpeed} />
                                <NumberField label="Turn count per block" value={laneTurns} min={1} max={30} step={1} suffix="turns" onChange={setLaneTurns} />
                                <NumberField label="Spacing between drop points" value={siteSpacingMeters} min={80} max={400} step={10} suffix="meters" onChange={setSiteSpacingMeters} />
                            </CardContent>
                        </Card>

                        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[
                                { label: 'Pallets required', value: palletsRequired.toString(), icon: Truck, tone: 'text-[#1B9157]' },
                                { label: 'Route distance', value: `${routeDistanceKm} km`, icon: Zap, tone: 'text-sky-700 dark:text-sky-400' },
                                { label: 'Field hours', value: `${fieldHours} h`, icon: Activity, tone: 'text-amber-700 dark:text-amber-400' },
                                { label: 'Overlap risk', value: `${overlapRisk}%`, icon: Gauge, tone: overlapRisk > 20 ? 'text-amber-700 dark:text-amber-400' : 'text-[#1B9157]' },
                            ].map((item) => (
                                <Card key={item.label} className={cn(glass.card, 'bg-white dark:bg-card border-border/80 rounded-2xl')}>
                                    <CardContent className="p-5 space-y-2.5">
                                        <div className="flex items-center justify-between"><span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{item.label}</span><item.icon className={cn('w-4 h-4', item.tone)} /></div>
                                        <p className={cn('text-3xl font-bold tracking-tight tabular-nums', item.tone)}>{item.value}</p>
                                    </CardContent>
                                </Card>
                            ))}
                            <Card className={cn(glass.card, 'md:col-span-2 bg-[#12261E] border-emerald-900/50 text-white rounded-2xl')}>
                                <CardContent className="p-6 space-y-3">
                                    <div className="flex items-center justify-between gap-4">
                                        <div><p className="text-xs font-bold uppercase tracking-wide text-[#F4D03F]">Logistics note</p><h3 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight">Deploy {economicMetrics.recommendedHivesLow}-{economicMetrics.recommendedHivesHigh} hives with {palletsRequired} pallets</h3></div>
                                        <ArrowUpRight className="w-5 h-5 text-[#F4D03F] shrink-0" />
                                    </div>
                                    <p className="text-sm text-white/75 leading-relaxed">Current spacing keeps overlap risk at {overlapRisk}%. If bloom tightens, reduce spacing only after coverage gap falls under {economicMetrics.coverageGapFrames} frames.</p>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>
            </Tabs>
        </BeeYieldPageShell>
    );
};

export default BeeCalculatorSuite;
