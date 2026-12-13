import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    CloudSun,
    Compass,
    Droplets,
    ExternalLink,
    Flower2,
    Gauge,
    Layers,
    Loader2,
    MapPin,
    Maximize2,
    Navigation,
    PieChart,
    RefreshCw,
    Route,
    ShieldAlert,
    Sparkles,
    Sun,
    Thermometer,
    Wind,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useApiaries } from '@/hooks/useApiaries';
import { useAuth } from '@/hooks/use-auth';
import { useDeviceId } from '@/hooks/use-device-id';
import { supabase } from '@/integrations/supabase/client';
import { subscribeToBeeYieldDataUpdates } from '@/lib/beeyield-data-sync';
import {
    ensureApiaryForageZones,
    getCustomerForageZonesStorageKey,
    type SyncedForageZoneRecord,
} from '@/lib/forage-zones-sync';
import { cn } from '@/lib/utils';
import { beeyieldService, PublicFlightMapPayload } from '@/services/beeyieldService';
import {
    computeThermalFlightFactor,
    computeWindFlightFactor,
    getScientificCrop,
} from '@/lib/pollinationScience';
import {
    evaluateBloomPhenologySync,
    loadSharedPollinationContext,
    saveSharedPollinationContext,
    subscribePollinationContext,
    type SharedPollinationContext,
} from '@/lib/pollinationPhenologyAndReports';
import {
    fetchSiteMicroclimateAndTopography,
    type SiteMicroclimateSnapshot,
} from '@/lib/site-microclimate-topography';
import {
    buildClientFlightBrief,
    computeRealisticFlightEnvelope,
    fetchLiveFlightWeather,
    FLIGHT_OBS_UPDATED_EVENT,
    loadFlightObservations,
    type LiveFlightWeatherContext,
    type SavedFlightObservation,
} from '@/lib/flightAnomalyEngine';
import { projectPoint } from '@/lib/pollination';
import { ColonyHealthPollinationGateCard } from './ColonyHealthPollinationGateCard';
import { FlightActivityToolsPanel } from './FlightActivityToolsPanel';
import { buildCebaPollinationPrompt } from '@/lib/bloom-pollination-bridge';

type HeatPoint = { id: string; name: string; lat: number; lng: number; intensity: number; status: string };
type RoutePoint = { id: string; name: string; latitude: number; longitude: number; type: string; status?: string };

const HeatLayer = ({ points, visible }: { points: HeatPoint[]; visible: boolean }) => {
    const map = useMap();
    const heatRef = useRef<L.Layer | null>(null);

    useEffect(() => {
        if (heatRef.current) {
            map.removeLayer(heatRef.current);
            heatRef.current = null;
        }
        if (!visible || !points || points.length === 0) return;
        const validPoints = points.filter(p => p && typeof p.lat === 'number' && !isNaN(p.lat) && typeof p.lng === 'number' && !isNaN(p.lng));
        if (validPoints.length === 0) return;

        const heatPoints = validPoints.map((point) => [point.lat, point.lng, point.intensity || 0.7] as [number, number, number]);
        try {
            // @ts-expect-error leaflet.heat augments L at runtime.
            heatRef.current = L.heatLayer(heatPoints, {
                radius: 28,
                blur: 22,
                maxZoom: 16,
                gradient: { 0.2: '#10b981', 0.45: '#f59e0b', 0.7: '#f97316', 1: '#ef4444' },
            }).addTo(map);
        } catch (e) {
            console.warn('Leaflet heat layer initialization skipped:', e);
        }
        return () => {
            if (heatRef.current) {
                map.removeLayer(heatRef.current);
                heatRef.current = null;
            }
        };
    }, [map, points, visible]);

    return null;
};

const SetView = ({ center }: { center: [number, number] }) => {
    const map = useMap();
    useEffect(() => {
        if (center && typeof center[0] === 'number' && isFinite(center[0]) && typeof center[1] === 'number' && isFinite(center[1]) && center[0] !== 0 && center[1] !== 0) {
            map.setView(center, map.getZoom(), { animate: true });
        }
    }, [center, map]);
    return null;
};

const FitApiaries = ({ points }: { points: Array<{ latitude: number; longitude: number }> }) => {
    const map = useMap();
    useEffect(() => {
        const valid = (points || []).filter(p => p && typeof p.latitude === 'number' && isFinite(p.latitude) && typeof p.longitude === 'number' && isFinite(p.longitude) && p.latitude !== 0);
        if (valid.length === 0) return;
        const bounds = L.latLngBounds(valid.map((point) => [point.latitude, point.longitude] as [number, number]));
        map.fitBounds(bounds.pad(0.2), { animate: false });
    }, [map, points]);
    return null;
};


const statusTone = (status: string) => {
    const lowered = status.toLowerCase();
    if (lowered.includes('critical') || lowered.includes('alert')) {
        return 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25';
    }
    if (lowered.includes('weak') || lowered.includes('warning')) {
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25';
    }
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
};

const formatMeters = (km: number) => `${Math.round(km * 1000)} m`;

const PUBLIC_ZONE_OFFSETS = [
    { lat: 0.0105, lng: 0.005 },
    { lat: -0.008, lng: -0.0065 },
    { lat: 0.0045, lng: 0.0135 },
    { lat: -0.011, lng: 0.004 },
];

function buildPublicFlightArea(publicFlightMap: PublicFlightMapPayload | null, selectedLandTypeId: string) {
    if (!publicFlightMap) return null;

    const apiary = publicFlightMap.apiary;
    const apiaryLat = Number(apiary.latitude || -2.4187);
    const apiaryLng = Number(apiary.longitude || 37.9686);
    const effectiveRadiusKm = Number((apiary as any).effective_radius_km || 2.4);
    const maxRadiusKm = Number((apiary as any).max_radius_km || 4.8);
    const landTypes = (publicFlightMap.land_types || []).map((item) => ({
        ...item,
        share_pct: Number(item.share_pct || 0),
        nectar_score: Number(item.nectar_score || 0),
    }));
    const selectedLandType = landTypes.find((item) => item.id === selectedLandTypeId) || landTypes[0] || null;
    const statusSummary = publicFlightMap.hives.reduce((acc: Record<string, number>, hive) => {
        const status = String(hive.status || 'Active');
        acc[status] = (acc[status] || 0) + 1;
        return acc;
    }, {});

    return {
        apiary: {
            ...apiary,
            effective_radius_km: effectiveRadiusKm,
            max_radius_km: maxRadiusKm,
        },
        controls: {
            locations: [
                {
                    id: String(apiary.id),
                    name: apiary.name,
                    label: `${apiary.name}${apiary.location_name ? ` - ${apiary.location_name}` : ''}`,
                    latitude: apiaryLat,
                    longitude: apiaryLng,
                    hive_count: publicFlightMap.hives.length,
                    effective_radius_km: effectiveRadiusKm,
                    max_radius_km: maxRadiusKm,
                },
            ],
            land_types: landTypes,
            selected_land_type: selectedLandType?.name || '',
            selected_land_type_id: selectedLandType?.id || '',
        },
        forage: {
            potential_pct: Number(publicFlightMap.flight_potential.score || 0),
            estimated_share_pct: Number(selectedLandType?.share_pct || 0),
            recommendation: publicFlightMap.flight_potential.recommendation,
        },
        weather: {
            available: true,
            message: 'Live local weather feed is active.',
            current: publicFlightMap.weather_summary.current,
        },
        education_panel: [
            'Live view is anchored to your active apiary coordinates.',
            'Use the land type dropdown to compare nearby forage zones.',
            `Core flight window is strongest inside ${Math.round(effectiveRadiusKm)} km.`,
        ],
        route_planner: {
            start_options: [
                {
                    id: String(apiary.id),
                    name: apiary.name,
                    label: `${apiary.name}${apiary.location_name ? ` - ${apiary.location_name}` : ''}`,
                    latitude: apiaryLat,
                    longitude: apiaryLng,
                },
            ],
            suggested_hives: publicFlightMap.hives.map((hive) => ({
                id: String(hive.id),
                name: hive.hive_code || 'Apiary anchor',
                status: hive.status || 'Active',
                latitude: Number(hive.latitude || apiaryLat),
                longitude: Number(hive.longitude || apiaryLng),
            })),
            status_summary: statusSummary,
            helper_text: 'Foraging flight routing preview for your selected apiary.',
        },
        map: {
            center: { lat: apiaryLat, lng: apiaryLng },
            heatmap_points: publicFlightMap.hives.map((hive) => ({
                id: String(hive.id),
                name: hive.hive_code || 'Apiary anchor',
                lat: Number(hive.latitude || apiaryLat),
                lng: Number(hive.longitude || apiaryLng),
                intensity: String(hive.status || '').toLowerCase().includes('limited') ? 0.55 : 0.82,
                status: hive.status || 'Active',
            })),
            forage_zone_points: landTypes.map((type, index) => ({
                id: type.id,
                name: type.name,
                flora_type: type.name,
                lat: apiaryLat + (PUBLIC_ZONE_OFFSETS[index]?.lat || 0),
                lng: apiaryLng + (PUBLIC_ZONE_OFFSETS[index]?.lng || 0),
                radius_m: Math.round((1.2 + index * 0.35) * 1000),
                density_score: Math.min(1, Number(type.nectar_score || 0) / 100),
            })),
            all_apiaries: [
                {
                    id: String(apiary.id),
                    name: apiary.name,
                    location_name: apiary.location_name || '',
                    latitude: apiaryLat,
                    longitude: apiaryLng,
                    hive_count: publicFlightMap.hives.length,
                    effective_radius_km: effectiveRadiusKm,
                },
            ],
        },
    };
}

interface FlightMapViewProps {
    onTabChange?: (tab: string, message?: string) => void;
    initialSection?: 'map' | 'counter' | 'forecast';
}

