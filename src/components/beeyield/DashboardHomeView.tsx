import { getNormalizedHarvestKey } from '@/data/canonicalHarvests';
import React from 'react';
import { motion } from 'framer-motion';
import {
    LayoutGrid,
    MapPin,
    Hexagon,
    ShieldCheck,
    ClipboardList,
    ArrowRight,
    Binary,
    Scale,
    HeartPulse,
    AlertTriangle,
    Sparkles,
    Bug,
    Plus,
    Camera,
    Volume2,
    Target,
    RefreshCw,
    Satellite,
    Brain,
    Activity,
} from 'lucide-react';
import { glass, PageHeader } from './GlassTheme';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useApiaries, useHives } from '@/hooks/useHives';
import { useSelectedApiary } from '@/hooks/useSelectedApiary';
import { useInspections } from '@/hooks/useInspections';
import { useHarvests, useBatches } from '@/hooks/useHarvests';
import { useBeeYieldWorkspace } from '@/contexts/BeeYieldWorkspaceContext';
import { useViewMode } from '@/contexts/ViewModeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Apiary, BatchView, Hive, Harvest, IoTDevice, SensorReading } from '@/services/beeyieldService';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { ActionableInsightsPanel } from '@/components/telemetry/ActionableInsightsPanel';
import { useSensorReadings } from '@/hooks/useSensorReadings';
import { extractSafeSensorTelemetry } from '@/lib/sensorDataSafety';
import {
    fetchLiveWeather,
    getWeatherMeta,
    type LiveWeatherData,
} from '@/services/weatherService';
import {
    getAllHiveFrameSenseFlags,
    subscribeToHiveFrameSenseFlags,
    type HiveFrameSenseFlag,
} from '@/services/frameSenseHiveFlagService';
import {
    isApiarySyncedToLiveGps,
    subscribeToGpsSync,
    syncGpsCoordinates,
    type SyncedGpsRecord,
} from '@/services/gpsSyncService';
import { ColonyCommandCenterSection } from './ColonyCommandCenterSection';
import { ApiaryWeatherApp } from './ApiaryWeatherApp';
import { UserHourlyDataHub } from './UserHourlyDataHub';
import { dashboardCommandService, type DashboardSystemStatus } from '@/services/dashboardCommandService';

interface ExtendedDashboardSystemStatus extends DashboardSystemStatus {
    acoustic: DashboardSystemStatus['acoustic'] & {
        checkpoint_quarantined?: boolean;
        quarantine_reason?: string | null;
        pollination_pam?: {
            available?: boolean;
            pam_weights_loaded?: boolean;
            evidence_tier?: string;
            window_sec?: number;
            target_precision?: number;
        };
    };
    satellite?: {
        provider?: string;
        cdse_configured?: boolean;
        stac_fallback_ready?: boolean;
        polygon_grid_endpoint?: string;
    };
    ceba_training?: {
        available?: boolean;
        status?: string;
        hourly_cron?: string;
        daily_cron?: string;
        hourly_runs_recorded?: number;
        daily_manifests_recorded?: number;
        latest_hourly_update?: { headline?: string } | null;
        latest_daily_update?: { headline?: string } | null;
        sensors_connected?: boolean;
    };
    swarm_governance?: {
        available?: boolean;
        status?: string;
        swarms_count?: number;
        invariants_valid?: boolean;
    };
}

interface DashboardHomeViewProps {
    devices?: IoTDevice[];
    readings?: SensorReading[];
    apiaries?: Apiary[];
    onTabChange: (tab: string, message?: string, action?: string) => void;
}

function ProfileRow({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-4 py-2.5 border-b border-border/60 last:border-b-0">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider shrink-0">
                {label}
            </span>
            <span className="text-xs font-semibold text-foreground text-right truncate">
                {value}
            </span>
        </div>
    );
}