const FlightMapView: React.FC<FlightMapViewProps> = ({ onTabChange, initialSection = 'map' }) => {
    const { user, beeyieldUser } = useAuth();
    const effectiveUserId = (beeyieldUser || user)?.id || null;
    const deviceId = useDeviceId();
    const { data: apiaries = [], isLoading: apiariesLoading } = useApiaries();
    const [forageZones, setForageZones] = useState<SyncedForageZoneRecord[]>([]);
    const [selectedApiaryId, setSelectedApiaryId] = useState('');
    const [activeSection, setActiveSection] = useState<'map' | 'counter' | 'forecast'>(initialSection);
    const [showIotCrossings, setShowIotCrossings] = useState(true);
    const [showFieldObservations, setShowFieldObservations] = useState(true);
    const [sprayLockoutActive, setSprayLockoutActive] = useState(false);
    const [showPlainGuide, setShowPlainGuide] = useState(false);
    const [weatherRefreshTick, setWeatherRefreshTick] = useState(0);
    const [liveWeather, setLiveWeather] = useState<(LiveFlightWeatherContext & { summaryText?: string }) | null>(null);
    const [siteMicroclimate, setSiteMicroclimate] = useState<SiteMicroclimateSnapshot | null>(null);
    const [fieldObservations, setFieldObservations] = useState<SavedFlightObservation[]>([]);

    useEffect(() => {
        setActiveSection(initialSection);
    }, [initialSection]);

    useEffect(() => {
        let active = true;
        const refreshObs = () => {
            loadFlightObservations(deviceId, 25).then((list) => {
                if (active) setFieldObservations(list);
            });
        };
        refreshObs();
        window.addEventListener(FLIGHT_OBS_UPDATED_EVENT, refreshObs);
        return () => {
            active = false;
            window.removeEventListener(FLIGHT_OBS_UPDATED_EVENT, refreshObs);
        };
    }, [deviceId]);

    // Sync live Forage Zones (Supabase + customer-scoped localStorage + auto-linked apiary flora)
    useEffect(() => {
        let alive = true;
        const loadForageZones = async () => {
            const storageKey = getCustomerForageZonesStorageKey(effectiveUserId, deviceId);
            let localZones: SyncedForageZoneRecord[] = [];
            try {
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) localZones = parsed;
                }
            } catch {
                // non-blocking
            }

            let dbZones: SyncedForageZoneRecord[] = [];
            if (supabase && effectiveUserId) {
                try {
                    const { data } = await (supabase as any)
                        .from('forage_zones')
                        .select('*')
                        .eq('user_id', effectiveUserId)
                        .order('created_at', { ascending: false });
                    if (Array.isArray(data)) {
                        dbZones = data;
                    }
                } catch {
                    // fallback to local zones
                }
            }

            const mergedById = new Map<string, SyncedForageZoneRecord>();
            for (const z of [...dbZones, ...localZones]) {
                if (z?.id && !mergedById.has(z.id)) {
                    mergedById.set(z.id, z);
                }
            }

            const ensured = ensureApiaryForageZones(
                apiaries.map((ap) => ({
                    id: String(ap.id),
                    name: ap.name,
                    location_name: ap.location_name,
                    forage_type: (ap as any).forage_type || null,
                    latitude: typeof ap.latitude === 'number' ? ap.latitude : null,
                    longitude: typeof ap.longitude === 'number' ? ap.longitude : null,
                })),
                Array.from(mergedById.values()),
                effectiveUserId,
                deviceId,
            );

            if (alive) setForageZones(ensured);
        };

        void loadForageZones();
        const unsubscribe = subscribeToBeeYieldDataUpdates(() => void loadForageZones());
        const onUpdate = () => void loadForageZones();
        window.addEventListener('beeyield_apiary_updated', onUpdate);
        window.addEventListener('beeyield_data_updated', onUpdate);
        return () => {
            alive = false;
            unsubscribe();
            window.removeEventListener('beeyield_apiary_updated', onUpdate);
            window.removeEventListener('beeyield_data_updated', onUpdate);
        };
    }, [apiaries, effectiveUserId, deviceId]);

    const { data: iotDevices = [] } = useQuery({
        queryKey: ['flight-map-iot-devices'],
        queryFn: () => beeyieldService.getIoTDevices(),
        staleTime: 60000,
    });

    const { data: iotReadings = [] } = useQuery({
        queryKey: ['flight-map-iot-readings'],
        queryFn: () => beeyieldService.getSensorReadings(undefined, 24),
        staleTime: 60000,
    });
    const [selectedLandTypeId, setSelectedLandTypeId] = useState('');
    const [startPointId, setStartPointId] = useState('');
    const [effectiveRadiusKm, setEffectiveRadiusKm] = useState(2);
    const [maxRadiusKm, setMaxRadiusKm] = useState(5);
    const [showEffectiveArea, setShowEffectiveArea] = useState(true);
    const [showMaximumRange, setShowMaximumRange] = useState(true);
    const [showHeatmap, setShowHeatmap] = useState(true);
    const [showForagePotential, setShowForagePotential] = useState(true);
    const [showAllApiaryRadius, setShowAllApiaryRadius] = useState(false);
    const [statusFilter, setStatusFilter] = useState('all');
    const [selectedHiveIds, setSelectedHiveIds] = useState<string[]>([]);
    const [routePath, setRoutePath] = useState<RoutePoint[]>([]);
    const [planningRoute, setPlanningRoute] = useState(false);
    const hasPrivateApiaries = apiaries.length > 0;

    useEffect(() => {
        if (!selectedApiaryId && apiaries.length > 0) setSelectedApiaryId(String(apiaries[0].id));
    }, [apiaries, selectedApiaryId]);

    const { data: publicFlightMap, isLoading: publicMapLoading, refetch: refetchPublic } = useQuery({
        queryKey: ['public-flight-map', 'kibwezi-kenya'],
        queryFn: () => beeyieldService.getPublicLiveFlightMap('kibwezi-kenya'),
        enabled: !apiariesLoading && !hasPrivateApiaries,
        staleTime: 60000,
    });

    useEffect(() => {
        if (!selectedApiaryId && publicFlightMap?.apiary?.id) {
            setSelectedApiaryId(String(publicFlightMap.apiary.id));
        }
    }, [publicFlightMap?.apiary?.id, selectedApiaryId]);

    const backendLandTypeParam =
        selectedLandTypeId && !selectedLandTypeId.startsWith('fz:') ? selectedLandTypeId : undefined;

    const { data: privateFlightArea, isLoading: pageLoading, isFetching, refetch: refetchPrivate } = useQuery({
        queryKey: ['flight-area', selectedApiaryId, backendLandTypeParam || 'default'],
        queryFn: () => beeyieldService.getFlightAreaDashboard(selectedApiaryId, backendLandTypeParam),
        enabled: hasPrivateApiaries && !!selectedApiaryId,
        staleTime: 60000,
    });

    const flightArea = React.useMemo(
        () => privateFlightArea || buildPublicFlightArea(publicFlightMap || null, selectedLandTypeId),
        [privateFlightArea, publicFlightMap, selectedLandTypeId],
    );

    const flightApiary = flightArea?.apiary;

    useEffect(() => {
        if (!flightApiary) return;
        setEffectiveRadiusKm(Number(flightApiary.effective_radius_km || 2));
        setMaxRadiusKm(Number(flightApiary.max_radius_km || 5));
        setStartPointId((value) => value || String(flightApiary.id));
        setRoutePath([]);
    }, [flightApiary]);

    useEffect(() => {
        const suggestions = flightArea?.route_planner?.suggested_hives || [];
        if (suggestions.length === 0) {
            setSelectedHiveIds([]);
            return;
        }
        setSelectedHiveIds((current) => {
            if (current.length > 0) return current.filter((id) => suggestions.some((hive: any) => hive.id === id));
            return suggestions.slice(0, 4).map((hive: any) => hive.id);
        });
    }, [flightArea?.route_planner?.suggested_hives]);

    const loading = apiariesLoading || publicMapLoading || (hasPrivateApiaries && !!selectedApiaryId && pageLoading && !flightArea);
    const locationOptions = flightArea?.controls?.locations || apiaries.map((apiary) => ({
        id: String(apiary.id),
        name: apiary.name,
        label: `${apiary.name}${apiary.location_name ? ` - ${apiary.location_name}` : ''}`,
        latitude: Number(apiary.latitude || 0),
        longitude: Number(apiary.longitude || 0),
        hive_count: Number(apiary.hive_count || 0),
    }));
    const activeApiaryRecord = React.useMemo(
        () => apiaries.find((a) => String(a.id) === String(selectedApiaryId)) || apiaries[0] || null,
        [apiaries, selectedApiaryId],
    );

    const apiaryScopedForageZones = React.useMemo(() => {
        if (forageZones.length === 0) return [];
        const matched = forageZones.filter(
            (z) => !z.apiary_id || String(z.apiary_id) === String(selectedApiaryId),
        );
        return matched.length > 0 ? matched : forageZones;
    }, [forageZones, selectedApiaryId]);

    const landTypes = React.useMemo(() => {
        const zoneOptions = apiaryScopedForageZones.map((zone) => {
            const rawDensity = Number(zone.density_score ?? 0.75);
            const sharePct = rawDensity <= 1 ? Math.round(rawDensity * 100) : Math.round(Math.min(100, rawDensity));
            return {
                id: `fz:${zone.id}`,
                zoneId: zone.id,
                name: zone.flora_type
                    ? `${zone.zone_name} (${zone.flora_type})`
                    : zone.zone_name,
                floraType: zone.flora_type,
                zoneName: zone.zone_name,
                season: zone.season || null,
                radiusKm: typeof zone.radius_km === 'number' && zone.radius_km > 0 ? zone.radius_km : null,
                estimatedSharePct: sharePct,
                latitude: zone.latitude ?? null,
                longitude: zone.longitude ?? null,
                fromForageZone: true,
            };
        });
        const backendTypes = (flightArea?.controls?.land_types || []).map((lt: any) => ({
            ...lt,
            fromForageZone: false,
        }));
        const seen = new Set(zoneOptions.map((z) => z.name.toLowerCase()));
        return [
            ...zoneOptions,
            ...backendTypes.filter((b: any) => !seen.has(String(b.name || '').toLowerCase())),
        ];
    }, [apiaryScopedForageZones, flightArea?.controls?.land_types]);

    const activeLandTypeId = selectedLandTypeId || flightArea?.controls?.selected_land_type_id || landTypes[0]?.id || '';
    const activeLandType = React.useMemo(
        () => landTypes.find((lt: any) => lt.id === activeLandTypeId) || null,
        [landTypes, activeLandTypeId],
    );
    const estimatedForageSharePct = React.useMemo(() => {
        if (activeLandType && typeof activeLandType.estimatedSharePct === 'number') {
            return activeLandType.estimatedSharePct;
        }
        return Math.round(Number(flightArea?.forage?.estimated_share_pct || 0));
    }, [activeLandType, flightArea?.forage?.estimated_share_pct]);

    const handleLandTypeSelect = (value: string) => {
        setSelectedLandTypeId(value);
        const picked = landTypes.find((lt: any) => lt.id === value);
        if (picked?.radiusKm && Number.isFinite(picked.radiusKm)) {
            const clamped = Math.max(0.5, Math.min(5, Number(picked.radiusKm)));
            setEffectiveRadiusKm(clamped);
            setMaxRadiusKm((prev) => Math.max(prev, clamped));
        }
    };
    const mapCenter: [number, number] = [Number(flightArea?.map?.center?.lat || -2.4187), Number(flightArea?.map?.center?.lng || 37.9686)];
    const mapLat = mapCenter[0];
    const mapLng = mapCenter[1];

    useEffect(() => {
        if (!Number.isFinite(mapLat) || !Number.isFinite(mapLng) || (mapLat === 0 && mapLng === 0)) return;
        let cancelled = false;
        fetchLiveFlightWeather(mapLat, mapLng)
            .then((wx) => {
                if (cancelled) return;
                setLiveWeather(wx);
                saveSharedPollinationContext({
                    ...(wx.temperatureC != null ? { ambientTempC: Number(wx.temperatureC.toFixed(1)) } : {}),
                    ...(wx.windKmh != null ? { windKmh: Math.round(wx.windKmh) } : {}),
                    ...(wx.precipMm != null ? { precipMm: Number(wx.precipMm.toFixed(1)) } : {}),
                });
            })
            .catch(() => {
                // Keep backend fallback weather if Open-Meteo is unreachable
            });
        fetchSiteMicroclimateAndTopography(mapLat, mapLng)
            .then((snap) => {
                if (!cancelled) setSiteMicroclimate(snap);
            })
            .catch(() => {
                // Keep without DEM if unavailable
            });
        return () => {
            cancelled = true;
        };
    }, [mapLat, mapLng, weatherRefreshTick]);

    const heatmapPoints: HeatPoint[] = flightArea?.map?.heatmap_points || [];
    const forageZonePoints = React.useMemo(() => {
        const fromUserZones = apiaryScopedForageZones
            .filter((z) => typeof z.latitude === 'number' && typeof z.longitude === 'number')
            .map((z) => ({
                id: `fz:${z.id}`,
                name: z.zone_name,
                flora_type: z.flora_type,
                lat: Number(z.latitude),
                lng: Number(z.longitude),
                radius_m: Math.round(Number(z.radius_km || 2) * 1000),
                density_score: Number(z.density_score ?? 0.75) <= 1 ? Number(z.density_score ?? 0.75) : Number(z.density_score) / 100,
            }));
        if (fromUserZones.length > 0) return fromUserZones;
        return flightArea?.map?.forage_zone_points || [];
    }, [apiaryScopedForageZones, flightArea?.map?.forage_zone_points]);
    const allApiaries = React.useMemo(
        () =>
            (flightArea?.map?.all_apiaries || []).filter((a: any) => {
                const lat = Number(a?.latitude);
                const lng = Number(a?.longitude);
                return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
            }),
        [flightArea?.map?.all_apiaries]
    );
    const weatherCurrent = React.useMemo(
        () => flightArea?.weather?.current || {},
        [flightArea?.weather]
    );
    const suggestedHives = flightArea?.route_planner?.suggested_hives || [];
    const statusOptions = ['all', ...Object.keys(flightArea?.route_planner?.status_summary || {})];
    const filteredHives = statusFilter === 'all' ? suggestedHives : suggestedHives.filter((hive: any) => hive.status === statusFilter);
    const startPoint =
        flightArea?.route_planner?.start_options?.find((option: any) => option.id === startPointId) ||
        locationOptions.find((option: any) => option.id === startPointId) ||
        flightArea?.apiary;

    const latestBroodReading = iotReadings.find((r: any) =>
        Number.isFinite(Number(r.brood_temp ?? r.temperature))
    );
    const iotBroodTempC = latestBroodReading
        ? Number(latestBroodReading.brood_temp ?? latestBroodReading.temperature)
        : null;

    const mergedWeather: LiveFlightWeatherContext = React.useMemo(
        () => ({
            temperatureC:
                liveWeather?.temperatureC ??
                siteMicroclimate?.temperatureC ??
                (weatherCurrent.temperature_c != null ? Number(weatherCurrent.temperature_c) : null),
            relativeHumidityPct:
                liveWeather?.relativeHumidityPct ??
                siteMicroclimate?.relativeHumidityPct ??
                (weatherCurrent.humidity_pct != null ? Number(weatherCurrent.humidity_pct) : null),
            vpdKpa: liveWeather?.vpdKpa ?? siteMicroclimate?.vpdKpa ?? null,
            windKmh:
                liveWeather?.windKmh ??
                siteMicroclimate?.windKmh ??
                (weatherCurrent.wind_speed_kmh != null ? Number(weatherCurrent.wind_speed_kmh) : null),
            windGustsKmh: liveWeather?.windGustsKmh ?? siteMicroclimate?.windGustsKmh ?? null,
            precipMm: liveWeather?.precipMm ?? siteMicroclimate?.precipMmToday ?? null,
            cloudPct: liveWeather?.cloudPct ?? siteMicroclimate?.cloudPct ?? null,
            pressureHpa: liveWeather?.pressureHpa ?? null,
            pressureDelta3hHpa: liveWeather?.pressureDelta3hHpa ?? null,
            uvIndex:
                liveWeather?.uvIndex ??
                (weatherCurrent.uv_index != null ? Number(weatherCurrent.uv_index) : null),
            condition: liveWeather?.condition || weatherCurrent.condition || null,
            siteMicroclimate,
            broodTempC: iotBroodTempC,
            sprayLockoutActive,
        }),
        [liveWeather, siteMicroclimate, weatherCurrent, iotBroodTempC, sprayLockoutActive]
    );

    const flightEnvelope = React.useMemo(
        () =>
            computeRealisticFlightEnvelope({
                nominalRadiusM: Math.round(effectiveRadiusKm * 1000),
                maxNominalRadiusM: Math.round(maxRadiusKm * 1000),
                weather: mergedWeather,
            }),
        [effectiveRadiusKm, maxRadiusKm, mergedWeather]
    );

    // Recent (<24h) behavioral/biosecurity anomalies from field entrance observations
    const recentObsAnomalies = React.useMemo(() => {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        return fieldObservations
            .filter((obs) => new Date(obs.observed_at).getTime() >= cutoff && Array.isArray(obs.anomalies) && obs.anomalies.length > 0)
            .flatMap((obs) =>
                (obs.anomalies || []).map((a) => ({
                    ...a,
                    title: `${obs.hive_label}: ${a.title}`,
                }))
            )
            .slice(0, 4);
    }, [fieldObservations]);

    const allActiveAnomalies = React.useMemo(
        () => [...flightEnvelope.anomalies, ...recentObsAnomalies],
        [flightEnvelope.anomalies, recentObsAnomalies]
    );

    const clientBrief = React.useMemo(
        () => buildClientFlightBrief(flightEnvelope, fieldObservations),
        [flightEnvelope, fieldObservations]
    );

    const toggleHive = (hiveId: string, checked: boolean) => {
        setSelectedHiveIds((current) => {
            if (checked) return current.includes(hiveId) ? current : [...current, hiveId];
            return current.filter((id) => id !== hiveId);
        });
    };

    const handleApiaryChange = (apiaryId: string) => {
        setSelectedApiaryId(apiaryId);
        setSelectedLandTypeId('');
        setStartPointId(apiaryId);
        setSelectedHiveIds([]);
        setRoutePath([]);
    };

    const handlePlanRoute = async () => {
        if (!startPoint) return toast.error('Choose a start point first.');
        if (selectedHiveIds.length === 0) return toast.error('Select at least one hive to build a route.');
        setPlanningRoute(true);
        try {
            const isPublicMode = !hasPrivateApiaries || (publicFlightMap && 'site_mode' in publicFlightMap);
            if (isPublicMode && publicFlightMap) {
                const apiaryNode = {
                    id: String(publicFlightMap.apiary.id),
                    name: publicFlightMap.apiary.name,
                    latitude: Number(publicFlightMap.apiary.latitude || 0),
                    longitude: Number(publicFlightMap.apiary.longitude || 0),
                    type: 'origin' as const,
                };

                const selectedHivesData = publicFlightMap.hives
                    .filter((h) => selectedHiveIds.includes(String(h.id)))
                    .map((h) => ({
                        id: String(h.id),
                        name: h.hive_code || 'Apiary anchor',
                        latitude: Number(h.latitude || 0),
                        longitude: Number(h.longitude || 0),
                        type: 'stop' as const,
                        status: h.status || 'Active',
                    }));

                setRoutePath([apiaryNode, ...selectedHivesData]);
                toast.success('Flight route preview ready.');
                return;
            }

            const result = await beeyieldService.planRoute(
                { lat: Number(startPoint.latitude || 0), lng: Number(startPoint.longitude || 0) },
                selectedHiveIds
            );
            if (result?.path?.length) {
                setRoutePath(result.path);
                toast.success(`Route plan ready with ${Math.max(result.path.length - 1, 0)} stop(s).`);
            } else {
                toast.error('No route could be generated for the selected hives.');
            }
        } catch (error) {
            console.error('Flight route planning failed:', error);
            toast.error('Failed to calculate the route.');
        } finally {
            setPlanningRoute(false);
        }
    };

    const layerButtons = [
        ['Effective area', showEffectiveArea, setShowEffectiveArea],
        ['Maximum range', showMaximumRange, setShowMaximumRange],
        ['Flight heatmap', showHeatmap, setShowHeatmap],
        ['Forage potential', showForagePotential, setShowForagePotential],
        ['Field observations', showFieldObservations, setShowFieldObservations],
    ] as const;

    if (loading) {
        return (
            <div className="flex min-h-[480px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
                <div className="space-y-4 text-center">
                    <Loader2 className="mx-auto h-10 w-10 animate-spin text-honey" />
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Loading Bee Flight Data...</p>
                </div>
            </div>
        );
    }

    return (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            {/* Top Header matching InspectionsPage */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-honey/10 border border-honey/20 flex items-center justify-center text-honey flex-shrink-0">
                        <Navigation className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="font-sans text-2xl font-bold text-foreground">
                            Bee Flight <span className="text-honey">Area</span>
                        </h1>
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                            <span>Live forage, map, and route planning for your selected apiary</span>
                            {flightArea?.apiary?.location_name && (
                                <span className="font-mono text-honey">· {flightArea.apiary.location_name}</span>
                            )}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setWeatherRefreshTick((t) => t + 1);
                            if (hasPrivateApiaries) refetchPrivate();
                            else refetchPublic();
                        }}
                        disabled={isFetching}
                        className="p-2 rounded-xl border border-border hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                        title="Refresh Flight Data & Live Weather"
                    >
                        <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin text-honey' : ''}`} />
                    </button>
                    <button
                        type="button"
                        onClick={handlePlanRoute}
                        disabled={planningRoute || selectedHiveIds.length === 0}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-500/40 disabled:opacity-50"
                        title="Plan Route"
                    >
                        {planningRoute ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Route className="w-4 h-4 text-white stroke-[2.5]" />}
                        <span className="text-white">Plan Route ({selectedHiveIds.length})</span>
                    </button>
                </div>
            </div>

            {/* Prominent Telemetry Banner */}
            <div className={cn(
                'rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm',
                flightEnvelope.status === 'Grounded'
                    ? 'border-red-500/40 bg-red-500/10'
                    : flightEnvelope.status === 'Restricted'
                    ? 'border-orange-500/40 bg-orange-500/10'
                    : flightEnvelope.status === 'Constrained'
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : 'border-emerald-500/35 bg-emerald-500/10'
            )}>
                <div className="flex items-center gap-3.5">
                    <div className={cn(
                        'w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-md',
                        flightEnvelope.status === 'Grounded'
                            ? 'bg-red-600'
                            : flightEnvelope.status === 'Restricted'
                            ? 'bg-orange-600'
                            : flightEnvelope.status === 'Constrained'
                            ? 'bg-amber-600'
                            : 'bg-emerald-600'
                    )}>
                        <Compass className="w-5 h-5 text-white stroke-[2.5]" />
                    </div>
                    <div>
                        <h3 className="font-sans text-sm sm:text-base font-bold text-foreground">
                            {flightArea?.apiary?.name || 'BeeFlight Data'}{flightArea?.apiary?.location_name ? ` · ${flightArea.apiary.location_name}` : ''}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            GPS: <span className="font-mono text-foreground">{Number(flightArea?.apiary?.latitude || mapLat).toFixed(4)}, {Number(flightArea?.apiary?.longitude || mapLng).toFixed(4)}</span> · {suggestedHives.length} colonies · {flightEnvelope.summary}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setSprayLockoutActive((v) => !v)}
                        className={cn(
                            'px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5',
                            sprayLockoutActive
                                ? 'bg-red-600 text-white border-red-500'
                                : 'bg-background border-border text-muted-foreground hover:text-foreground'
                        )}
                        title="Toggle if nearby farm pesticide spraying is active"
                    >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {sprayLockoutActive ? 'Spray Hazard: ACTIVE' : 'Report Nearby Spray'}
                    </button>
                    <span className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-mono font-bold border flex items-center gap-1.5',
                        flightEnvelope.status === 'Grounded'
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30'
                            : flightEnvelope.status === 'Restricted'
                            ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30'
                            : flightEnvelope.status === 'Constrained'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    )}>
                        <span className={cn(
                            'w-2 h-2 rounded-full animate-pulse',
                            flightEnvelope.status === 'Grounded' ? 'bg-red-500' : flightEnvelope.status === 'Optimal' ? 'bg-emerald-500' : 'bg-amber-500'
                        )} />
                        {flightEnvelope.status.toUpperCase()} ({flightEnvelope.flightEfficiencyPct}%)
                    </span>
                </div>
            </div>

            {/* Unified Flight Map · Activity Counter · Forecaster Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                    {([
                        ['map', 'Live Flight Map & Crossings'],
                        ['counter', 'Add Observation & Activity Counter'],
                        ['forecast', '7-Day Flight Forecaster (BFH)'],
                    ] as const).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setActiveSection(key)}
                            className={cn(
                                'px-3.5 py-2 rounded-xl text-xs font-bold transition-all',
                                activeSection === key
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <span className="text-xs text-muted-foreground px-2">
                    {allActiveAnomalies.length === 0
                        ? '0 active anomalies · All flight, entrance VPM & BFH tools unified'
                        : `${allActiveAnomalies.length} active flight/field anomaly alert(s)`}
                </span>
            </div>

            {activeSection !== 'map' && (
                <FlightActivityToolsPanel
                    mode={activeSection}
                    apiaryName={flightArea?.apiary?.name || 'Active Apiary'}
                    latitude={Number(flightArea?.apiary?.latitude || mapCenter[0] || -2.4078)}
                    longitude={Number(flightArea?.apiary?.longitude || mapCenter[1] || 37.9658)}
                    hives={suggestedHives}
                    iotDevices={iotDevices}
                    liveWeather={mergedWeather}
                    onAskCeba={onTabChange ? (prompt) => onTabChange('assistant', prompt) : undefined}
                />
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">Live flight efficiency</span>
                        <Gauge className="w-4 h-4 text-honey" />
                    </div>
                    <p className="mt-2 font-sans text-3xl font-bold text-honey">
                        {flightEnvelope.flightEfficiencyPct}%
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                        Forage potential ~{Math.round(Number(flightArea?.forage?.potential_pct || 0))}% · {flightEnvelope.status}
                    </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">Live effective radius</span>
                        <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <p className={cn(
                        'mt-2 font-sans text-3xl font-bold',
                        flightEnvelope.effectiveRadiusM === 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                    )}>
                        {flightEnvelope.effectiveRadiusM === 0 ? '0 m (Grounded)' : `${flightEnvelope.effectiveRadiusM} m`}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                        Nominal baseline: {formatMeters(effectiveRadiusKm)}
                    </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">Feasible max reach</span>
                        <Maximize2 className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    </div>
                    <p className="mt-2 font-sans text-3xl font-bold text-orange-600 dark:text-orange-400">
                        {flightEnvelope.maxReachRadiusM} m
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                        Nominal ceiling: {formatMeters(maxRadiusKm)}
                    </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">Active anomalies</span>
                        <AlertTriangle className={cn(
                            'w-4 h-4',
                            allActiveAnomalies.some((a) => a.severity === 'critical')
                                ? 'text-red-600 dark:text-red-400'
                                : allActiveAnomalies.length > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                        )} />
                    </div>
                    <p className="mt-2 font-sans text-3xl font-bold text-foreground">
                        {allActiveAnomalies.length}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                        Forage share {Math.round(Number(flightArea?.forage?.estimated_share_pct || 0))}% · {fieldObservations.length} field logs
                    </p>
                </div>
            </div>

            {/* Plain-Language Client Benefit & Action Card */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-honey">
                            What This Means For You Today
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-foreground">
                            {clientBrief.headline}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            {clientBrief.subheadline}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowPlainGuide((v) => !v)}
                        className="px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground shrink-0"
                    >
                        {showPlainGuide ? 'Hide Metric Guide' : 'Explain Metrics Simply'}
                    </button>
                </div>

                {/* Do Today vs Avoid Today */}
                <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-1.5">
                        <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Recommended Today
                        </div>
                        <ul className="space-y-1 text-xs text-foreground">
                            {clientBrief.doToday.map((item) => (
                                <li key={item} className="flex items-start gap-2">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-1.5">
                        <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            Avoid Today
                        </div>
                        <ul className="space-y-1 text-xs text-foreground">
                            {clientBrief.avoidToday.map((item) => (
                                <li key={item} className="flex items-start gap-2">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-600 mt-1.5 shrink-0" />
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>

                {/* Concrete Client Benefits */}
                <div className="grid gap-3 md:grid-cols-3 text-xs">
                    <div className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                        <div className="font-bold text-foreground">For Beekeepers (Save Colonies)</div>
                        <p className="text-muted-foreground leading-relaxed">{clientBrief.beekeeperBenefit}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                        <div className="font-bold text-foreground">For Farmers (Protect Yield)</div>
                        <p className="text-muted-foreground leading-relaxed">{clientBrief.farmerBenefit}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                        <div className="font-bold text-foreground">For Buyers (Verified Proof)</div>
                        <p className="text-muted-foreground leading-relaxed">{clientBrief.buyerProofBenefit}</p>
                    </div>
                </div>

                {showPlainGuide && (
                    <div className="rounded-xl border border-border bg-muted/40 p-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                        <div>
                            <div className="font-bold text-foreground">Effective Radius (m)</div>
                            <p className="text-muted-foreground">How far your bees can realistically fly right now after wind, heat, rain, and daylight are factored in.</p>
                        </div>
                        <div>
                            <div className="font-bold text-foreground">Bees/Min (BPM)</div>
                            <p className="text-muted-foreground">Workers landing per minute. 55–120 is healthy active foraging; &lt;15 in warm sun means inspect the hive.</p>
                        </div>
                        <div>
                            <div className="font-bold text-foreground">Pollen Ratio (PFR %)</div>
                            <p className="text-muted-foreground">Share of returning bees carrying pollen. 20–45% means active brood; &lt;12% in good weather warns of queenlessness or pollen dearth.</p>
                        </div>
                        <div>
                            <div className="font-bold text-foreground">Dry Air Stress (VPD kPa)</div>
                            <p className="text-muted-foreground">Above 2.5 kPa means dry air is drying up flower nectar fast — bees work best in early morning hours.</p>
                        </div>
                        <div>
                            <div className="font-bold text-foreground">Pressure Drop (Baro Δ3h)</div>
                            <p className="text-muted-foreground">A drop of -2 hPa or more signals an approaching storm; bees rush home and get more defensive.</p>
                        </div>
                        <div>
                            <div className="font-bold text-foreground">Bee Flight Hours (BFH)</div>
                            <p className="text-muted-foreground">Total good working hours available today for bees to pollinate flowers and gather nectar.</p>
                        </div>
                    </div>
                )}
            </section>

            {/* Live Flight Anomaly Guard (Meteorological, Topographic, Biological & Field Observations) */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <ShieldAlert className={cn(
                            'w-4 h-4',
                            allActiveAnomalies.some((a) => a.severity === 'critical')
                                ? 'text-red-600 dark:text-red-400'
                                : allActiveAnomalies.length > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                        )} />
                        <h3 className="text-sm font-bold text-foreground">
                            Live Flight &amp; Field Anomaly Guard
                        </h3>
                        <span className="text-xs text-muted-foreground hidden sm:inline">
                            (Daylight · Temp · Wind/Gusts · Rain · VPD/RH · Barometer Δ3h · Topography · Brood Gate · Entrance Logs)
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setActiveSection('counter')}
                        className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                    >
                        + Add Field Observation
                    </button>
                </div>

                {allActiveAnomalies.length === 0 ? (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                            No meteorological, topographic, or biosecurity anomalies active right now. Colonies can safely operate across the full {(flightEnvelope.effectiveRadiusM / 1000).toFixed(2)} km effective radius.
                        </span>
                    </div>
                ) : (
                    <div className="grid gap-2.5 md:grid-cols-2">
                        {allActiveAnomalies.map((anomaly, idx) => (
                            <div
                                key={`${anomaly.code}-${idx}`}
                                className={cn(
                                    'rounded-xl border p-3 text-xs space-y-1',
                                    anomaly.severity === 'critical'
                                        ? 'border-red-500/35 bg-red-500/10'
                                        : anomaly.severity === 'warning'
                                        ? 'border-amber-500/35 bg-amber-500/10'
                                        : 'border-sky-500/30 bg-sky-500/10'
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-foreground">{anomaly.title}</span>
                                    <span className={cn(
                                        'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0',
                                        anomaly.severity === 'critical'
                                            ? 'bg-red-600 text-white'
                                            : anomaly.severity === 'warning'
                                            ? 'bg-amber-500 text-slate-950'
                                            : 'bg-sky-600 text-white'
                                    )}>
                                        {anomaly.severity}
                                    </span>
                                </div>
                                <div className="font-mono text-[11px] font-semibold text-foreground/85">
                                    {anomaly.metric} · <span className="uppercase text-muted-foreground">{anomaly.category.replace('_', ' ')}</span>
                                </div>
                                <p className="text-muted-foreground">{anomaly.impact}</p>
                                <p className="text-foreground font-medium pt-0.5">
                                    Action: {anomaly.action}
                                </p>
                            </div>
                        ))}
                    </div>
                )}

                {/* Factor Breakdown Strip */}
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2 pt-1 text-[11px]">
                    {([
                        ['Daylight', flightEnvelope.factors.daylight],
                        ['Thermal', flightEnvelope.factors.thermal],
                        ['Wind', flightEnvelope.factors.wind],
                        ['Rain', flightEnvelope.factors.precipitation],
                        ['VPD/RH', flightEnvelope.factors.humidityVpd],
                        ['Baro/Sky', flightEnvelope.factors.barometric],
                        ['Colony', flightEnvelope.factors.colonyHealth],
                    ] as const).map(([label, val]) => (
                        <div key={label} className="rounded-lg border border-border bg-background/70 px-2 py-1.5 text-center">
                            <div className="text-muted-foreground">{label}</div>
                            <div className={cn(
                                'font-mono font-bold',
                                val <= 0.35
                                    ? 'text-red-600 dark:text-red-400'
                                    : val < 0.8
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                            )}>
                                {Math.round(val * 100)}%
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* Map Layer Overlays Quick Filters matching InspectionsPage */}
            <div className="rounded-xl border border-border bg-card p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-honey" />
                    <span className="font-bold text-foreground">Flight Map Overlays:</span>
                    <span className="text-muted-foreground text-xs">Toggle data and forage layers</span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                    {layerButtons.map(([label, active, setter]) => (
                        <button
                            key={label}
                            type="button"
                            onClick={() => setter((v) => !v)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 ${
                                active
                                    ? 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40'
                                    : 'bg-background border-border text-muted-foreground hover:border-honey/40 hover:text-foreground'
                            }`}
                        >
                            <Check className={`w-3.5 h-3.5 ${active ? 'opacity-100 text-white' : 'opacity-30'}`} />
                            <span>{label}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Scientific Flight Biophysics & Bloom-Phenology Sync Strip */}
            <FlightBioSyncBanner />

            {/* Flight Parameters & Radius Controls Card */}
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-6">
                <div className="rounded-xl border border-border bg-background/60 p-4">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-honey" />
                        <span>{hasPrivateApiaries ? 'My locations' : 'Live monitoring location'}</span>
                    </div>
                    <Select value={selectedApiaryId} onValueChange={handleApiaryChange}>
                        <SelectTrigger className="h-11 rounded-xl border border-border bg-card text-sm font-medium text-foreground hover:border-honey/40">
                            <SelectValue placeholder="Select an apiary" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border border-border bg-card text-foreground">
                            {locationOptions.map((location: any) => (
                                <SelectItem key={location.id} value={location.id}>{location.label || location.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                    {/* Land Type & Flora (Linked to Forage Zones) */}
                    <div className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Land type & Flora</span>
                            {onTabChange ? (
                                <button
                                    type="button"
                                    onClick={() => onTabChange('forage-zones')}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-honey hover:underline cursor-pointer"
                                    title="Open Forage Zones & Floral Resources"
                                >
                                    <Flower2 className="w-3.5 h-3.5" />
                                    <span>Forage Zones</span>
                                    <ExternalLink className="w-3 h-3" />
                                </button>
                            ) : (
                                <Flower2 className="w-4 h-4 text-honey" />
                            )}
                        </div>
                        <Select value={activeLandTypeId} onValueChange={handleLandTypeSelect}>
                            <SelectTrigger className="h-10 rounded-lg border border-border bg-card text-sm font-medium text-foreground">
                                <SelectValue placeholder="Choose forage zone / flora" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border border-border bg-card text-foreground">
                                {landTypes.map((option: any) => (
                                    <SelectItem key={option.id} value={option.id}>
                                        {option.name}
                                    </SelectItem>
                                ))}
                                {landTypes.length === 0 ? (
                                    <div className="px-3 py-2 text-xs text-muted-foreground space-y-1.5">
                                        <p>No forage zones logged for this apiary yet.</p>
                                        {onTabChange && (
                                            <button
                                                type="button"
                                                onClick={() => onTabChange('forage-zones')}
                                                className="text-honey font-semibold hover:underline inline-flex items-center gap-1"
                                            >
                                                Add Forage Zone
                                                <ExternalLink className="w-3 h-3" />
                                            </button>
                                        )}
                                    </div>
                                ) : null}
                            </SelectContent>
                        </Select>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
                            <span className="inline-flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-honey" />
                                <span>
                                    Estimated forage share:{' '}
                                    <strong className="text-foreground">{estimatedForageSharePct}%</strong>
                                </span>
                            </span>
                            {onTabChange && (
                                <button
                                    type="button"
                                    onClick={() => onTabChange('forage-zones')}
                                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                    Manage ({apiaryScopedForageZones.length}) →
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Effective Radius */}
                    <div className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                        <div className="flex items-end justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Nominal / Live radius</span>
                            <span className="font-sans text-lg font-bold text-emerald-600 dark:text-emerald-400">
                                {flightEnvelope.effectiveRadiusM} m
                            </span>
                        </div>
                        <Slider
                            value={[effectiveRadiusKm]}
                            min={0.5}
                            max={Math.max(5, maxRadiusKm)}
                            step={0.1}
                            onValueChange={([value]) => setEffectiveRadiusKm(value)}
                            className="py-1"
                        />
                        <div className="text-xs text-muted-foreground flex justify-between">
                            <span>Nominal: {formatMeters(effectiveRadiusKm)}</span>
                            <span>Core: {flightEnvelope.coreZoneRadiusM}m</span>
                        </div>
                    </div>

                    {/* Maximum Radius */}
                    <div className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                        <div className="flex items-end justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Maximum reach</span>
                            <span className="font-sans text-lg font-bold text-orange-600 dark:text-orange-400">
                                {flightEnvelope.maxReachRadiusM} m
                            </span>
                        </div>
                        <Slider
                            value={[maxRadiusKm]}
                            min={effectiveRadiusKm}
                            max={6}
                            step={0.1}
                            onValueChange={([value]) => setMaxRadiusKm(value)}
                            className="py-1"
                        />
                        <div className="text-xs text-muted-foreground flex justify-between">
                            <span>Nominal: {formatMeters(maxRadiusKm)}</span>
                            <span>Realistic cap: 6,000m</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* Map and Telemetry Panels */}
            <section className="grid gap-6 xl:grid-cols-[minmax(0,1.8fr)_360px]">
                {/* Map Card */}
                <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm flex flex-col">
                    <div className="px-5 py-3 border-b border-border bg-card/60 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <MapPin className="w-4 h-4 text-honey" />
                            <span>{flightArea?.apiary?.name || 'Monitoring Site'}</span>
                            <span className="text-muted-foreground font-normal">· {flightArea?.apiary?.location_name || 'Active Perimeter'}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                            GPS LOCKED
                        </span>
                    </div>

                    <div className="h-[520px] w-full relative">
                        <MapContainer center={mapCenter} zoom={12} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false}>
                            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                            <HeatLayer points={heatmapPoints} visible={showHeatmap} />
                            <SetView center={mapCenter} />
                            {showMaximumRange && flightEnvelope.maxReachRadiusM > 0 ? (
                                <Circle
                                    center={mapCenter}
                                    radius={flightEnvelope.maxReachRadiusM}
                                    pathOptions={{ color: '#f97316', fillColor: '#fb923c', fillOpacity: 0.06, weight: 1.5, dashArray: '4 6' }}
                                />
                            ) : null}
                            {showEffectiveArea ? (
                                <>
                                    {/* Dashed nominal ideal baseline so contraction from anomalies is visually clear */}
                                    <Circle
                                        center={mapCenter}
                                        radius={Math.round(effectiveRadiusKm * 1000)}
                                        pathOptions={{ color: '#64748b', fillOpacity: 0, weight: 1.5, dashArray: '6 6' }}
                                    />
                                    {flightEnvelope.effectiveRadiusM > 0 && (
                                        <Circle
                                            center={mapCenter}
                                            radius={flightEnvelope.effectiveRadiusM}
                                            pathOptions={{
                                                color:
                                                    flightEnvelope.status === 'Optimal'
                                                        ? '#10b981'
                                                        : flightEnvelope.status === 'Constrained'
                                                        ? '#f59e0b'
                                                        : '#ef4444',
                                                fillColor:
                                                    flightEnvelope.status === 'Optimal'
                                                        ? '#34d399'
                                                        : flightEnvelope.status === 'Constrained'
                                                        ? '#fbbf24'
                                                        : '#f87171',
                                                fillOpacity: 0.16,
                                                weight: 2.5,
                                            }}
                                        />
                                    )}
                                </>
                            ) : null}
                            {showFieldObservations &&
                                fieldObservations.slice(0, 12).map((obs) => {
                                    const startLat = obs.hive_lat ?? mapLat;
                                    const startLng = obs.hive_lng ?? mapLng;
                                    const dist = Math.max(80, Math.min(obs.flight_distance_m || 450, 5000));
                                    const bearing = obs.flight_bearing_deg ?? 90;
                                    const target = projectPoint({ lat: startLat, lng: startLng }, bearing, dist);
                                    const hasCrit = (obs.anomalies || []).some((a) => a.severity === 'critical');
                                    const hasWarn = (obs.anomalies || []).some((a) => a.severity === 'warning');
                                    const stroke = hasCrit ? '#dc2626' : hasWarn ? '#d97706' : '#0284c7';
                                    return (
                                        <React.Fragment key={`obs-${obs.id}`}>
                                            <Polyline
                                                positions={[
                                                    [startLat, startLng],
                                                    [target.lat, target.lng],
                                                ]}
                                                pathOptions={{ color: stroke, weight: 2.5, opacity: 0.85, dashArray: '4 4' }}
                                            />
                                            <CircleMarker
                                                center={[target.lat, target.lng]}
                                                radius={5}
                                                pathOptions={{ color: stroke, fillColor: stroke, fillOpacity: 0.9, weight: 1.5 }}
                                            >
                                                <Popup>
                                                    <div className="space-y-1 p-1 text-slate-800 text-xs">
                                                        <div className="font-bold">Field Obs: {obs.hive_label}</div>
                                                        <div>{obs.bees_per_minute} bees/min · {obs.pollen_loads} pollen ({obs.bees_per_minute > 0 ? Math.round((obs.pollen_loads / obs.bees_per_minute) * 100) : 0}%)</div>
                                                        <div>Range: {dist} m · Bearing: {bearing}°</div>
                                                        {obs.florage_source && <div>Flora: {obs.florage_source}</div>}
                                                        {obs.ai_insights && <div className="text-slate-600">{obs.ai_insights}</div>}
                                                    </div>
                                                </Popup>
                                            </CircleMarker>
                                        </React.Fragment>
                                    );
                                })}
                            <CircleMarker
                                center={mapCenter}
                                radius={10}
                                pathOptions={{ color: '#047857', fillColor: '#10b981', fillOpacity: 1, weight: 3 }}
                            >
                                <Popup>
                                    <div className="space-y-1 p-1 text-slate-800">
                                        <div className="text-xs font-bold">{flightArea?.apiary?.name}</div>
                                        <div className="text-xs text-slate-600">{flightArea?.apiary?.location_name}</div>
                                    </div>
                                </Popup>
                            </CircleMarker>
                            {heatmapPoints
                                .filter((point) => point && typeof point.lat === 'number' && isFinite(point.lat) && typeof point.lng === 'number' && isFinite(point.lng) && point.lat !== 0 && point.lng !== 0)
                                .map((point) => (
                                <CircleMarker
                                    key={point.id}
                                    center={[point.lat, point.lng]}
                                    radius={6}
                                    pathOptions={{
                                        color: '#b45309',
                                        fillColor: point.status.toLowerCase().includes('critical') || point.status.toLowerCase().includes('alert') ? '#ef4444' : '#f59e0b',
                                        fillOpacity: 0.95,
                                        weight: 2,
                                    }}
                                >
                                    <Popup>
                                        <div className="space-y-1 p-1 text-slate-800">
                                            <div className="text-xs font-bold">{point.name}</div>
                                            <div className="text-xs text-slate-600">Status: {point.status}</div>
                                        </div>
                                    </Popup>
                                </CircleMarker>
                            ))}
                            {showForagePotential
                                ? forageZonePoints
                                      .filter((zone: any) => zone && typeof zone.lat === 'number' && !isNaN(zone.lat) && typeof zone.lng === 'number' && !isNaN(zone.lng))
                                      .map((zone: any) => (
                                      <Circle
                                          key={zone.id}
                                          center={[zone.lat, zone.lng]}
                                          radius={zone.radius_m || 500}
                                          pathOptions={{
                                              color: '#10b981',
                                              fillColor: '#6ee7b7',
                                              fillOpacity: 0.08 + Math.min(Number(zone.density_score || 0), 1) * 0.08,
                                              weight: 1.5,
                                          }}
                                      >
                                          <Popup>
                                              <div className="space-y-1 p-1 text-slate-800">
                                                  <div className="text-xs font-bold">{zone.name}</div>
                                                  <div className="text-xs text-slate-600">{zone.flora_type || 'Forage zone'}</div>
                                              </div>
                                          </Popup>
                                      </Circle>
                                  ))
                                : null}
                            {routePath.length > 1 ? (
                                <Polyline
                                    positions={routePath.map((point) => [point.latitude, point.longitude])}
                                    pathOptions={{ color: '#10b981', weight: 4, opacity: 0.9, dashArray: '8 8' }}
                                />
                            ) : null}
                            {showIotCrossings &&
                                (() => {
                                    const activeZones = (forageZonePoints || []).filter(
                                        (z: any) => z && Number.isFinite(Number(z.lat)) && Number.isFinite(Number(z.lng))
                                    );
                                    const syncedNodes =
                                        iotDevices.length > 0
                                            ? iotDevices.slice(0, 8).map((dev: any, idx: number) => ({
                                                  id: dev.id || `iot-${idx}`,
                                                  serial: dev.serial_number || dev.device_name || `IoT-${idx + 1}`,
                                                  lat: Number(dev.latitude) || mapCenter[0] + (idx % 3 - 1) * 0.0008,
                                                  lng: Number(dev.longitude) || mapCenter[1] + (Math.floor(idx / 3) - 1) * 0.0008,
                                                  temp:
                                                      iotReadings.find((r: any) => r.device_id === dev.id)?.brood_temp ??
                                                      iotReadings.find((r: any) => r.device_id === dev.id)?.temperature ??
                                                      null,
                                              }))
                                            : [
                                                  {
                                                      id: 'apiary-iot-anchor',
                                                      serial: 'ApiSense / PLIP Anchor',
                                                      lat: mapCenter[0],
                                                      lng: mapCenter[1],
                                                      temp: iotReadings[0]?.temperature ?? null,
                                                  },
                                              ];

                                    return syncedNodes.flatMap((node) =>
                                        activeZones.slice(0, 5).map((zone: any, zIdx: number) => {
                                            const zLat = Number(zone.lat);
                                            const zLng = Number(zone.lng);
                                            const midLat = (node.lat + zLat) / 2;
                                            const midLng = (node.lng + zLng) / 2;
                                            const dLatM = (zLat - node.lat) * 111320;
                                            const dLngM =
                                                (zLng - node.lng) *
                                                111320 *
                                                Math.cos((node.lat * Math.PI) / 180);
                                            const distM = Math.round(Math.hypot(dLatM, dLngM));
                                            return (
                                                <React.Fragment key={`cross-${node.id}-${zone.id || zIdx}`}>
                                                    <Polyline
                                                        positions={[
                                                            [node.lat, node.lng],
                                                            [zLat, zLng],
                                                        ]}
                                                        pathOptions={{
                                                            color: '#f59e0b',
                                                            weight: 2.5,
                                                            opacity: 0.78,
                                                            dashArray: '5 6',
                                                        }}
                                                    />
                                                    <CircleMarker
                                                        center={[midLat, midLng]}
                                                        radius={4.5}
                                                        pathOptions={{
                                                            color: '#92400e',
                                                            fillColor: '#fbbf24',
                                                            fillOpacity: 0.95,
                                                            weight: 1.5,
                                                        }}
                                                    >
                                                        <Popup>
                                                            <div className="space-y-1 p-1 text-slate-800 text-xs">
                                                                <div className="font-bold">
                                                                    Bee Crossing: {zone.name || 'Forage Corridor'}
                                                                </div>
                                                                <div>Synced IoT: {node.serial}</div>
                                                                <div>Corridor Distance: {distM} m</div>
                                                                {node.temp != null && (
                                                                    <div>Brood Temp: {Number(node.temp).toFixed(1)}°C</div>
                                                                )}
                                                            </div>
                                                        </Popup>
                                                    </CircleMarker>
                                                </React.Fragment>
                                            );
                                        })
                                    );
                                })()}
                        </MapContainer>
                    </div>

                    <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-3 bg-card/50">
                        <div className="flex items-center gap-1.5 uppercase tracking-wider text-xs font-semibold text-muted-foreground">
                            <Compass className="w-3.5 h-3.5 text-honey" />
                            <span>Geographical Coordinates:</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setShowIotCrossings((v) => !v)}
                                className={cn(
                                    'px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors',
                                    showIotCrossings
                                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : 'border-border bg-background text-muted-foreground'
                                )}
                            >
                                {showIotCrossings ? 'IoT Bee Crossings: ON' : 'IoT Bee Crossings: OFF'} ({iotDevices.length} IoT)
                            </button>
                            {onTabChange && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onTabChange(
                                            'assistant',
                                            buildCebaPollinationPrompt({
                                                questionFocus: `Analyze all bee flight crossing corridors synced across ${iotDevices.length} IoT devices at ${flightArea?.apiary?.name || 'my apiary'} (${Number(flightArea?.apiary?.latitude || 0).toFixed(4)}, ${Number(flightArea?.apiary?.longitude || 0).toFixed(4)}).`,
                                            })
                                        )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                                >
                                    <Sparkles className="w-3 h-3" />
                                    Ask Ceba AI
                                </button>
                            )}
                            <div className="flex flex-wrap gap-3 font-mono text-foreground font-medium">
                                <span>Lat: {Number(flightArea?.apiary?.latitude || 0).toFixed(6)}</span>
                                <span>Lng: {Number(flightArea?.apiary?.longitude || 0).toFixed(6)}</span>
                            </div>
                        </div>
                    </div>

                    {/* Colony Health Gate & Synced IoT Bee Crossings Ledger */}
                    <div className="border-t border-border p-4 space-y-3 bg-card/30">
                        <ColonyHealthPollinationGateCard
                            iotBroodTempC={
                                iotReadings.find((r: any) => Number.isFinite(Number(r.brood_temp ?? r.temperature)))
                                    ? Number(
                                          iotReadings.find((r: any) => Number.isFinite(Number(r.brood_temp ?? r.temperature)))
                                              ?.brood_temp ??
                                              iotReadings.find((r: any) => Number.isFinite(Number(r.brood_temp ?? r.temperature)))
                                                  ?.temperature
                                      )
                                    : null
                            }
                            iotDevicesSynced={iotDevices.length}
                            onTabChange={onTabChange}
                        />
                        <div className="rounded-xl border border-border bg-background/80 p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                    <Route className="w-3.5 h-3.5 text-amber-500" />
                                    IoT-Synced Bee Crossing Zones ({(forageZonePoints || []).length} corridors)
                                </span>
                                <span className="text-xs font-normal text-muted-foreground">
                                    {iotDevices.length > 0
                                        ? `${iotDevices.length} live IoT sensor(s) synced`
                                        : 'Apiary anchor telemetry'}
                                </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {(forageZonePoints || []).slice(0, 6).map((zone: any, idx: number) => {
                                    const dLatM = (Number(zone.lat) - mapCenter[0]) * 111320;
                                    const dLngM =
                                        (Number(zone.lng) - mapCenter[1]) *
                                        111320 *
                                        Math.cos((mapCenter[0] * Math.PI) / 180);
                                    const distM = Math.round(Math.hypot(dLatM, dLngM));
                                    const bearing = Math.round(
                                        ((Math.atan2(dLngM, dLatM) * 180) / Math.PI + 360) % 360
                                    );
                                    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
                                    const compass = dirs[Math.round(bearing / 45) % 8];
                                    return (
                                        <div
                                            key={`ledger-${zone.id || idx}`}
                                            className="rounded-lg border border-border/80 bg-card p-2.5 text-xs flex items-center justify-between gap-2"
                                        >
                                            <div className="min-w-0">
                                                <div className="font-bold text-foreground truncate">
                                                    {zone.name || `Forage Zone ${idx + 1}`}
                                                </div>
                                                <div className="text-muted-foreground truncate">
                                                    {zone.flora_type || 'Active bloom corridor'} · {compass} ({bearing}°)
                                                </div>
                                            </div>
                                            <span className="shrink-0 font-mono font-bold text-emerald-600">
                                                {distM} m
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Sidebar Cards */}
                <div className="space-y-5">
                    {/* Live Telemetry & Weather */}
                    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="font-sans text-sm font-bold text-foreground flex items-center gap-2">
                                <CloudSun className="w-4 h-4 text-honey" />
                                Live Microclimate &amp; Weather
                            </h3>
                            <span className={cn(
                                'px-2 py-0.5 rounded-full text-xs font-bold border',
                                liveWeather || flightArea?.weather?.available
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                    : 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25'
                            )}>
                                {liveWeather ? 'OPEN-METEO LIVE' : flightArea?.weather?.available ? 'ONLINE' : 'OFFLINE'}
                            </span>
                        </div>

                        <div className={cn(
                            'rounded-xl border px-3.5 py-2.5 text-xs',
                            liveWeather || flightArea?.weather?.available
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                                : 'border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-200'
                        )}>
                            {liveWeather?.summaryText
                                ? `Live conditions: ${liveWeather.summaryText}${siteMicroclimate ? ` · ${siteMicroclimate.topography.landformLabel} (${siteMicroclimate.topography.elevationM}m)` : ''}`
                                : flightArea?.weather?.message || `Weather feed active for ${flightArea?.apiary?.location_name || activeApiaryRecord?.location_name || activeApiaryRecord?.name || 'selected apiary'}.`}
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded-xl border border-border bg-background/60 p-2.5">
                                <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                    <Thermometer className="w-3 h-3 text-orange-500" /> Temp
                                </div>
                                <div className="font-sans text-lg font-bold text-foreground mt-1">
                                    {mergedWeather.temperatureC != null ? `${Number(mergedWeather.temperatureC).toFixed(1)}°C` : 'N/A'}
                                </div>
                            </div>
                            <div className="rounded-xl border border-border bg-background/60 p-2.5">
                                <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                    <Droplets className="w-3 h-3 text-blue-500" /> Humidity / VPD
                                </div>
                                <div className="font-sans text-base font-bold text-foreground mt-1">
                                    {mergedWeather.relativeHumidityPct != null ? `${Math.round(mergedWeather.relativeHumidityPct)}%` : 'N/A'}
                                    {mergedWeather.vpdKpa != null && (
                                        <span className="text-xs font-mono text-muted-foreground ml-1">({mergedWeather.vpdKpa.toFixed(1)} kPa)</span>
                                    )}
                                </div>
                            </div>
                            <div className="rounded-xl border border-border bg-background/60 p-2.5">
                                <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                    <Wind className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Wind / Gusts
                                </div>
                                <div className="font-sans text-base font-bold text-foreground mt-1">
                                    {mergedWeather.windKmh != null ? `${Math.round(mergedWeather.windKmh)}` : 'N/A'}
                                    {mergedWeather.windGustsKmh != null ? `/${Math.round(mergedWeather.windGustsKmh)}` : ''} km/h
                                </div>
                            </div>
                            <div className="rounded-xl border border-border bg-background/60 p-2.5">
                                <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                    <Sun className="w-3 h-3 text-amber-500" /> Rain / Baro Δ3h
                                </div>
                                <div className="font-sans text-sm font-bold text-foreground truncate mt-1.5">
                                    {mergedWeather.precipMm != null ? `${mergedWeather.precipMm.toFixed(1)} mm` : '0 mm'}
                                    {mergedWeather.pressureDelta3hHpa != null
                                        ? ` · ${mergedWeather.pressureDelta3hHpa > 0 ? '+' : ''}${mergedWeather.pressureDelta3hHpa} hPa`
                                        : ''}
                                </div>
                            </div>
                        </div>

                        {flightArea?.forage?.recommendation ? (
                            <div className="rounded-xl border border-honey/30 bg-honey/5 p-3 text-xs text-muted-foreground flex items-start gap-2">
                                <Sparkles className="w-3.5 h-3.5 text-honey shrink-0 mt-0.5" />
                                <span>{flightArea.forage.recommendation}</span>
                            </div>
                        ) : null}
                    </div>

                    {/* Educational Guidance */}
                    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-3">
                        <h3 className="font-sans text-sm font-bold text-foreground flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-honey" />
                            Apiculture Radar Guidance
                        </h3>
                        <ul className="space-y-2 text-xs text-muted-foreground">
                            {(flightArea?.education_panel || []).map((tip: string) => (
                                <li key={tip} className="flex items-start gap-2.5">
                                    <span className="h-1.5 w-1.5 rounded-full bg-honey mt-1.5 shrink-0" />
                                    <span>{tip}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>

            {/* Economic Route Planner Section matching InspectionsPage */}
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                    <div>
                        <h2 className="font-sans text-xl font-bold text-foreground">
                            Economic Route <span className="text-honey">Planner</span>
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {flightArea?.route_planner?.helper_text || 'Configure starting waypoint and inspect hives in optimal sequence.'}
                        </p>
                    </div>
                    <div className="text-xs text-muted-foreground">
                        Selected: <strong className="text-foreground">{selectedHiveIds.length}</strong> of {filteredHives.length} hive(s)
                    </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                    {/* Start Point */}
                    <div className="rounded-xl border border-border bg-background/50 p-4 sm:p-5 space-y-4">
                        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-honey" />
                            <span>Dispatch / Start Waypoint</span>
                        </div>
                        <Select value={startPointId || selectedApiaryId} onValueChange={setStartPointId}>
                            <SelectTrigger className="h-11 rounded-xl border border-border bg-card text-sm font-medium text-foreground">
                                <SelectValue placeholder="Select a start point" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border border-border bg-card text-foreground">
                                {(flightArea?.route_planner?.start_options || locationOptions).map((option: any) => (
                                    <SelectItem key={option.id} value={option.id}>
                                        {option.label || option.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <div className="rounded-xl border border-border bg-card/60 p-4 space-y-2 text-xs text-muted-foreground">
                            <div className="font-bold text-foreground flex items-center gap-1.5">
                                <Route className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Perimeter Flight Optimization</span>
                            </div>
                            <p>
                                Route calculations order colonies based on geodesic proximity and elevation contours to minimize walking distance during field inspections.
                            </p>
                        </div>
                    </div>

                    {/* Hives Checklist */}
                    <div className="rounded-xl border border-border bg-background/50 p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Hives to Visit
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {statusOptions.map((status) => (
                                    <button
                                        key={status}
                                        type="button"
                                        onClick={() => setStatusFilter(status)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                                            statusFilter === status
                                                ? 'bg-emerald-600 text-white border-emerald-500/40 shadow-sm'
                                                : 'bg-card border-border text-muted-foreground hover:border-honey/40 hover:text-foreground'
                                        }`}
                                    >
                                        {status === 'all' ? 'All' : status}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
                            {filteredHives.map((hive: any) => (
                                <label
                                    key={hive.id}
                                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card hover:border-honey/40 px-3.5 py-2.5 transition-colors"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Checkbox
                                            checked={selectedHiveIds.includes(hive.id)}
                                            onCheckedChange={(value) => toggleHive(hive.id, Boolean(value))}
                                        />
                                        <div className="min-w-0">
                                            <div className="font-bold text-xs text-foreground truncate">{hive.name}</div>
                                            <div className="text-xs text-muted-foreground font-mono">
                                                {Number(hive.latitude).toFixed(4)}, {Number(hive.longitude).toFixed(4)}
                                            </div>
                                        </div>
                                    </div>
                                    <span className={cn('rounded-md border px-2 py-0.5 text-xs font-bold uppercase tracking-wider', statusTone(hive.status))}>
                                        {hive.status}
                                    </span>
                                </label>
                            ))}
                            {filteredHives.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border bg-card/40 p-4 text-center text-xs text-muted-foreground">
                                    No hives match this status filter.
                                </div>
                            ) : null}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                            <span className="text-xs text-muted-foreground">
                                {selectedHiveIds.length} target colony waypoint(s) selected
                            </span>
                            <button
                                type="button"
                                onClick={handlePlanRoute}
                                disabled={planningRoute || selectedHiveIds.length === 0}
                                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all border border-emerald-500/40 disabled:opacity-50"
                            >
                                {planningRoute ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" /> : <Route className="w-3.5 h-3.5 text-white" />}
                                <span>Calculate Path</span>
                            </button>
                        </div>

                        {routePath.length > 0 ? (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Calculated Route Itinerary ({routePath.length} IoT devices)</span>
                                </div>
                                <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                                    {routePath.map((point, index) => (
                                        <div key={`${point.id}-${index}`} className="flex items-center justify-between rounded-lg bg-card border border-border px-3 py-1.5 text-xs text-foreground">
                                            <span className="font-medium">{index + 1}. {point.name}</span>
                                            <span className="text-xs font-mono text-muted-foreground">{point.type === 'origin' ? 'Start Base' : point.status || 'Waypoint'}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </div>
            </section>

            {/* All Apiaries Overview Map Section */}
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                    <div>
                        <h2 className="font-sans text-xl font-bold text-foreground">
                            All Apiaries <span className="text-honey">Overview</span>
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Regional geospatial distribution for registered apiary installations.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAllApiaryRadius((v) => !v)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                            showAllApiaryRadius
                                ? 'bg-emerald-600 text-white border-emerald-500/40 shadow-sm'
                                : 'bg-background border-border text-foreground hover:bg-card'
                        }`}
                    >
                        <Compass className="w-3.5 h-3.5" />
                        <span>{showAllApiaryRadius ? 'Hide Regional Radii' : 'Show Regional Radii'}</span>
                    </button>
                </div>

                <div className="h-[340px] rounded-xl overflow-hidden border border-border relative">
                    <MapContainer
                        center={allApiaries.length > 0 ? [Number(allApiaries[0].latitude), Number(allApiaries[0].longitude)] : mapCenter}
                        zoom={6}
                        style={{ height: '100%', width: '100%' }}
                        scrollWheelZoom={false}
                    >
                        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                        <FitApiaries points={allApiaries} />
                        {allApiaries.map((apiary: any) => (
                            <React.Fragment key={apiary.id}>
                                <CircleMarker
                                    center={[Number(apiary.latitude), Number(apiary.longitude)]}
                                    radius={8}
                                    pathOptions={{
                                        color: apiary.id === flightArea?.apiary?.id ? '#10b981' : '#0284c7',
                                        fillColor: apiary.id === flightArea?.apiary?.id ? '#34d399' : '#38bdf8',
                                        fillOpacity: 0.95,
                                        weight: 2,
                                    }}
                                >
                                    <Popup>
                                        <div className="space-y-1 p-1 text-slate-800">
                                            <div className="text-xs font-bold">{apiary.name}</div>
                                            <div className="text-xs text-slate-600">{apiary.location_name}</div>
                                            <div className="text-xs text-slate-600">{apiary.hive_count} hive(s)</div>
                                        </div>
                                    </Popup>
                                </CircleMarker>
                                {showAllApiaryRadius ? (
                                    <Circle
                                        center={[Number(apiary.latitude), Number(apiary.longitude)]}
                                        radius={Math.round(Number(apiary.effective_radius_km || 2) * 1000)}
                                        pathOptions={{ color: '#0284c7', fillColor: '#38bdf8', fillOpacity: 0.12, weight: 1.5 }}
                                    />
                                ) : null}
                            </React.Fragment>
                        ))}
                    </MapContainer>
                </div>
            </section>
        </motion.div>
    );
};

const FlightBioSyncBanner: React.FC = () => {
    const [ctx, setCtx] = useState<SharedPollinationContext>(() => loadSharedPollinationContext());
    useEffect(() => subscribePollinationContext(setCtx), []);

    const crop = getScientificCrop(ctx.cropId);
    const etaTemp = computeThermalFlightFactor(ctx.ambientTempC);
    const etaWind = computeWindFlightFactor(ctx.windKmh);
    const flightEffPct = Math.round(etaTemp * etaWind * 100);
    const effectiveLambdaM = Math.round(crop.decayLambdaM * (0.45 + 0.55 * etaTemp * etaWind));
    const pheno = evaluateBloomPhenologySync({
        cropIdOrName: crop.id,
        bbchStage: ctx.bbchStage,
        ambientTempC: ctx.ambientTempC,
        windKmh: ctx.windKmh,
        precipMm: ctx.precipMm,
        bloomIntensityPct: ctx.bloomIntensityPct,
        observedDailyBfhHours: ctx.observedDailyBfhHours,
    });

    return (
        <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Vicens &amp; Bosch (2000) Flight Envelope × Bloom Phenology Sync
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Synced Crop: <strong className="text-foreground">{crop.name}</strong> ({pheno.stageMeta.code}) · Upwind Odor-Plume Corridor: <strong className="text-foreground">{ctx.windFromDeg}°</strong> ({ctx.windKmh} km/h) · {ctx.ambientTempC}°C
                    </p>
                </div>
                <span className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold border",
                    pheno.syncStatus === 'optimal'
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : pheno.syncStatus === 'moderate'
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                        : "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30"
                )}>
                    Bloom × Flight Sync: {Math.round(pheno.syncIndex * 100)}%
                </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-background/80 border border-border p-2.5">
                    <div className="text-xs uppercase text-muted-foreground">Flight Efficiency (η_T·η_W)</div>
                    <div className="text-base font-bold text-foreground">{flightEffPct}%</div>
                    <div className="text-xs text-muted-foreground">Temp {Math.round(etaTemp * 100)}% · Wind {Math.round(etaWind * 100)}%</div>
                </div>
                <div className="rounded-xl bg-background/80 border border-border p-2.5">
                    <div className="text-xs uppercase text-muted-foreground">Effective Decay λ_eff</div>
                    <div className="text-base font-bold text-emerald-600">{effectiveLambdaM} m</div>
                    <div className="text-xs text-muted-foreground">Cunningham (2016) 63% reach</div>
                </div>
                <div className="rounded-xl bg-background/80 border border-border p-2.5">
                    <div className="text-xs uppercase text-muted-foreground">Overlapping BFH</div>
                    <div className="text-base font-bold text-foreground">{pheno.overlappingBfhHours} h/day</div>
                    <div className="text-xs text-muted-foreground">of {pheno.receptivityWindowHours}h stigma receptivity</div>
                </div>
                <div className="rounded-xl bg-background/80 border border-border p-2.5">
                    <div className="text-xs uppercase text-muted-foreground">Effective Pollination (EPP)</div>
                    <div className="text-base font-bold text-amber-600">{pheno.effectivePollinationPeriodDays} days</div>
                    <div className="text-xs text-muted-foreground">GDD +{pheno.dailyGdd} °C·d/day</div>
                </div>
            </div>
        </section>
    );
};

export default FlightMapView;