const DashboardHomeView: React.FC<DashboardHomeViewProps> = ({
    onTabChange,
    readings: propReadings = [],
    devices = [],
    apiaries = [],
}) => {
    const { user, beeyieldUser } = useAuth();
    const effectiveUser = beeyieldUser || user;
    const workspace = useBeeYieldWorkspace();
    const { isFieldView } = useViewMode();
    const { language } = useLanguage();
    const isSw = (language || '').toLowerCase().startsWith('sw');

    React.useEffect(() => {
        try {
            const staleKeys = [
                'beeyield_local_harvests',
                'beeyield_local_harvests_v1',
                'beeyield_local_harvests_v2',
                'beeyield_timothy_harvests',
                'beeyield_timothy_harvests_v3',
                'beeyield_harvests',
            ];
            staleKeys.forEach((k) => localStorage.removeItem(k));
        } catch {
            // non-blocking
        }
    }, []);

    const apiariesQuery = useApiaries();
    const hivesQuery = useHives();
    const harvestsQuery = useHarvests();
    const batchesQuery = useBatches();
    const inspectionsQuery = useInspections();

    const sensorReadingsQuery = useSensorReadings();
    const readings = React.useMemo(() => {
        return propReadings && propReadings.length > 0 ? propReadings : (sensorReadingsQuery.data || []);
    }, [propReadings, sensorReadingsQuery.data]);

    const handleInsightAction = React.useCallback((actionType: string) => {
        switch (actionType) {
            case 'inspect':
                onTabChange('inspections');
                break;
            case 'treatment':
                onTabChange('varroa-simulator');
                break;
            case 'charge_battery':
            case 'view_telemetry':
                onTabChange('hive-health');
                break;
            case 'scale_inspection':
                onTabChange('inspections', 'Verify Hive Scale & 2:1 Syrup Reserves');
                break;
            case 'deploy_hive':
                onTabChange('site-map');
                break;
            case 'add_super':
                onTabChange('inspections', 'Log Super Expansion');
                break;
            default:
                onTabChange('inspections');
                break;
        }
    }, [onTabChange]);

    const userMetadata = React.useMemo(() => (effectiveUser as any)?.user_metadata || {}, [effectiveUser]);
    const fullName =
        userMetadata.first_name ||
        userMetadata.full_name ||
        (effectiveUser as any)?.email?.split('@')[0] ||
        (effectiveUser ? 'Apiary Owner' : 'Apiary Beekeeper');

    const loadedApiaries = React.useMemo(() => {
        const raw = Array.isArray(apiaries) && apiaries.length > 0 ? apiaries : apiariesQuery.data;
        if (Array.isArray(raw) && raw.length > 0) return raw;
        return [];
    }, [apiaries, apiariesQuery.data]);

    const [selectedApiaryId, setSelectedApiaryId] = useSelectedApiary(
        workspace?.selectedApiaryId || loadedApiaries[0]?.id,
    );

    // Stay synced with global workspace apiary switcher
    React.useEffect(() => {
        if (workspace?.selectedApiaryId && workspace.selectedApiaryId !== selectedApiaryId) {
            setSelectedApiaryId(workspace.selectedApiaryId);
        }
    }, [workspace?.selectedApiaryId, selectedApiaryId, setSelectedApiaryId]);

    const handleSelectApiary = React.useCallback(
        (id: string) => {
            setSelectedApiaryId(id);
            workspace?.setSelectedApiaryId?.(id);
        },
        [setSelectedApiaryId, workspace],
    );

    const primaryApiary = loadedApiaries.find((a) => a.id === selectedApiaryId) || loadedApiaries[0];

    const loadedHives = React.useMemo(() => {
        const raw = hivesQuery.data;
        if (Array.isArray(raw) && raw.length > 0) return raw;
        try {
            const cached = localStorage.getItem('beeyield_cached_hives') || localStorage.getItem('beeyield_hives');
            if (cached) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch {
            // non-blocking
        }
        return [];
    }, [hivesQuery.data]);

    const getHivesForApiary = React.useCallback(
        (apiary: Apiary | null | undefined) => {
            if (!apiary) return loadedHives;
            const targetName = String(apiary.name || '').toLowerCase();
            let matched = loadedHives.filter(
                (h: Hive) =>
                    (apiary.id && h.apiary_id === apiary.id) ||
                    (targetName && h.apiary_name && String(h.apiary_name).toLowerCase() === targetName) ||
                    (targetName && h.apiary?.name && String(h.apiary.name).toLowerCase() === targetName),
            );

            if (matched.length === 0 && (loadedApiaries.length === 1 || !apiary.id)) {
                matched = loadedHives;
            }

            return matched;
        },
        [loadedHives, loadedApiaries.length],
    );

    const userHarvests = React.useMemo(() => {
        if (!effectiveUser?.id) return [];

        const raw = harvestsQuery.data || [];
        const seen = new Set<string>();
        const deduped: Harvest[] = [];

        for (const h of raw) {
            const code = getNormalizedHarvestKey(h);
            if (code && !seen.has(code)) {
                seen.add(code);
                deduped.push(h);
            }
        }

        const userHiveIds = new Set(loadedHives.map((hive) => hive.id));
        const userApiaryIds = new Set(loadedApiaries.map((ap) => ap.id));
        return deduped.filter((h) => {
            const ownerId = (h as any).user_id;
            if (ownerId && String(ownerId) !== String(effectiveUser.id)) return false;
            if (ownerId && String(ownerId) === String(effectiveUser.id)) return true;
            if ((h as any).farmer_id && String((h as any).farmer_id) === String(effectiveUser.id)) return true;
            if (h.hive_id && userHiveIds.has(h.hive_id)) return true;
            if ((h as any).apiary_id && userApiaryIds.has((h as any).apiary_id)) return true;
            return false;
        });
    }, [harvestsQuery.data, effectiveUser?.id, loadedHives, loadedApiaries]);

    const userBatches = React.useMemo(() => {
        if (!effectiveUser?.id) return [];

        const raw = batchesQuery.data || [];
        const userBatchCodes = new Set(
            userHarvests.map((h) => h.batch_code || (h as any).batch).filter(Boolean),
        );
        const seen = new Set<string>();
        const deduped: BatchView[] = [];

        for (const b of raw) {
            const ownerId = (b as any).user_id;
            if (ownerId && String(ownerId) !== String(effectiveUser.id)) continue;
            const ownedDirectly = Boolean(ownerId && String(ownerId) === String(effectiveUser.id));
            const ownedByHarvest = Boolean(b.batch_code && userBatchCodes.has(b.batch_code));
            if (!ownedDirectly && !ownedByHarvest) continue;
            const code = getNormalizedHarvestKey(b);
            if (code && !seen.has(code)) {
                seen.add(code);
                deduped.push(b as any);
            }
        }

        for (const h of userHarvests) {
            const code = getNormalizedHarvestKey(h);
            if (code && !seen.has(code)) {
                seen.add(code);
                deduped.push({
                    id: h.batch_code || h.id,
                    batch_code: h.batch_code || h.id,
                    honey_type: h.honey_type,
                    harvest_date: h.harvest_date,
                    quantity_kg: h.quantity_kg,
                    color_grade: h.color_grade,
                    apiary: h.apiary || h.hive?.apiary || null,
                    apiary_name: h.apiary?.name || h.hive?.apiary?.name,
                    farmer: h.farmer || null,
                    farmer_name: h.farmer?.name,
                    hive: h.hive || null,
                    verification_status: h.is_verified ? 'verified' : 'pending',
                    blockchain_verified: Boolean(h.is_verified),
                    status: h.is_verified ? 'verified' : 'pending',
                    harvest: h,
                } as any);
            }
        }

        return deduped;
    }, [batchesQuery.data, userHarvests, effectiveUser?.id]);

    const batches = userBatches;

    // Live Weather State via WeatherAPI (stays synced with GPS coordinate updates)
    const [weather, setWeather] = React.useState<LiveWeatherData | null>(null);
    const [selectedCrop, setSelectedCrop] = React.useState<string>('none');
    const [isWeatherLoading, setIsWeatherLoading] = React.useState(false);
    const [systemStatus, setSystemStatus] = React.useState<ExtendedDashboardSystemStatus | null>(null);
    const [isSystemStatusLoading, setIsSystemStatusLoading] = React.useState(false);

    const loadSystemStatus = React.useCallback(async (isManual = false) => {
        setIsSystemStatusLoading(true);
        try {
            const payload = (await dashboardCommandService.getSystemStatus()) as ExtendedDashboardSystemStatus | null;
            if (payload) {
                setSystemStatus(payload);
                if (isManual) {
                    toast.success('System & model diagnostics refreshed');
                }
            }
        } catch {
            // Silent offline fallback
        } finally {
            setIsSystemStatusLoading(false);
        }
    }, []);

    React.useEffect(() => {
        void loadSystemStatus(false);
    }, [loadSystemStatus]);
    const [isSyncingGps, setIsSyncingGps] = React.useState(false);
    const [syncedGps, setSyncedGps] = React.useState<SyncedGpsRecord | null>(() =>
        isApiarySyncedToLiveGps(primaryApiary?.id, primaryApiary?.latitude, primaryApiary?.longitude),
    );

    React.useEffect(() => {
        setSyncedGps(
            isApiarySyncedToLiveGps(primaryApiary?.id, primaryApiary?.latitude, primaryApiary?.longitude),
        );
        return subscribeToGpsSync((record) => {
            if (!record.apiaryId || !primaryApiary?.id || record.apiaryId === primaryApiary.id) {
                setSyncedGps(record);
            }
        });
    }, [primaryApiary?.id, primaryApiary?.latitude, primaryApiary?.longitude]);

    const handleSyncLiveGps = React.useCallback(() => {
        if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
            toast.error('Geolocation is not supported by your browser.');
            return;
        }
        setIsSyncingGps(true);
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                try {
                    const rec = await syncGpsCoordinates({
                        latitude: pos.coords.latitude,
                        longitude: pos.coords.longitude,
                        apiaryId: primaryApiary?.id,
                        apiaryName: primaryApiary?.name,
                        source: 'dashboard_home',
                    });
                    if (rec) {
                        setSyncedGps(rec);
                        toast.success(
                            `Apiary synced to live GPS: ${rec.latitude.toFixed(4)}°, ${rec.longitude.toFixed(4)}°`,
                        );
                    }
                } finally {
                    setIsSyncingGps(false);
                }
            },
            (err) => {
                setIsSyncingGps(false);
                toast.error(`Could not detect GPS location: ${err.message}`);
            },
            { timeout: 10000, enableHighAccuracy: true },
        );
    }, [primaryApiary?.id, primaryApiary?.name]);

    const liveLat = syncedGps?.latitude ?? primaryApiary?.latitude;
    const liveLon = syncedGps?.longitude ?? primaryApiary?.longitude;
    const hasLiveCoords =
        liveLat != null && liveLon != null && Number.isFinite(Number(liveLat)) && Number.isFinite(Number(liveLon));

    const loadWeather = React.useCallback(
        async (isManual = false) => {
            const lat = syncedGps?.latitude ?? primaryApiary?.latitude;
            const lon = syncedGps?.longitude ?? primaryApiary?.longitude;
            if (lat == null || lon == null || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
                setWeather(null);
                setIsWeatherLoading(false);
                return;
            }
            setIsWeatherLoading(true);
            try {
                const data = await fetchLiveWeather(Number(lat), Number(lon), {
                    forceRefresh: isManual,
                    crop: selectedCrop,
                });
                setWeather(data);
                if (isManual) {
                    toast.success('Live weather & agriculture forecast synced from WeatherAPI');
                }
            } catch {
                setWeather(null);
            } finally {
                setIsWeatherLoading(false);
            }
        },
        [syncedGps?.latitude, syncedGps?.longitude, primaryApiary?.latitude, primaryApiary?.longitude, selectedCrop],
    );

    React.useEffect(() => {
        loadWeather(false);

        const intervalId = setInterval(() => {
            loadWeather(true);
        }, 10 * 60 * 1000);

        const onFocus = () => loadWeather(false);
        const onOnline = () => loadWeather(true);
        window.addEventListener('focus', onFocus);
        window.addEventListener('online', onOnline);

        return () => {
            clearInterval(intervalId);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('online', onOnline);
        };
    }, [loadWeather]);

    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

    const productionSummary = React.useMemo(() => {
        const totalHarvestedKg = userHarvests.reduce(
            (sum, h) => sum + (Number(h.quantity_kg ?? (h as any).weight_kg ?? 0) || 0),
            0,
        );
        const leftForBeesKg = userHarvests.reduce(
            (sum, h) => sum + (Number(h.quantity_left_for_bees_kg) || 0),
            0,
        );
        const verifiedBatches = userBatches.filter(
            (b) => b.verification_status === 'verified' || b.blockchain_verified,
        ).length;

        return {
            totalHarvestedKg,
            leftForBeesKg,
            verifiedBatches,
        };
    }, [userBatches, userHarvests]);

    const { Icon: WeatherIcon } = getWeatherMeta(weather?.weatherCode ?? 2);

    const getGradientOffsets = (min: number, max: number) => {
        const baseMin = 14;
        const baseMax = 36;
        const leftPct = Math.max(0, Math.min(100, ((min - baseMin) / (baseMax - baseMin)) * 100));
        const widthPct = Math.max(15, Math.min(100 - leftPct, ((max - min) / (baseMax - baseMin)) * 100));
        return { leftPct, widthPct };
    };

    // Live FrameSense hive flags (auto-updated whenever any FrameSense analysis completes)
    const [frameSenseFlags, setFrameSenseFlags] = React.useState<Record<string, HiveFrameSenseFlag>>(
        () => getAllHiveFrameSenseFlags(),
    );

    React.useEffect(() => {
        setFrameSenseFlags(getAllHiveFrameSenseFlags());
        return subscribeToHiveFrameSenseFlags(setFrameSenseFlags);
    }, []);

    // Real user-logged inspection diagnostics + FrameSense hive issues
    const recentInspections = React.useMemo(() => {
        const queryList: any[] = inspectionsQuery.data || [];
        const localList: any[] = [];
        try {
            const userKey = effectiveUser?.id ? `beeyield_local_inspections_v1_${effectiveUser.id}` : null;
            if (userKey) {
                const raw = localStorage.getItem(userKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) localList.push(...parsed);
                }
            }
        } catch {
            // non-blocking
        }

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        const resolveHiveName = (hiveId?: string | null, rawCode?: string | null) => {
            const matched = hiveId ? loadedHives.find((h) => h.id === hiveId) : undefined;
            const fromLoaded =
                matched?.hive_code ||
                (matched as any)?.name ||
                (matched as any)?.hive_number ||
                null;
            if (fromLoaded && !UUID_RE.test(String(fromLoaded))) return String(fromLoaded);
            if (rawCode && !UUID_RE.test(String(rawCode))) return String(rawCode);
            if (hiveId) return `Hive #${String(hiveId).slice(0, 6).toUpperCase()}`;
            return 'Colony';
        };

        const frameSenseRecords: any[] = Object.values(frameSenseFlags).map((flag) => ({
            id: `framesense-${flag.hiveId}-${flag.updatedAt}`,
            hive_id: flag.hiveId,
            hive_label: resolveHiveName(flag.hiveId, flag.hiveCode),
            colony_health: flag.flagged
                ? flag.severity === 'critical'
                    ? 'Critical'
                    : 'Flagged Issue'
                : 'Healthy',
            health_status: flag.flagged
                ? flag.severity === 'critical'
                    ? 'Critical'
                    : 'Warning'
                : 'Healthy',
            varroa_count: flag.miteDetected ? Math.max(1, flag.miteCount) : 0,
            varroa_sighting: flag.miteDetected
                ? flag.varroaIlePct !== null
                    ? `${flag.varroaIlePct.toFixed(1)}% ILE (${flag.miteCount} mite${flag.miteCount === 1 ? '' : 's'})`
                    : `${Math.max(1, flag.miteCount)} Mite${flag.miteCount === 1 ? '' : 's'} Flagged`
                : 'None Detected',
            queen_status: flag.flags.some((f) => f.code === 'queen_swarm_risk')
                ? 'Queen Cells Spotted'
                : 'FrameSense Scanned',
            queen_seen: !flag.flags.some((f) => f.code === 'queen_swarm_risk'),
            notes: flag.summary,
            ai_insights: flag.recommendedAction,
            irregularities: flag.flags.map((f) => f.label),
            flagged: flag.flagged,
            isFrameSense: true,
            inspected_on: flag.updatedAt.slice(0, 10),
            created_at: flag.updatedAt,
            user_id: effectiveUser?.id,
        }));

        const combined = [...frameSenseRecords, ...queryList, ...localList];
        const userHiveIds = new Set(loadedHives.map((h) => h.id));
        const userHiveCodes = new Set(loadedHives.map((h) => (h.hive_code || '').toLowerCase()));

        const filtered = combined.filter((i) => {
            const id = String(i.id || '');
            if (id.startsWith('insp-0') || id.startsWith('insp-kib-') || id === '') return false;
            if (effectiveUser?.id && i.user_id && i.user_id !== effectiveUser.id) return false;
            if (loadedHives.length > 0 && i.hive_id && !i.isFrameSense) {
                const matchesHive =
                    userHiveIds.has(i.hive_id) ||
                    userHiveCodes.has(String(i.hive_label || i.hive_code || '').toLowerCase());
                if (!matchesHive && !i.user_id) return false;
            }
            return true;
        });

        const seen = new Set<string>();
        const deduped: any[] = [];
        for (const item of filtered) {
            const key = item.id || JSON.stringify(item);
            if (!seen.has(key)) {
                seen.add(key);
                deduped.push(item);
            }
        }

        return deduped.sort((a, b) => {
            const flagDiff = Number(Boolean(b.flagged)) - Number(Boolean(a.flagged));
            if (flagDiff !== 0) return flagDiff;
            const dateA = new Date(a.inspected_on || a.inspection_date || a.created_at || 0).getTime();
            const dateB = new Date(b.inspected_on || b.inspection_date || b.created_at || 0).getTime();
            return dateB - dateA;
        });
    }, [frameSenseFlags, inspectionsQuery.data, effectiveUser?.id, loadedHives]);

    // Live Inspection Metrics computed strictly from real audits
    const { inspectionMetrics, flaggedIssuesCount } = React.useMemo(() => {
        const total = recentInspections.length;
        if (total === 0) {
            return {
                flaggedIssuesCount: 0,
                inspectionMetrics: [
                    { label: 'Monitored Colonies', value: `${loadedHives.length}`, icon: ClipboardList, tone: 'text-amber-700 dark:text-amber-400', desc: `${loadedHives.length} colonies in registry`, targetTab: 'beeyield' },
                    { label: 'Colony Health', value: '—', icon: HeartPulse, tone: 'text-muted-foreground', desc: 'Awaiting physical inspection audit', targetTab: 'hive-health' },
                    { label: 'Colonies with Issues', value: '0 Flagged', icon: AlertTriangle, tone: 'text-muted-foreground', desc: 'No health issues reported', targetTab: 'beeyield' },
                    { label: 'Avg Varroa Load', value: '—', icon: Bug, tone: 'text-muted-foreground', desc: 'No mite diagnostics logged', targetTab: 'varroa-simulator' },
                ],
            };
        }

        const healthyCount = recentInspections.filter((i) => {
            const s = String(i.colony_health || i.health_status || '').toLowerCase();
            return s.includes('good') || s.includes('healthy') || s.includes('optimal');
        }).length;
        const healthPct = Math.round((healthyCount / total) * 100);

        const issuesCount = recentInspections.filter((i) => {
            const s = String(i.colony_health || i.health_status || '').toLowerCase();
            const miteCount = Number(i.varroa_count ?? i.varroa_mite_count ?? 0);
            return (
                Boolean(i.flagged) ||
                s.includes('critical') ||
                s.includes('risk') ||
                s.includes('weak') ||
                s.includes('queenless') ||
                s.includes('flagged') ||
                s.includes('monitor') ||
                s.includes('warning') ||
                miteCount > 0
            );
        }).length;

        const varroaTests = recentInspections.filter(
            (i) => typeof i.varroa_count === 'number' || typeof i.varroa_mite_count === 'number',
        );
        const avgVarroa =
            varroaTests.length > 0
                ? (
                      varroaTests.reduce(
                          (acc, curr) => acc + Number(curr.varroa_count ?? curr.varroa_mite_count ?? 0),
                          0,
                      ) / varroaTests.length
                  ).toFixed(1)
                : null;

        return {
            flaggedIssuesCount: issuesCount,
            inspectionMetrics: [
                { label: 'Monitored Colonies', value: `${loadedHives.length}`, icon: ClipboardList, tone: 'text-amber-700 dark:text-amber-400', desc: `${total} inspection reports logged`, targetTab: 'beeyield' },
                { label: 'Colony Health', value: `${healthPct}% Optimal`, icon: HeartPulse, tone: healthPct >= 80 ? 'text-[#1B9157] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400', desc: `${healthyCount} of ${total} inspections healthy`, targetTab: 'hive-health' },
                { label: 'Colonies with Issues', value: `${issuesCount} Flagged`, icon: AlertTriangle, tone: issuesCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#1B9157] dark:text-emerald-400', desc: issuesCount > 0 ? 'Requires beekeeper review' : 'Zero brood diseases observed', targetTab: 'beeyield' },
                { label: 'Avg Varroa Load', value: avgVarroa !== null ? `${avgVarroa} Mites` : '—', icon: Bug, tone: avgVarroa !== null && Number(avgVarroa) <= 2 ? 'text-[#1B9157] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400', desc: avgVarroa !== null ? '<1.0% safe biological threshold' : 'No tests logged', targetTab: 'varroa-simulator' },
            ],
        };
    }, [recentInspections, loadedHives.length]);

    const agronomicInputs = React.useMemo(() => {
        const hasConnectedDevice = Array.isArray(devices) && devices.length > 0;
        const activeDevice = hasConnectedDevice
            ? devices.find((d) => d.status === 'active') || devices[0]
            : null;

        const latestReading = Array.isArray(readings) && readings.length > 0 ? readings[0] : null;
        const safe = extractSafeSensorTelemetry(latestReading);

        let weightDelta24h: number | null = null;
        if (Array.isArray(readings) && readings.length >= 2) {
            const currentW = (readings[0] as any)?.weight_kg ?? (readings[0] as any)?.weight ?? null;
            const prevW =
                (readings[readings.length - 1] as any)?.weight_kg ??
                (readings[readings.length - 1] as any)?.weight ??
                null;
            if (typeof currentW === 'number' && typeof prevW === 'number') {
                weightDelta24h = currentW - prevW;
            }
        }

        const varroaInspection = recentInspections.find((i) => {
            const count = Number(i.varroa_count ?? i.varroa_mite_count ?? 0);
            const notes = String(i.notes || '').toLowerCase();
            return count > 2 || notes.includes('varroa');
        });
        const highestVarroaCount = varroaInspection
            ? Number(varroaInspection.varroa_count ?? varroaInspection.varroa_mite_count ?? 3)
            : null;
        const hasVarroaIssue = Boolean(varroaInspection);
        const batteryPct = safe.battery.value ?? (activeDevice ? activeDevice.battery_level : null);

        return {
            hiveCode: primaryApiary?.name || 'Managed Apiary',
            hasConnectedDevice,
            temperature_c: hasConnectedDevice ? safe.temperature.value ?? null : null,
            humidity_pct: hasConnectedDevice ? safe.humidity.value ?? null : null,
            weight_kg: hasConnectedDevice ? safe.weight.value ?? null : null,
            weight_delta_24h: weightDelta24h,
            acoustic_hz: hasConnectedDevice ? safe.acoustics.peakHz ?? null : null,
            acoustic_db: hasConnectedDevice ? safe.acoustics.dbLevel ?? null : null,
            battery_pct: batteryPct,
            varroa_count: highestVarroaCount,
            varroa_detected: hasVarroaIssue,
            bloom_stage_pct: null,
            forager_flight_index: null,
        };
    }, [readings, devices, recentInspections, primaryApiary?.name]);

    const biosecurityStatus = React.useMemo(() => {
        if (flaggedIssuesCount > 0 || agronomicInputs.varroa_detected) {
            return {
                label: `${Math.max(1, flaggedIssuesCount)} Flagged`,
                tone: 'text-rose-600 dark:text-rose-400',
                Icon: AlertTriangle,
            };
        }
        if (recentInspections.length > 0) {
            return {
                label: 'Verified Optimal',
                tone: 'text-[#1B9157] dark:text-emerald-400',
                Icon: ShieldCheck,
            };
        }
        return {
            label: 'Awaiting Audit',
            tone: 'text-amber-700 dark:text-amber-400',
            Icon: ShieldCheck,
        };
    }, [flaggedIssuesCount, agronomicInputs.varroa_detected, recentInspections.length]);

    const topKpis = [
        {
            label: 'Apiaries',
            value: loadedApiaries.length,
            icon: MapPin,
            accent: 'text-[#1B9157] bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
            hint: primaryApiary?.name || (loadedApiaries.length > 0 ? 'Active Station' : 'Register your first apiary'),
            tab: 'places',
        },
        {
            label: 'Managed Hives',
            value: loadedHives.length,
            icon: Hexagon,
            accent: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
            hint: `${devices.length} IoT sensor${devices.length === 1 ? '' : 's'} linked`,
            tab: 'beeyield',
        },
        {
            label: 'Certified Yield',
            value: `${productionSummary.totalHarvestedKg.toFixed(1)} kg`,
            icon: Scale,
            accent: 'text-[#1B9157] bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
            hint: `${userHarvests.length} harvest log${userHarvests.length === 1 ? '' : 's'} recorded`,
            tab: 'harvests',
        },
        {
            label: 'My Batches',
            value: userBatches.length,
            icon: Binary,
            accent: 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/30',
            hint: userBatches.length > 0 ? `${productionSummary.verifiedBatches} verified on ledger` : 'No batches logged yet',
            tab: 'label-generator',
        },
    ];

    const quickWorkflows = [
        { id: 'inspections', label: 'Hive Inspections', sub: `${loadedHives.length} hives monitored`, icon: ClipboardList },
        { id: 'places', label: 'Apiary Stations', sub: 'GPS & live weather', icon: MapPin },
        { id: 'beeyield', label: 'Colony Inventory', sub: 'Strength & frames', icon: Hexagon },
        { id: 'harvests', label: 'Harvest Batches', sub: `${productionSummary.totalHarvestedKg.toFixed(1)} kg recorded`, icon: Binary },
        { id: 'label-generator', label: 'HoneyTrace QR', sub: 'Batch verification', icon: ShieldCheck },
        { id: 'assistant', label: 'Ceba AI Copilot', sub: 'EN / Kiswahili advisor', icon: Sparkles },
        { id: 'beevision-lab', label: 'Image Analysis', sub: 'Comb & mite scan', icon: Camera },
        { id: 'sound-analysis', label: 'Sound Analysis', sub: 'Edge sound check', icon: Volume2 },
    ];

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="w-full space-y-5 sm:space-y-6 pb-8"
        >
            {/* 1. HERO HEADER */}
            <PageHeader
                icon={LayoutGrid}
                label="BeeYield AI Dashboard"
                color="text-[#1B9157]"
                bg="bg-emerald-50 dark:bg-emerald-500/15"
                borderColor="border-emerald-200 dark:border-emerald-500/30"
                title={
                    <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                        {greeting}, {fullName}
                    </span>
                }
                subtitle="Live Colony Data, Microclimate Weather & Precision Apiculture OS"
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onTabChange('inspections')}
                            className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                        >
                            <Plus className="w-4 h-4 stroke-[2.5]" />
                            Add Diagnostic
                        </button>
                        <button
                            type="button"
                            onClick={() => onTabChange('places')}
                            className="h-9 px-3.5 rounded-xl border border-border bg-white dark:bg-card hover:bg-neutral-50 dark:hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                        >
                            <MapPin className="w-3.5 h-3.5 text-amber-600" />
                            Apiary Stations
                        </button>
                        <button
                            type="button"
                            onClick={() => onTabChange('pollination-engine')}
                            className="h-9 px-3.5 rounded-xl border border-border bg-white dark:bg-card hover:bg-neutral-50 dark:hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                        >
                            <Target className="w-3.5 h-3.5 text-[#1B9157]" />
                            Pollination
                        </button>
                    </div>
                }
            />

            {/* 2. TOP EXECUTIVE KPI STRIP (MOVED ABOVE THE FOLD) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {topKpis.map((card) => (
                    <button
                        key={card.label}
                        type="button"
                        onClick={() => onTabChange(card.tab)}
                        className="text-left rounded-2xl border border-border/80 bg-white dark:bg-card hover:border-[#1B9157]/45 p-4 sm:p-5 shadow-xs transition-all group cursor-pointer"
                    >
                        <div className="flex items-center justify-between gap-2 mb-3">
                            <div className={cn('w-9 h-9 rounded-xl border flex items-center justify-center shrink-0', card.accent)}>
                                <card.icon className="w-4 h-4" />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                {card.label}
                            </span>
                        </div>
                        <div className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
                            {card.value}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 truncate group-hover:text-foreground transition-colors">
                            {card.hint}
                        </p>
                    </button>
                ))}
            </div>

            {/* 3. 4-MODALITY COLONY COMMAND CENTER */}
            <ColonyCommandCenterSection
                primaryApiary={primaryApiary}
                devices={devices}
                readings={readings}
                broodTempC={agronomicInputs.temperature_c}
                onTabChange={onTabChange}
            />

            {/* 3b. BIOLOGICAL INTELLIGENCE & SYSTEM DIAGNOSTICS STRIP */}
            <section
                aria-label={isFieldView ? 'BeeYield AI Tools Readiness' : 'Biological Intelligence & System Diagnostics'}
                className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
                <div className="flex items-center gap-2.5 shrink-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-[#1B9157]">
                        <Activity className="w-4 h-4" />
                    </div>
                    <div>
                        <p className="text-xs font-bold text-foreground">
                            {isFieldView
                                ? isSw
                                    ? 'Zana za Ukaguzi za BeeYield AI'
                                    : 'BeeYield AI Checks & Readiness'
                                : 'Biological Intelligence & System Diagnostics'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {isFieldView
                                ? systemStatus
                                    ? isSw
                                        ? `Ziko tayari · Zilikaguliwa saa ${new Date(systemStatus.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                        : `Ready for field use · Checked ${new Date(systemStatus.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                    : isSw
                                      ? 'Hali ya kusubiri — bado unaweza kurekodi ukaguzi wa mzinga'
                                      : 'Standby mode · Tap any tool to run a hive check'
                                : systemStatus
                                  ? `Live readiness · Checked ${new Date(systemStatus.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                  : 'Offline / Standby fallback · Zero fabricated telemetry'}
                        </p>
                    </div>
                </div>

                {isFieldView ? (
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Photo Checks */}
                        <button
                            type="button"
                            onClick={() => onTabChange('beevision-lab')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Camera className="w-3 h-3 text-[#1B9157]" />
                            <span className={systemStatus?.vision?.onnx_deployed ? 'text-[#1B9157] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
                                {systemStatus
                                    ? systemStatus.vision.onnx_deployed
                                        ? isSw
                                            ? 'Ukaguzi wa Picha Tayari'
                                            : 'Photo Checks Ready'
                                        : isSw
                                          ? 'Ukaguzi wa Picha Unasubiri'
                                          : 'Photo Checks Standby'
                                    : isSw
                                      ? 'Ukaguzi wa Picha Haujaunganishwa'
                                      : 'Photo Checks Standby'}
                            </span>
                        </button>

                        {/* Sound Checks */}
                        <button
                            type="button"
                            onClick={() => onTabChange('sound-analysis')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Volume2 className="w-3 h-3 text-amber-600" />
                            <span className={systemStatus ? 'text-[#1B9157] dark:text-emerald-400' : 'text-muted-foreground'}>
                                {systemStatus
                                    ? isSw
                                        ? 'Ukaguzi wa Sauti Tayari'
                                        : 'Sound Checks Ready'
                                    : isSw
                                      ? 'Ukaguzi wa Sauti Unasubiri'
                                      : 'Sound Checks Standby'}
                            </span>
                        </button>

                        {/* Weather & Satellite */}
                        <button
                            type="button"
                            onClick={() => onTabChange('forage-zones')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Satellite className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                            <span className={systemStatus?.satellite?.cdse_configured ? 'text-[#1B9157] dark:text-emerald-400' : 'text-muted-foreground'}>
                                {systemStatus
                                    ? systemStatus.satellite?.cdse_configured
                                        ? isSw
                                            ? 'Hali ya Hewa & Setilaiti Tayari'
                                            : 'Weather & Satellite Active'
                                        : isSw
                                          ? 'Hali ya Hewa Tayari · Setilaiti Inasubiri'
                                          : 'Weather Active · Satellite Standby'
                                    : isSw
                                      ? 'Hali ya Hewa & Setilaiti Zinasubiri'
                                      : 'Weather Active · Satellite Standby'}
                            </span>
                        </button>

                        {/* Daily AI Updates */}
                        <button
                            type="button"
                            onClick={() => onTabChange('reports-exports')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Brain className="w-3 h-3 text-[#1B9157]" />
                            <span className={systemStatus?.ceba_training?.available ? 'text-[#1B9157] dark:text-emerald-400' : 'text-muted-foreground'}>
                                {systemStatus?.ceba_training?.available
                                    ? isSw
                                        ? 'Taarifa za Kila Siku za AI Tayari'
                                        : 'Daily AI Updates Active'
                                    : isSw
                                      ? 'Taarifa za AI Zinasubiri'
                                      : 'Daily AI Updates Standby'}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => void loadSystemStatus(true)}
                            disabled={isSystemStatusLoading}
                            aria-label="Refresh readiness checks"
                            title="Refresh readiness checks"
                            className="h-7 px-2.5 rounded-full border border-border bg-white dark:bg-card hover:bg-neutral-50 dark:hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className={cn('w-3 h-3 text-[#1B9157]', isSystemStatusLoading && 'animate-spin')} />
                            <span>{isSw ? 'Sasisha' : 'Refresh'}</span>
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Vision */}
                        <button
                            type="button"
                            onClick={() => onTabChange('beevision-lab')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Camera className="w-3 h-3 text-[#1B9157]" />
                            <span>Vision:</span>
                            <span className={systemStatus?.vision?.onnx_deployed ? 'text-[#1B9157] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
                                {systemStatus
                                    ? systemStatus.vision.onnx_deployed
                                        ? `ONNX (${systemStatus.vision.class_count} cls)`
                                        : 'Standby'
                                    : 'Offline'}
                            </span>
                        </button>

                        {/* Acoustic */}
                        <button
                            type="button"
                            onClick={() => onTabChange('sound-analysis')}
                            title={systemStatus?.acoustic?.quarantine_reason || 'BeeSound Edge Acoustic DSP & Pollination PAM'}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Volume2 className="w-3 h-3 text-amber-600" />
                            <span>Acoustic:</span>
                            <span className={systemStatus?.acoustic?.checkpoint_quarantined ? 'text-amber-700 dark:text-amber-300' : 'text-[#1B9157] dark:text-emerald-400'}>
                                {systemStatus
                                    ? systemStatus.acoustic.checkpoint_quarantined
                                        ? 'Quarantined · DSP + PAM'
                                        : systemStatus.acoustic.checkpoint_loaded
                                          ? 'Model + PAM Active'
                                          : 'DSP + PAM Ready'
                                    : 'DSP Standby'}
                            </span>
                        </button>

                        {/* Satellite EO */}
                        <button
                            type="button"
                            onClick={() => onTabChange('forage-zones')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Satellite className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                            <span>Satellite EO:</span>
                            <span className={systemStatus?.satellite?.cdse_configured ? 'text-[#1B9157] dark:text-emerald-400' : 'text-muted-foreground'}>
                                {systemStatus
                                    ? systemStatus.satellite?.cdse_configured
                                        ? 'CDSE + STAC Live'
                                        : 'STAC Ready · Awaiting CDSE'
                                    : 'Standby'}
                            </span>
                        </button>

                        {/* Ceba Hourly Training */}
                        <button
                            type="button"
                            onClick={() => onTabChange('reports-exports')}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:border-[#1B9157]/40 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            <Brain className="w-3 h-3 text-[#1B9157]" />
                            <span>Ceba Training:</span>
                            <span className={systemStatus?.ceba_training?.available ? 'text-[#1B9157] dark:text-emerald-400' : 'text-muted-foreground'}>
                                {systemStatus?.ceba_training?.available
                                    ? `${systemStatus.ceba_training.hourly_runs_recorded ?? 0} runs (${systemStatus.ceba_training.status || 'active'})`
                                    : 'Standby (0 * * * *)'}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => void loadSystemStatus(true)}
                            disabled={isSystemStatusLoading}
                            aria-label="Refresh system diagnostics"
                            title="Refresh system diagnostics"
                            className="h-7 px-2.5 rounded-full border border-border bg-white dark:bg-card hover:bg-neutral-50 dark:hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className={cn('w-3 h-3 text-[#1B9157]', isSystemStatusLoading && 'animate-spin')} />
                            <span>Refresh</span>
                        </button>
                    </div>
                )}
            </section>

            {/* 4. REAL-TIME MICROCLIMATE WEATHER (8 COLS) + ACTIVE APIARY PROFILE (4 COLS) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
                {/* Redesigned Live WeatherAPI + Agriculture Microclimate App */}
                <div className="xl:col-span-8 space-y-4 sm:space-y-6">
                    <ApiaryWeatherApp
                        weather={weather}
                        locationTitle={primaryApiary?.name || weather?.locationName || (effectiveUser ? 'Local Apiary' : 'Apiary Station')}
                        locationSubtitle={
                            [
                                primaryApiary?.location_name || weather?.locationName,
                                hasLiveCoords ? `${Number(liveLat).toFixed(4)}°, ${Number(liveLon).toFixed(4)}°` : 'Add coordinates or click Sync GPS',
                            ]
                                .filter(Boolean)
                                .join(' · ')
                        }
                        isLoading={isWeatherLoading}
                        onRefresh={() => loadWeather(true)}
                        onSyncGps={handleSyncLiveGps}
                        isSyncingGps={isSyncingGps}
                        syncedGps={!!syncedGps}
                        selectedCrop={selectedCrop}
                        onCropChange={setSelectedCrop}
                        headerRightExtra={
                            loadedApiaries.length > 0 ? (
                                <div className="min-w-[130px]">
                                    <Select value={selectedApiaryId} onValueChange={handleSelectApiary}>
                                        <SelectTrigger className="h-9 rounded-xl border border-border bg-background text-xs font-semibold text-foreground px-3">
                                            <SelectValue placeholder="Select apiary" />
                                        </SelectTrigger>
                                        <SelectContent className={glass.selectContent}>
                                            {loadedApiaries.map((apiary) => (
                                                <SelectItem key={apiary.id} value={apiary.id} className="text-xs font-semibold">
                                                    {apiary.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            ) : null
                        }
                    />

                    {/* Every-Hour Per-Data-Point Hub right on BeeYield Dashboard Home */}
                    {hasLiveCoords && weather && (
                        <UserHourlyDataHub
                            apiaryId={primaryApiary?.id || 'default-apiary'}
                            apiaryName={primaryApiary?.name || weather?.locationName || 'Apiary'}
                            latitude={Number(liveLat)}
                            longitude={Number(liveLon)}
                            hives={primaryApiary ? getHivesForApiary(primaryApiary) : loadedHives}
                            weather={weather}
                        />
                    )}
                </div>

                {/* Active Apiary Profile Card */}
                <div className="xl:col-span-4 rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-600 shrink-0">
                                <Hexagon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-base font-bold text-foreground truncate">{fullName}</h3>
                                <p className="text-xs text-muted-foreground truncate">
                                    {primaryApiary?.notes || (primaryApiary ? `Station · ${primaryApiary.location_name || primaryApiary.name}` : 'Beekeeper Workspace')}
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#FAF8F3] dark:bg-muted/30 border border-border/70 rounded-xl px-4 py-1.5">
                            <ProfileRow
                                label="Apiary Location"
                                value={primaryApiary?.location_name || (primaryApiary ? primaryApiary.name : '—')}
                            />
                            <ProfileRow
                                label="Managed Colonies"
                                value={`${loadedHives.length} Hive${loadedHives.length === 1 ? '' : 's'}`}
                            />
                            <ProfileRow
                                label="Biosecurity"
                                value={
                                    <span className={cn('font-bold inline-flex items-center gap-1', biosecurityStatus.tone)}>
                                        <biosecurityStatus.Icon className="w-3.5 h-3.5" />
                                        {biosecurityStatus.label}
                                    </span>
                                }
                            />
                            <ProfileRow
                                label="Primary Flora"
                                value={primaryApiary?.forage_type || '—'}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <button
                            type="button"
                            onClick={() => onTabChange('inspections')}
                            className="h-9 px-3 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                        >
                            <ClipboardList className="w-3.5 h-3.5" />
                            Inspect Hives
                        </button>
                        <button
                            type="button"
                            onClick={() => onTabChange('places')}
                            className="h-9 px-3 rounded-xl border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:bg-neutral-100 dark:hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                            <MapPin className="w-3.5 h-3.5 text-amber-600" />
                            Stations
                        </button>
                    </div>
                </div>
            </div>

            {/* 5. OPERATIONAL WORKFLOWS (BALANCED 4x2 GRID — ZERO ORPHAN TILES) */}
            <section className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 className="text-sm sm:text-base font-bold text-foreground">Operational Workflows</h3>
                        <p className="text-xs text-muted-foreground">Jump directly into inspections, AI diagnostics, traceability, or field telemetry</p>
                    </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {quickWorkflows.map((v) => (
                        <button
                            key={v.id}
                            type="button"
                            onClick={() => onTabChange(v.id)}
                            className="text-left bg-[#FAF8F3]/70 dark:bg-muted/25 border border-border/70 rounded-2xl p-3.5 hover:bg-white dark:hover:bg-card hover:border-[#1B9157]/45 hover:shadow-xs transition-all group cursor-pointer"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-white dark:bg-card border border-border/80 flex items-center justify-center shrink-0 group-hover:border-[#1B9157]/40 transition-colors">
                                    <v.icon className="w-4 h-4 text-[#1B9157] dark:text-emerald-400" />
                                </div>
                                <div className="min-w-0">
                                    <div className="font-bold text-xs text-foreground truncate group-hover:text-[#1B9157] transition-colors">
                                        {v.label}
                                    </div>
                                    <div className="text-xs text-muted-foreground truncate mt-0.5">
                                        {v.sub}
                                    </div>
                                </div>
                            </div>
                        </button>
                    ))}
                </div>
            </section>

            {/* 6. HIVE INSPECTIONS & COLONY DIAGNOSTICS */}
            <section className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-border/80 bg-[#FAF8F3]/70 dark:bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-[#1B9157] shrink-0">
                            <ClipboardList className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-bold text-foreground flex flex-wrap items-center gap-2">
                                <span>Hive Inspections &amp; Colony Diagnostics</span>
                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300">
                                    {loadedHives.length} Verified Colonies
                                </span>
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">
                                Diagnostic inspection ledger for {fullName}
                                {primaryApiary ? ` · ${primaryApiary.name}` : ''}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                            type="button"
                            onClick={() => onTabChange('inspections')}
                            className="flex-1 sm:flex-initial h-9 px-3.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            Add Diagnostic
                        </button>
                        <button
                            type="button"
                            onClick={() => onTabChange('inspections')}
                            className="flex-1 sm:flex-initial h-9 px-3.5 rounded-xl border border-border bg-white dark:bg-card hover:bg-neutral-50 dark:hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                        >
                            Full Ledger
                            <ArrowRight className="w-3.5 h-3.5 text-[#1B9157]" />
                        </button>
                    </div>
                </div>

                <div className="p-4 sm:p-6 space-y-5">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {inspectionMetrics.map((s) => (
                            <button
                                key={s.label}
                                type="button"
                                onClick={() => onTabChange(s.targetTab || 'inspections')}
                                className="rounded-xl border border-border/70 bg-[#FAF8F3]/70 dark:bg-muted/25 hover:border-[#1B9157]/40 hover:bg-white dark:hover:bg-card transition-all p-3.5 sm:p-4 space-y-1 text-left cursor-pointer"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs uppercase tracking-wider font-bold text-muted-foreground">
                                        {s.label}
                                    </span>
                                    <s.icon className={cn('w-4 h-4 shrink-0', s.tone)} />
                                </div>
                                <p className={cn('text-lg sm:text-2xl font-bold tracking-tight tabular-nums', s.tone)}>
                                    {s.value}
                                </p>
                                <p className="text-xs text-muted-foreground font-medium truncate">{s.desc}</p>
                            </button>
                        ))}
                    </div>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-foreground">Recent Colony Health Diagnostics</span>
                            <span className="text-xs text-muted-foreground">Live inspection reports</span>
                        </div>
                        {recentInspections.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {recentInspections.slice(0, 6).map((r) => {
                                    const hiveCode =
                                        r.hive_label ||
                                        r.hive_code ||
                                        loadedHives.find((h) => h.id === r.hive_id)?.hive_code ||
                                        'Colony';
                                    const health = r.colony_health || r.health_status || 'Healthy';
                                    const isHealthy =
                                        health.toLowerCase().includes('good') ||
                                        health.toLowerCase().includes('healthy') ||
                                        health.toLowerCase().includes('optimal');
                                    const isCritical =
                                        health.toLowerCase().includes('critical') ||
                                        health.toLowerCase().includes('risk') ||
                                        health.toLowerCase().includes('fail');
                                    const badgeClass = isCritical
                                        ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                                        : isHealthy
                                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300';

                                    const dateStr =
                                        r.inspected_on ||
                                        r.inspection_date ||
                                        (r.created_at ? r.created_at.slice(0, 10) : 'Recent');
                                    const hasBrood = typeof r.brood_frames === 'number';
                                    const broodFrames = r.brood_frames;
                                    const honeyFrames = r.honey_frames;
                                    const totalFrames =
                                        r.total_frames ??
                                        (hasBrood ? Number(broodFrames) + Number(honeyFrames || 0) : null);
                                    const queenStatus =
                                        r.queen_status ||
                                        (r.queen_seen !== false ? 'Active Laying Queen' : 'Queen Not Sighted');
                                    const varroaText = r.varroa_sighting
                                        ? r.varroa_sighting
                                        : typeof r.varroa_count === 'number'
                                          ? `${r.varroa_count} Mites`
                                          : typeof r.varroa_mite_count === 'number'
                                            ? `${r.varroa_mite_count} Mites`
                                            : 'Not Tested';

                                    return (
                                        <div
                                            key={r.id}
                                            onClick={() => onTabChange(r.isFrameSense ? 'beeyield' : 'inspections')}
                                            className={cn(
                                                'p-4 rounded-xl border bg-white dark:bg-card hover:border-[#1B9157]/45 transition-all cursor-pointer shadow-xs group',
                                                r.flagged
                                                    ? isCritical
                                                        ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/30 dark:bg-rose-500/10'
                                                        : 'border-amber-300 dark:border-amber-500/40 bg-amber-50/30 dark:bg-amber-500/10'
                                                    : 'border-border/80',
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-2.5">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="font-mono font-bold text-xs text-foreground group-hover:text-[#1B9157] transition-colors truncate">
                                                        {hiveCode}
                                                    </span>
                                                    {r.isFrameSense && (
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold shrink-0">
                                                            FrameSense
                                                        </span>
                                                    )}
                                                </div>
                                                <span className={cn('px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0', badgeClass)}>
                                                    {health}
                                                </span>
                                            </div>
                                            <div className="space-y-1 text-xs text-muted-foreground">
                                                {hasBrood ? (
                                                    <div className="flex justify-between gap-2">
                                                        <span>Setup:</span>
                                                        <span className="font-semibold text-foreground text-right">
                                                            {totalFrames ? `${totalFrames} Frames (` : ''}
                                                            {broodFrames} Brood
                                                            {typeof honeyFrames === 'number' ? ` / ${honeyFrames} Honey` : ''}
                                                            {totalFrames ? ')' : ''}
                                                        </span>
                                                    </div>
                                                ) : totalFrames ? (
                                                    <div className="flex justify-between gap-2">
                                                        <span>Setup:</span>
                                                        <span className="font-semibold text-foreground">{totalFrames} Frames</span>
                                                    </div>
                                                ) : null}
                                                <div className="flex justify-between gap-2">
                                                    <span>Queen:</span>
                                                    <span className={cn('font-semibold text-right', r.queen_seen !== false ? 'text-[#1B9157] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>
                                                        {queenStatus}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between gap-2">
                                                    <span>Varroa / Pests:</span>
                                                    <span className={cn('font-semibold text-right', r.flagged ? 'text-rose-700 dark:text-rose-400' : 'text-foreground')}>
                                                        {varroaText}
                                                    </span>
                                                </div>
                                                {r.flagged && r.notes && (
                                                    <p className="pt-1 text-xs font-semibold text-rose-700 dark:text-rose-400 leading-snug">
                                                        Issue: {r.notes}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground font-mono">
                                                <span>{dateStr}</span>
                                                <span className="text-[#1B9157] dark:text-emerald-400 font-semibold group-hover:underline">
                                                    Inspect →
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="p-6 sm:p-8 text-center bg-[#FAF8F3]/70 dark:bg-muted/20 rounded-2xl border border-dashed border-border space-y-3">
                                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto text-[#1B9157]">
                                    <ClipboardList className="w-5 h-5" />
                                </div>
                                <div className="space-y-1 max-w-sm mx-auto">
                                    <h4 className="text-sm font-bold text-foreground">No Colony Health Diagnostics Logged Yet</h4>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        Physical hive inspections and FrameSense scans recorded for your colonies will appear here automatically.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('inspections')}
                                    className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    Log First Hive Inspection
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* 7. AGRONOMIC DIAGNOSTIC ENGINE */}
            <section className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4 sm:p-6">
                <ActionableInsightsPanel inputs={agronomicInputs} onActionClick={handleInsightAction} />
            </section>

            {/* 8. BOTTOM 3-COLUMN OPERATIONAL REGISTRY (APIARIES · HIVES · BATCHES) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                {/* Apiaries List */}
                <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 flex items-center justify-center border border-emerald-200 dark:border-emerald-500/30">
                                <MapPin className="w-4 h-4 text-[#1B9157]" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-foreground">Apiaries</h3>
                                <p className="text-xs text-muted-foreground">
                                    {loadedApiaries.length} {loadedApiaries.length === 1 ? 'active site' : 'active sites'}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('places')}
                            className="h-9 px-3.5 rounded-xl border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:bg-neutral-100 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            View
                        </button>
                    </div>
                    <div className="p-4 space-y-3 flex-1">
                        {loadedApiaries.length > 0 ? (
                            loadedApiaries.slice(0, 6).map((a: Apiary) => {
                                const apiaryHives = getHivesForApiary(a);
                                const count = apiaryHives.length > 0 ? apiaryHives.length : (a.hive_count ?? 0);
                                const gpsRec = isApiarySyncedToLiveGps(a.id, a.latitude, a.longitude);
                                const cLat = gpsRec?.latitude ?? a.latitude;
                                const cLon = gpsRec?.longitude ?? a.longitude;

                                return (
                                    <div
                                        key={a.id}
                                        className="bg-[#FAF8F3]/70 dark:bg-muted/25 border border-border/70 rounded-xl p-3.5 hover:border-[#1B9157]/40 transition-all group"
                                    >
                                        <div onClick={() => onTabChange('places')} className="cursor-pointer">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <div className="font-bold text-xs text-foreground group-hover:text-[#1B9157] transition-colors truncate">
                                                            {a.name}
                                                        </div>
                                                        {gpsRec && (
                                                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                Live GPS
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1 truncate">
                                                        <MapPin className="w-3 h-3 shrink-0" />
                                                        <span className="truncate">
                                                            {a.location_name || 'Location recorded'}
                                                            {cLat != null && cLon != null
                                                                ? ` · ${Number(cLat).toFixed(4)}°, ${Number(cLon).toFixed(4)}°`
                                                                : ''}
                                                        </span>
                                                    </div>
                                                </div>
                                                <span className="text-amber-800 dark:text-amber-300 font-bold text-xs px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 shrink-0 tabular-nums">
                                                    {count} {count === 1 ? 'Hive' : 'Hives'}
                                                </span>
                                            </div>
                                        </div>

                                        {apiaryHives.length > 0 ? (
                                            <div className="mt-2.5 pt-2.5 border-t border-border/60">
                                                <div className="flex items-center justify-between mb-1.5">
                                                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                                        <Hexagon className="w-2.5 h-2.5 text-amber-600" /> Colonies
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onTabChange('inspections');
                                                        }}
                                                        className="text-xs font-semibold text-[#1B9157] dark:text-emerald-400 hover:underline cursor-pointer"
                                                    >
                                                        Inspect all →
                                                    </button>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                                                    {apiaryHives.slice(0, 6).map((h) => {
                                                        const code = h.hive_code || h.name || 'Colony';
                                                        return (
                                                            <button
                                                                key={h.id}
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onTabChange('inspections', code);
                                                                }}
                                                                className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-card hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-foreground border border-border hover:border-[#1B9157]/40 transition-colors cursor-pointer"
                                                                title={`${code} · Click to inspect colony`}
                                                            >
                                                                <Hexagon className="w-2.5 h-2.5 text-amber-600" />
                                                                <span>{code}</span>
                                                            </button>
                                                        );
                                                    })}
                                                    {apiaryHives.length > 6 && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                onTabChange('beeyield');
                                                            }}
                                                            className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 cursor-pointer"
                                                        >
                                                            +{apiaryHives.length - 6} more
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="mt-2 pt-2 border-t border-border/60 flex items-center justify-between text-xs">
                                                <span className="text-muted-foreground">0 hives mapped</span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onTabChange('places');
                                                    }}
                                                    className="text-[#1B9157] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                                >
                                                    + Deploy Colony
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        ) : (
                            <div className="py-8 text-center text-muted-foreground space-y-2">
                                <p className="text-xs font-medium">No apiaries registered yet</p>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('places')}
                                    className="text-xs text-[#1B9157] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                >
                                    + Create First Apiary
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Managed Hives List */}
                <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
                        <div
                            className="flex items-center gap-3 cursor-pointer group"
                            onClick={() => onTabChange('beeyield')}
                        >
                            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 flex items-center justify-center border border-amber-200 dark:border-amber-500/30">
                                <Hexagon className="w-4 h-4 text-amber-600" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-foreground group-hover:text-[#1B9157] transition-colors">
                                    Hives
                                </h3>
                                <p className="text-xs text-muted-foreground">
                                    {loadedHives.length} managed {loadedHives.length === 1 ? 'colony' : 'colonies'}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('beeyield')}
                            className="h-9 px-3.5 rounded-xl border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:bg-neutral-100 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            Open
                        </button>
                    </div>
                    <div className="p-4 space-y-2 flex-1">
                        {loadedHives.length > 0 ? (
                            loadedHives.slice(0, 7).map((h: Hive) => (
                                <button
                                    key={h.id}
                                    type="button"
                                    onClick={() => onTabChange('inspections', h.hive_code || (h as any).name)}
                                    className="w-full text-left bg-[#FAF8F3]/70 dark:bg-muted/25 border border-border/70 rounded-xl p-3 cursor-pointer hover:border-[#1B9157]/40 hover:bg-white dark:hover:bg-card transition-all group flex items-center justify-between gap-2"
                                >
                                    <div className="min-w-0">
                                        <div className="font-bold text-xs text-foreground truncate group-hover:text-[#1B9157] transition-colors">
                                            {h.hive_code || (h as any).name || 'Colony'} {h.hive_type ? `(${h.hive_type})` : ''}
                                        </div>
                                        <div className="text-xs text-muted-foreground truncate">
                                            {h.apiary_name || h.apiary?.name || primaryApiary?.name || 'Managed Apiary'}
                                        </div>
                                    </div>
                                    <span className="text-xs text-[#1B9157] dark:text-emerald-400 font-semibold inline-flex items-center gap-1 shrink-0">
                                        <ShieldCheck className="w-3 h-3" />
                                        {(h as any).health_status || 'Active'}
                                    </span>
                                </button>
                            ))
                        ) : (
                            <div className="py-8 text-center text-muted-foreground space-y-2">
                                <p className="text-xs font-medium">No colonies added yet</p>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('beeyield')}
                                    className="text-xs text-[#1B9157] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                >
                                    + Register First Hive
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Traceability Batches List (Strictly Customer-Scoped) */}
                <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
                        <div
                            className="flex items-center gap-3 cursor-pointer group"
                            onClick={() => onTabChange('harvests')}
                        >
                            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-500/15 flex items-center justify-center border border-sky-200 dark:border-sky-500/30">
                                <Binary className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-foreground group-hover:text-[#1B9157] transition-colors">
                                    Traceability Batches
                                </h3>
                                <p className="text-xs text-muted-foreground">
                                    {batches.length} personal {batches.length === 1 ? 'batch' : 'batches'}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => onTabChange('harvests')}
                            className="h-9 px-3.5 rounded-xl border border-border bg-[#FAF8F3] dark:bg-muted/30 hover:bg-neutral-100 dark:hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                        >
                            Open
                        </button>
                    </div>
                    <div className="p-4 space-y-2 flex-1">
                        {batches.length > 0 ? (
                            batches.slice(0, 6).map((b) => (
                                <button
                                    key={b.id}
                                    type="button"
                                    onClick={() => onTabChange('harvests')}
                                    className="w-full text-left bg-[#FAF8F3]/70 dark:bg-muted/25 border border-border/70 rounded-xl p-3 flex items-center justify-between gap-2 cursor-pointer hover:border-[#1B9157]/40 hover:bg-white dark:hover:bg-card transition-all group"
                                >
                                    <div className="min-w-0">
                                        <div className="font-mono font-bold text-xs text-foreground truncate group-hover:text-[#1B9157] transition-colors">
                                            {b.batch_code || b.id}
                                        </div>
                                        <div className="text-xs text-muted-foreground truncate">
                                            {b.honey_type || (b as any).floral_source || 'Raw Honey'}
                                        </div>
                                    </div>
                                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                                        {Number((b as any).total_weight_kg ?? b.quantity_kg ?? 0).toFixed(1)} kg
                                    </span>
                                </button>
                            ))
                        ) : (
                            <div className="py-8 text-center text-muted-foreground space-y-2">
                                <p className="text-xs font-medium">No traceability batches logged yet</p>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('harvests')}
                                    className="text-xs text-[#1B9157] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                >
                                    + Create Batch from Harvest
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

export default DashboardHomeView;
