import { Fragment, startTransition, useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  X,
  MapPin,
  Trash2,
  Save,
  Loader2,
  Plus,
  Layers,
  FileDown,
  MessageSquare,
  Send,
  GitBranch,
  Flower2,
  Plane,
  Activity,
  Sparkles,
  Compass,
  Copy,
  AlertTriangle,
  Mountain,
  RefreshCw,
  ShieldAlert,
  Cpu,
  CheckCircle2,
  Navigation,
} from "lucide-react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Polygon,
  Circle,
  Polyline,
  Popup,
  Tooltip,
  useMapEvents,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import {
  DEMO_MAKUENI_ORCHARD_POLYGON,
  computeOptimalEntranceBearing,
  optimizeForagePatternPlacement,
  type ExclusionPolygonInput,
  type ExclusionZoneType,
  type ForageOptimizationResult,
  type NeighborApiaryInput,
  type OptimizedHivePad,
  type SatelliteCellInput,
} from "@/lib/foragePlacementOptimizer";
import {
  fetchSiteMicroclimateAndTopography,
  type SiteMicroclimateSnapshot,
} from "@/lib/site-microclimate-topography";
import {
  fetchSatellitePolygonGrid,
  type SatelliteLayerMode,
  type SatellitePolygonGridResponse,
  type TemporalWindowKey,
} from "@/services/satelliteGridService";
import {
  SatelliteGridMapOverlay,
  SatelliteLayerControlBar,
} from "@/components/beeyield/SatelliteHeatmapLayerPanel";
import {
  fetchLiveIoTColonyHealth,
  type IoTColonyHealthSummary,
} from "@/lib/iot-colony-health-sync";
import { beeyieldService } from "@/services/beeyieldService";
import {
  MobileFieldDropCompassModal,
  type FieldDropAvailableHive,
  type FieldDropPadTarget,
} from "@/components/beeyield/MobileFieldDropCompassModal";
import {
  cachePlacementPlanOffline,
  loadPendingHiveDrops,
  subscribeToFieldDropUpdates,
} from "@/services/fieldDropOfflineService";
import { saveSharedPollinationContext } from "@/lib/pollinationPhenologyAndReports";
import { getScientificCrop } from "@/lib/pollinationScience";
import {
  getLinkedBloomPhenology,
  subscribeBloomPollinationSync,
} from "@/lib/bloom-pollination-bridge";
import { loadFlightObservations } from "@/lib/flightAnomalyEngine";
import {
  DEFAULT_MOA_FILTERS,
  coerceMoaFilters,
  haversineMeters,
  normalizeCropLabel,
  resolveCropRadius,
  withinDateRange,
  type MoaFilters,
} from "@/lib/pollination";

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const hiveIcon = L.divIcon({
  className: "",
  html: `<div style="background:hsl(43,74%,49%);border:2px solid white;width:20px;height:20px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:700;font-size:10px;">H</div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const commentIcon = L.divIcon({
  className: "",
  html: `<div style="background:hsl(217,91%,60%);border:2px solid white;width:18px;height:18px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:700;font-size:10px;">C</div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const bloomIcon = L.divIcon({
  className: "",
  html: `<div style="background:hsl(142,71%,45%);border:2px solid white;width:18px;height:18px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:700;font-size:10px;">B</div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const flightIcon = L.divIcon({
  className: "",
  html: `<div style="background:hsl(262,83%,58%);border:2px solid white;width:18px;height:18px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:700;font-size:10px;">F</div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const exclusionVertexIcon = L.divIcon({
  className: "",
  html: `<div style="background:#dc2626;border:2px solid white;width:12px;height:12px;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.35);"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6],
});

const EXCLUSION_ZONE_LABELS: Record<ExclusionZoneType, string> = {
  water: "Water / Wetland",
  steep_slope: "Steep Slope",
  frost_pocket: "Frost Pocket",
  spray_buffer: "Spray Buffer",
};

interface Props {
  embedded?: boolean;
  isOpen: boolean;
  onClose: () => void;
  readOnly?: boolean;
  initialRunId?: string;
  initialVersionId?: string;
}

type LatLng = { lat: number; lng: number };
type Mode = "field" | "hive" | "exclusion" | "comment";

type SiteLayout = {
  crop: string;
  framesPerHive: number;
  flight_radius_m: number;
  field: LatLng[] | [number, number][];
  hives: LatLng[] | [number, number][];
  stats?: { acres: number; framesPerAcre: number; coveragePct: number };
  saved_at?: string;
};

type AnchoredComment = {
  id: string;
  run_id: string;
  parent_id: string | null;
  author_name: string;
  body: string;
  anchor_type: string;
  anchor_lat: number | null;
  anchor_lng: number | null;
  anchor_step: number | null;
  created_at: string;
};

type VersionRow = {
  id: string;
  version_label: string;
  created_at: string;
  site_layout: SiteLayout | null;
  moa_filters: unknown | null;
};

type BloomObservation = {
  id: string;
  crop: string;
  region: string;
  observed_on: string;
  intensity: number;
  bloom_start: string | null;
  peak_bloom: string | null;
  bloom_end: string | null;
  zone_label: string | null;
  anchor_lat: number | null;
  anchor_lng: number | null;
  run_id: string | null;
  version_id: string | null;
};

type FlightLog = {
  id: string;
  hive_label: string;
  observed_at: string;
  bees_per_minute: number;
  pollen_loads: number;
  flight_distance_m: number | null;
  flight_bearing_deg: number | null;
  flight_path: Array<{ lat: number; lng: number }> | null;
  hive_lat: number | null;
  hive_lng: number | null;
  storage_level_pct: number | null;
  nutrition_score: number | null;
  florage_source: string | null;
  florage_indicator: string | null;
  foraging_zone: string | null;
  run_id: string | null;
  version_id: string | null;
};

type FocusPoint = {
  kind: "hive" | "comment" | "bloom" | "flight";
  label: string;
  point: LatLng;
};

function ClickHandler({ onClick }: { onClick: (latlng: LatLng) => void }) {
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);
  useMapEvents({
    click(event) {
      onClickRef.current({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function MapInvalidator({ trigger }: { trigger: number }) {
  const map = useMap();
  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 0);
  }, [trigger, map]);
  return null;
}

function FitBounds({ points, triggerKey }: { points: LatLng[]; triggerKey: number }) {
  const map = useMap();
  const pointsRef = useRef(points);
  useEffect(() => {
    pointsRef.current = points;
  }, [points]);
  const lastFittedKeyRef = useRef<number>(-1);
  useEffect(() => {
    if (triggerKey === lastFittedKeyRef.current) return;
    lastFittedKeyRef.current = triggerKey;
    const pts = pointsRef.current;
    if (pts.length === 0) return;
    const rafId = window.requestAnimationFrame(() => {
      const bounds = L.latLngBounds(pts.map((point) => [point.lat, point.lng] as [number, number]));
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], animate: false });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [triggerKey, map]);
  return null;
}

function polygonAreaM2(points: LatLng[]): number {
  if (points.length < 3) return 0;
  const R = 6378137;
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = (points[i].lng * Math.PI) / 180;
    const yi = (points[i].lat * Math.PI) / 180;
    const xj = (points[j].lng * Math.PI) / 180;
    const yj = (points[j].lat * Math.PI) / 180;
    area += (xj - xi) * (2 + Math.sin(yi) + Math.sin(yj));
  }
  return Math.abs((area * R * R) / 2);
}

function coercePoint(value: unknown): LatLng | null {
  if (!value) return null;
  if (Array.isArray(value) && value.length >= 2) {
    return { lat: Number(value[0]), lng: Number(value[1]) };
  }
  if (typeof value === "object" && value !== null) {
    const raw = value as { lat?: unknown; lng?: unknown };
    if (typeof raw.lat === "number" && typeof raw.lng === "number") {
      return { lat: raw.lat, lng: raw.lng };
    }
  }
  return null;
}

function coercePoints(values: SiteLayout["field"] | SiteLayout["hives"] | null | undefined): LatLng[] {
  if (!Array.isArray(values)) return [];
  return values.map(coercePoint).filter(Boolean) as LatLng[];
}

export default function HivePlacementMap({ isOpen, onClose, embedded = false,
  readOnly = false,
  initialRunId,
  initialVersionId,
}: Props) {
  const deviceId = useDeviceId();
  const [field, setField] = useState<LatLng[]>([]);
  const [hives, setHives] = useState<LatLng[]>([]);
  const [mode, setMode] = useState<Mode>("field");
  const [cropKey, setCropKey] = useState<string>("Mango");
  const [framesPerHive, setFramesPerHive] = useState(8);
  const [windKmh, setWindKmh] = useState(12);
  const [windFromDeg, setWindFromDeg] = useState(90);
  const [ambientTempC, setAmbientTempC] = useState(29);
  const [competingFloraPct, setCompetingFloraPct] = useState(20);
  const [aiPlacement, setAiPlacement] = useState<ForageOptimizationResult | null>(null);
  const [tile, setTile] = useState<"sat" | "street">("sat");
  const [savedRunId, setSavedRunId] = useState<string>(initialRunId || "");
  const [savedRuns, setSavedRuns] = useState<{ id: string; crop: string; created_at: string }[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<string>(initialVersionId || "current");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [comments, setComments] = useState<AnchoredComment[]>([]);
  const [draftAnchor, setDraftAnchor] = useState<LatLng | null>(null);
  const [draftAuthor, setDraftAuthor] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [blooms, setBlooms] = useState<BloomObservation[]>([]);
  const [flights, setFlights] = useState<FlightLog[]>([]);
  const [focus, setFocus] = useState<FocusPoint | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [moaFilters, setMoaFilters] = useState<MoaFilters>(DEFAULT_MOA_FILTERS("Almonds"));

  // PRD-10 (BV-GEO-v4.0) live Copernicus DEM topography, Sentinel-2 grid, exclusion zones, IoT & Field-Drop state
  const [siteMicroclimate, setSiteMicroclimate] = useState<SiteMicroclimateSnapshot | null>(null);
  const [loadingMicroclimate, setLoadingMicroclimate] = useState(false);
  const [satelliteGrid, setSatelliteGrid] = useState<SatellitePolygonGridResponse | null>(null);
  const [loadingSatellite, setLoadingSatellite] = useState(false);
  const [satLayerMode, setSatLayerMode] = useState<SatelliteLayerMode>("ndvi");
  const [satWindow, setSatWindow] = useState<TemporalWindowKey>("latest");
  const [exclusionPolygons, setExclusionPolygons] = useState<ExclusionPolygonInput[]>([]);
  const [draftExclusion, setDraftExclusion] = useState<LatLng[]>([]);
  const [draftExclusionType, setDraftExclusionType] = useState<ExclusionZoneType>("water");
  const [neighborApiaries, setNeighborApiaries] = useState<NeighborApiaryInput[]>([]);
  const [availableHives, setAvailableHives] = useState<FieldDropAvailableHive[]>([]);
  const [iotHealth, setIotHealth] = useState<IoTColonyHealthSummary | null>(null);
  const [activeDropPad, setActiveDropPad] = useState<FieldDropPadTarget | null>(null);
  const [pendingDropCount, setPendingDropCount] = useState<number>(() => loadPendingHiveDrops().length);

  const mapWrapRef = useRef<HTMLDivElement>(null);
  const exportWrapRef = useRef<HTMLDivElement>(null);
  const hydratingFiltersRef = useRef(false);
  const fieldRef = useRef<LatLng[]>(field);
  fieldRef.current = field;
  const modeRef = useRef<Mode>(mode);
  const readOnlyRef = useRef(readOnly);
  useEffect(() => {
    modeRef.current = mode;
    readOnlyRef.current = readOnly;
  }, [mode, readOnly]);
  const defaultCenter: [number, number] = [-2.4, 37.95];
  const radius = resolveCropRadius(cropKey);

  useEffect(() => {
    if (initialRunId) setSavedRunId(initialRunId);
  }, [initialRunId]);

  useEffect(() => {
    if (initialVersionId) setSelectedVersion(initialVersionId);
  }, [initialVersionId]);

  useEffect(() => {
    setPendingDropCount(loadPendingHiveDrops().length);
    return subscribeToFieldDropUpdates((count) => {
      setPendingDropCount(count);
    });
  }, []);

  useEffect(() => {
    if ((!isOpen && !embedded) || readOnly) return;
    let cancelled = false;
    const loadApiaryAndHiveContext = async () => {
      try {
        const [apiaries, userHives] = await Promise.all([
          beeyieldService.getApiaries().catch(() => []),
          beeyieldService.getHives().catch(() => []),
        ]);
        if (cancelled) return;
        const mappedNeighbors: NeighborApiaryInput[] = (apiaries || [])
          .filter(
            (a) =>
              typeof a.latitude === "number" &&
              Number.isFinite(a.latitude) &&
              typeof a.longitude === "number" &&
              Number.isFinite(a.longitude),
          )
          .map((a) => ({
            id: a.id,
            name: a.name || "Apiary",
            lat: a.latitude as number,
            lng: a.longitude as number,
            hiveCount: Math.max(0, Number(a.hive_count ?? a.expected_hives ?? 0)),
          }));
        setNeighborApiaries(mappedNeighbors);

        const mappedHives: FieldDropAvailableHive[] = (userHives || []).map((h) => ({
          id: h.id,
          label: h.hive_type
            ? `${h.hive_code} (${h.hive_type})`
            : h.hive_code || h.id.slice(0, 8),
        }));
        setAvailableHives(mappedHives);
      } catch {
        if (!cancelled) {
          setNeighborApiaries([]);
          setAvailableHives([]);
        }
      }
    };
    void loadApiaryAndHiveContext();
    return () => {
      cancelled = true;
    };
  }, [isOpen, embedded, readOnly]);

  useEffect(() => {
    if ((!isOpen && !embedded) || readOnly) return;
    let cancelled = false;
    const loadIoT = async () => {
      const summary = await fetchLiveIoTColonyHealth(framesPerHive);
      if (!cancelled) {
        setIotHealth(summary);
      }
    };
    void loadIoT();
    return () => {
      cancelled = true;
    };
  }, [isOpen, embedded, readOnly, framesPerHive]);

  const fieldCentroid = useMemo<LatLng | null>(() => {
    if (field.length < 3) return null;
    const lat = field.reduce((sum, pt) => sum + pt.lat, 0) / field.length;
    const lng = field.reduce((sum, pt) => sum + pt.lng, 0) / field.length;
    return { lat, lng };
  }, [field]);

  const fieldPolygonSignature = useMemo(
    () =>
      field.length >= 3
        ? field.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|")
        : "",
    [field],
  );

  const refreshSiteMicroclimate = useCallback(
    async (targetCentroid?: LatLng | null) => {
      const center = targetCentroid ?? fieldCentroid;
      if (!center) {
        setSiteMicroclimate(null);
        return;
      }
      setLoadingMicroclimate(true);
      try {
        const snap = await fetchSiteMicroclimateAndTopography(center.lat, center.lng);
        setSiteMicroclimate(snap);
      } catch {
        toast.error("Unable to refresh Copernicus DEM topography & VPD.");
      } finally {
        setLoadingMicroclimate(false);
      }
    },
    [fieldCentroid],
  );

  useEffect(() => {
    if (!fieldCentroid) {
      setSiteMicroclimate(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingMicroclimate(true);
      try {
        const snap = await fetchSiteMicroclimateAndTopography(
          fieldCentroid.lat,
          fieldCentroid.lng,
        );
        if (!cancelled) setSiteMicroclimate(snap);
      } catch {
        // Retain prior snapshot or null on transient failure
      } finally {
        if (!cancelled) setLoadingMicroclimate(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fieldCentroid]);

  useEffect(() => {
    if (!fieldPolygonSignature) {
      setSatelliteGrid(null);
      return;
    }
    let cancelled = false;
    const polygonSnapshot = fieldRef.current;
    const timer = setTimeout(async () => {
      setLoadingSatellite(true);
      try {
        const grid = await fetchSatellitePolygonGrid({ polygon: polygonSnapshot });
        if (!cancelled) setSatelliteGrid(grid);
      } catch {
        // fetchSatellitePolygonGrid returns honest offline_unavailable response on failure
      } finally {
        if (!cancelled) setLoadingSatellite(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fieldPolygonSignature]);

  const handleRefreshSatellite = useCallback(async () => {
    if (field.length < 3) {
      toast.info("Draw at least 3 field corners first to fetch Sentinel-2 imagery.");
      return;
    }
    setLoadingSatellite(true);
    try {
      const grid = await fetchSatellitePolygonGrid({
        polygon: field,
        forceRefresh: true,
      });
      setSatelliteGrid(grid);
    } finally {
      setLoadingSatellite(false);
    }
  }, [field]);

  const realSatelliteCells = useMemo<SatelliteCellInput[]>(() => {
    if (!satelliteGrid || !Array.isArray(satelliteGrid.cells)) return [];
    return satelliteGrid.cells
      .filter(
        (cell) =>
          (typeof cell.ndvi === "number" && Number.isFinite(cell.ndvi)) ||
          (typeof cell.evi === "number" && Number.isFinite(cell.evi)) ||
          (typeof cell.bloom_probability === "number" &&
            Number.isFinite(cell.bloom_probability)),
      )
      .map((cell) => ({
        lat: cell.lat,
        lng: cell.lng,
        ndvi: cell.ndvi,
        evi: cell.evi,
        ndmi: cell.ndmi,
        bloomProbability: cell.bloom_probability,
      }));
  }, [satelliteGrid]);

  const activeExclusionPolygons = useMemo<ExclusionPolygonInput[]>(() => {
    if (draftExclusion.length < 3) return exclusionPolygons;
    return [
      ...exclusionPolygons,
      {
        id: "draft-exclusion-zone",
        type: draftExclusionType,
        label: `${EXCLUSION_ZONE_LABELS[draftExclusionType]} (draft)`,
        points: draftExclusion,
      },
    ];
  }, [exclusionPolygons, draftExclusion, draftExclusionType]);

  const commitDraftExclusion = useCallback(() => {
    if (draftExclusion.length < 3) {
      toast.error("Click at least 3 points on the map to finish an exclusion polygon.");
      return;
    }
    const label = EXCLUSION_ZONE_LABELS[draftExclusionType];
    setExclusionPolygons((prev) => [
      ...prev,
      {
        id: `excl-${Date.now()}`,
        type: draftExclusionType,
        label,
        points: draftExclusion,
      },
    ]);
    setDraftExclusion([]);
    toast.success(`Added ${label} exclusion zone — re-run CEBA AI to mask pads.`);
  }, [draftExclusion, draftExclusionType]);

  const removeExclusionPolygon = useCallback((id?: string, idx?: number) => {
    setExclusionPolygons((prev) =>
      prev.filter((zone, index) => (id ? zone.id !== id : index !== idx)),
    );
  }, []);

  const clearExclusionZones = useCallback(() => {
    setExclusionPolygons([]);
    setDraftExclusion([]);
  }, []);

  const openFieldDropForPad = useCallback((pad: OptimizedHivePad) => {
    setActiveDropPad({
      id: `Pad-${pad.id}`,
      lat: pad.lat,
      lng: pad.lng,
      hivesAllocated: pad.hivesAllocated,
      entranceBearingDeg: pad.entranceBearingDeg,
      entranceCompass: pad.entranceCompass,
      rationale: pad.rationale,
    });
  }, []);

  const openFieldDropForManualHive = useCallback(
    (hive: LatLng, index: number) => {
      const bearingDeg = computeOptimalEntranceBearing(
        windFromDeg,
        siteMicroclimate?.topography,
      );
      const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
      const compass = dirs[Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8];
      setActiveDropPad({
        id: `Hive-${index + 1}`,
        lat: hive.lat,
        lng: hive.lng,
        hivesAllocated: 1,
        entranceBearingDeg: bearingDeg,
        entranceCompass: compass,
        rationale: "Manual GPS hive placement target",
      });
    },
    [windFromDeg, siteMicroclimate],
  );

  const stats = useMemo(() => {
    const areaM2 = polygonAreaM2(field);
    const acres = areaM2 / 4046.86;
    const framesTotal = hives.length * framesPerHive;
    const framesPerAcre = acres > 0 ? framesTotal / acres : 0;
    const grossCoverage = hives.length * Math.PI * radius * radius;
    const coveragePct = areaM2 > 0 ? Math.min(100, (Math.min(areaM2, grossCoverage) / areaM2) * 100) : 0;
    return { areaM2, acres, framesTotal, framesPerAcre, coveragePct, grossCoverage };
  }, [field, hives, framesPerHive, radius]);

  const loadRuns = useCallback(async () => {
    if (readOnly) return;
    const { data } = await supabase
      .from("harvest_runs")
      .select("id, crop, created_at")
      .eq("device_id", deviceId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (data) setSavedRuns(data);
  }, [deviceId, readOnly]);

  const applyLayout = useCallback((layout: SiteLayout | null | undefined) => {
    if (!layout) {
      setField([]);
      setHives([]);
      setFitTrigger((n) => n + 1);
      return;
    }
    setField(coercePoints(layout.field));
    setHives(coercePoints(layout.hives));
    setFitTrigger((n) => n + 1);
    if (layout.crop) setCropKey(normalizeCropLabel(layout.crop));
    if (layout.framesPerHive) setFramesPerHive(layout.framesPerHive);
  }, []);

  const loadRunContext = useCallback(async (runId: string, versionId: string) => {
    const [{ data: runRow }, { data: versionRows }, { data: commentRows }, { data: bloomRows }, { data: flightRows }] = await Promise.all([
      supabase.from("harvest_runs").select("site_layout,crop,moa_filters").eq("id", runId).maybeSingle(),
      supabase.from("harvest_run_versions").select("id,version_label,created_at,site_layout,moa_filters").eq("run_id", runId).order("created_at", { ascending: false }),
      supabase.from("harvest_run_comments").select("*").eq("run_id", runId).order("created_at", { ascending: true }),
      supabase.from("bloom_observations").select("*").eq("run_id", runId).order("observed_on", { ascending: false }).limit(100),
      supabase.from("bee_flight_logs").select("*").eq("run_id", runId).order("observed_at", { ascending: false }).limit(200),
    ]);

    const versionsTyped = (versionRows || []) as VersionRow[];
    setVersions(versionsTyped);
    setComments((commentRows || []) as AnchoredComment[]);

    let resolvedBlooms = (bloomRows || []) as unknown as BloomObservation[];
    let resolvedFlights = (flightRows || []) as unknown as FlightLog[];
    // Also surface real observations logged on this device/account when not explicitly bound to run_id
    if (resolvedBlooms.length === 0 && deviceId) {
      const { data: deviceBlooms } = await supabase
        .from("bloom_observations")
        .select("*")
        .eq("device_id", deviceId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (deviceBlooms && deviceBlooms.length > 0) {
        resolvedBlooms = deviceBlooms as unknown as BloomObservation[];
      }
    }
    if (resolvedBlooms.length === 0) {
      const linked = getLinkedBloomPhenology();
      if (linked) {
        resolvedBlooms = [
          {
            id: `linked-bloom-${linked.updatedAt}`,
            crop: linked.cropName,
            region: linked.region,
            observed_on: linked.observedOn,
            intensity: linked.intensity,
            bloom_start: linked.bloomStart ?? null,
            peak_bloom: linked.peakBloom ?? null,
            bloom_end: linked.bloomEnd ?? null,
            zone_label: linked.zoneLabel ?? null,
            anchor_lat: linked.anchorLat ?? null,
            anchor_lng: linked.anchorLng ?? null,
            run_id: runId,
            version_id: null,
          },
        ];
      }
    }
    if (resolvedFlights.length === 0 && deviceId) {
      const mergedFlights = await loadFlightObservations(deviceId, 200);
      if (mergedFlights.length > 0) {
        resolvedFlights = mergedFlights.map((item) => ({
          id: item.id,
          hive_label: item.hive_label,
          observed_at: item.observed_at,
          bees_per_minute: item.bees_per_minute,
          pollen_loads: item.pollen_loads,
          flight_distance_m: item.flight_distance_m ?? null,
          flight_bearing_deg: item.flight_bearing_deg ?? null,
          flight_path: null,
          hive_lat: item.hive_lat ?? null,
          hive_lng: item.hive_lng ?? null,
          florage_source: item.florage_source ?? null,
          florage_indicator: null,
          foraging_zone: item.foraging_zone ?? null,
          storage_level_pct: null,
          nutrition_score: null,
          run_id: runId,
          version_id: null,
        }));
      }
    }
    setBlooms(resolvedBlooms);
    setFlights(resolvedFlights);

    const activeVersion = versionId === "current" ? null : versionsTyped.find((row) => row.id === versionId) || null;
    applyLayout((activeVersion?.site_layout || runRow?.site_layout) as SiteLayout | null);

    const cropFallback = normalizeCropLabel(
      (activeVersion?.site_layout as SiteLayout | null)?.crop || runRow?.crop || cropKey,
    );
    hydratingFiltersRef.current = true;
    setMoaFilters(coerceMoaFilters(activeVersion?.moa_filters ?? runRow?.moa_filters, cropFallback));
    setTimeout(() => {
      hydratingFiltersRef.current = false;
    }, 0);
    setFocus(null);
  }, [applyLayout, cropKey, deviceId]);

  useEffect(() => { if (isOpen) loadRuns(); }, [isOpen, loadRuns]);

  // Load real device-scoped bloom & flight logs (Supabase + local Bloom/Flight records) even before selecting a run
  const loadDeviceFieldRecords = useCallback(async () => {
    if (!deviceId) return;
    const [{ data: deviceBlooms }, mergedFlights] = await Promise.all([
      supabase.from("bloom_observations").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(100),
      loadFlightObservations(deviceId, 200),
    ]);
    let nextBlooms = (deviceBlooms || []) as unknown as BloomObservation[];
    if (nextBlooms.length === 0) {
      const linked = getLinkedBloomPhenology();
      if (linked) {
        nextBlooms = [
          {
            id: `linked-bloom-${linked.updatedAt}`,
            crop: linked.cropName,
            region: linked.region,
            observed_on: linked.observedOn,
            intensity: linked.intensity,
            bloom_start: linked.bloomStart ?? null,
            peak_bloom: linked.peakBloom ?? null,
            bloom_end: linked.bloomEnd ?? null,
            zone_label: linked.zoneLabel ?? null,
            anchor_lat: linked.anchorLat ?? null,
            anchor_lng: linked.anchorLng ?? null,
            run_id: null,
            version_id: null,
          },
        ];
      }
    }
    const nextFlights: FlightLog[] = mergedFlights.map((item) => ({
      id: item.id,
      hive_label: item.hive_label,
      observed_at: item.observed_at,
      bees_per_minute: item.bees_per_minute,
      pollen_loads: item.pollen_loads,
      flight_distance_m: item.flight_distance_m ?? null,
      flight_bearing_deg: item.flight_bearing_deg ?? null,
      flight_path: null,
      hive_lat: item.hive_lat ?? null,
      hive_lng: item.hive_lng ?? null,
      florage_source: item.florage_source ?? null,
      florage_indicator: null,
      foraging_zone: item.foraging_zone ?? null,
      storage_level_pct: null,
      nutrition_score: null,
      run_id: null,
      version_id: null,
    }));
    setBlooms(nextBlooms);
    setFlights(nextFlights);
  }, [deviceId]);

  useEffect(() => {
    if (!isOpen || savedRunId || !deviceId) return;
    void loadDeviceFieldRecords();
  }, [isOpen, savedRunId, deviceId, loadDeviceFieldRecords]);

  useEffect(() => {
    if (!isOpen) return;
    return subscribeBloomPollinationSync(() => {
      if (savedRunId) {
        void loadRunContext(savedRunId, selectedVersion);
      } else {
        void loadDeviceFieldRecords();
      }
    });
  }, [isOpen, savedRunId, selectedVersion, loadRunContext, loadDeviceFieldRecords]);

  useEffect(() => {
    if (!isOpen || !savedRunId) return;
    loadRunContext(savedRunId, selectedVersion);
  }, [isOpen, savedRunId, selectedVersion, loadRunContext]);

  useEffect(() => {
    if (!savedRunId || readOnly || hydratingFiltersRef.current) return;
    const timeout = setTimeout(async () => {
      const payload = { moa_filters: moaFilters };
      if (selectedVersion === "current") {
        await supabase.from("harvest_runs").update(payload).eq("id", savedRunId);
      } else {
        await supabase.from("harvest_run_versions").update(payload).eq("id", selectedVersion);
      }
    }, 400);
    return () => clearTimeout(timeout);
  }, [savedRunId, selectedVersion, moaFilters, readOnly]);

  const handleClick = useCallback((point: LatLng) => {
    const activeMode = modeRef.current;
    if (readOnlyRef.current && activeMode !== "comment") return;
    startTransition(() => {
      if (activeMode === "field") setField((prev) => [...prev, point]);
      else if (activeMode === "hive") setHives((prev) => [...prev, point]);
      else if (activeMode === "exclusion") setDraftExclusion((prev) => [...prev, point]);
      else if (activeMode === "comment") setDraftAnchor(point);
    });
  }, []);

  const reset = () => {
    setField([]);
    setHives([]);
    setExclusionPolygons([]);
    setDraftExclusion([]);
    setAiPlacement(null);
    setFocus(null);
    setFitTrigger((n) => n + 1);
  };

  const persistToRun = async (asVersion: boolean) => {
    if (!savedRunId) {
      toast.error("Pick a saved harvest run to attach this layout to");
      return;
    }

    setSaving(true);
    const payload: SiteLayout = {
      crop: cropKey,
      framesPerHive,
      flight_radius_m: radius,
      field,
      hives,
      stats: { acres: stats.acres, framesPerAcre: stats.framesPerAcre, coveragePct: stats.coveragePct },
      saved_at: new Date().toISOString(),
    };

    if (asVersion) {
      const nextN = versions.length + 1;
      const { error } = await supabase.from("harvest_run_versions").insert({
        run_id: savedRunId,
        version_label: `layout-v${nextN}`,
        site_layout: payload,
        moa_filters: moaFilters,
      });
      setSaving(false);
      if (error) {
        toast.error("Failed to save version");
        return;
      }
      toast.success(`Saved layout-v${nextN} to harvest run`);
      loadRunContext(savedRunId, "current");
    } else {
      const { error } = await supabase.from("harvest_runs").update({
        site_layout: payload,
        moa_filters: moaFilters,
      }).eq("id", savedRunId);
      setSaving(false);
      if (error) {
        toast.error("Failed to save layout");
        return;
      }
      toast.success("Site layout saved to harvest run");
    }
  };

  const exportMapPDF = async () => {
    if (!exportWrapRef.current) return;
    setExporting(true);
    try {
      const canvas = await html2canvas(exportWrapRef.current, { useCORS: true, allowTaint: true, scale: 1.4, logging: false });
      const img = canvas.toDataURL("image/jpeg", 0.92);
      const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 28;

      doc.setFillColor(245, 158, 11);
      doc.rect(0, 0, pageW, 56, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      doc.text("BeeYield MOA Map Export", margin, 30);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      const versionLabel = selectedVersion === "current"
        ? "current"
        : versions.find((version) => version.id === selectedVersion)?.version_label || "current";
      doc.text(`${new Date().toLocaleString()} · Version: ${versionLabel} · Crop: ${cropKey} · Radius: ${radius} m`, margin, 46);

      const imgW = pageW - margin * 2;
      const imgH = (canvas.height / canvas.width) * imgW;
      const targetH = Math.min(imgH, pageH - 56 - margin - 70);
      const targetW = (canvas.width / canvas.height) * targetH;
      doc.addImage(img, "JPEG", (pageW - targetW) / 2, 66, targetW, targetH);

      const footerY = 66 + targetH + 16;
      doc.setTextColor(30, 30, 30);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Coverage summary", margin, footerY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(`Field area: ${stats.acres.toFixed(2)} ac (${stats.areaM2.toFixed(0)} m²)`, margin, footerY + 16);
      doc.text(`Hives: ${hives.length} · Frames/hive: ${framesPerHive} · Frames/acre: ${stats.framesPerAcre.toFixed(2)}`, margin, footerY + 30);
      doc.text(`Coverage: ${stats.coveragePct.toFixed(1)}% · Bloom records: ${filteredBlooms.length} · Flight records: ${filteredFlights.length}`, margin, footerY + 44);
      doc.text(`MOA filters: ${moaFilters.crop} · ${moaFilters.dateFrom || "open"} to ${moaFilters.dateTo || "open"}`, margin, footerY + 58);

      doc.save(`beeyield-moa-map-${cropKey.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}.pdf`);
      toast.success("Map PDF exported");
    } catch (error) {
      console.error(error);
      toast.error("Failed to export map PDF");
    } finally {
      setExporting(false);
    }
  };

  const postComment = async () => {
    if (!savedRunId) {
      toast.error("Open a saved harvest run to comment");
      return;
    }
    if (!draftBody.trim()) {
      toast.error("Write a comment first");
      return;
    }
    setPosting(true);
    const insert = {
      run_id: savedRunId,
      parent_id: replyTo,
      author_name: draftAuthor.trim() || "Partner",
      body: draftBody.trim(),
      anchor_type: draftAnchor ? "map" : "general",
      anchor_lat: draftAnchor?.lat ?? null,
      anchor_lng: draftAnchor?.lng ?? null,
      anchor_step: null,
    };
    const { data, error } = await supabase.from("harvest_run_comments").insert(insert).select("*").single();
    setPosting(false);
    if (error || !data) {
      toast.error("Failed to post comment");
      return;
    }
    setComments((prev) => [...prev, data as AnchoredComment]);
    setDraftBody("");
    setDraftAnchor(null);
    setReplyTo(null);
    toast.success(replyTo ? "Reply posted" : "Comment posted");
  };

  const activeBlooms = useMemo(() => {
    return blooms.filter((row) => (selectedVersion === "current" ? !row.version_id : row.version_id === selectedVersion || !row.version_id));
  }, [blooms, selectedVersion]);

  const activeFlights = useMemo(() => {
    return flights.filter((row) => (selectedVersion === "current" ? !row.version_id : row.version_id === selectedVersion || !row.version_id));
  }, [flights, selectedVersion]);

  const locationMatches = useCallback((point: LatLng | null, target: LatLng | null) => {
    if (!point || !target) return true;
    return haversineMeters(point, target) <= Math.max(250, radius * 0.75);
  }, [radius]);

  const filteredBlooms = useMemo(() => {
    const focusPoint = focus?.point || null;
    const rawCropFilter = (moaFilters.crop ?? "").trim();
    const targetCrop = rawCropFilter ? normalizeCropLabel(rawCropFilter).toLowerCase() : "";
    return activeBlooms.filter((row) => {
      const rowCrop = normalizeCropLabel(row.crop || "").toLowerCase();
      const cropMatch = !targetCrop || rowCrop.includes(targetCrop) || targetCrop.includes(rowCrop);
      const dateStr = row.observed_on ? `${row.observed_on}T00:00:00` : row.bloom_start ? `${row.bloom_start}T00:00:00` : "";
      const dateMatch = !dateStr || withinDateRange(dateStr, moaFilters.dateFrom, moaFilters.dateTo);
      const anchor = row.anchor_lat != null && row.anchor_lng != null ? { lat: row.anchor_lat, lng: row.anchor_lng } : null;
      return cropMatch && dateMatch && locationMatches(focusPoint, anchor);
    });
  }, [activeBlooms, moaFilters, focus, locationMatches]);

  const filteredFlights = useMemo(() => {
    const focusPoint = focus?.point || null;
    return activeFlights.filter((row) => {
      const dateMatch = withinDateRange(row.observed_at, moaFilters.dateFrom, moaFilters.dateTo);
      const anchor = row.hive_lat != null && row.hive_lng != null ? { lat: row.hive_lat, lng: row.hive_lng } : null;
      return dateMatch && locationMatches(focusPoint, anchor);
    });
  }, [activeFlights, moaFilters, focus, locationMatches]);

  const threaded = useMemo(() => {
    const byParent: Record<string, AnchoredComment[]> = {};
    comments.forEach((comment) => {
      const key = comment.parent_id || "root";
      (byParent[key] = byParent[key] || []).push(comment);
    });
    return byParent;
  }, [comments]);

  const combinedFitPoints = useMemo(() => {
    const bloomPoints = filteredBlooms
      .map((row) => (row.anchor_lat != null && row.anchor_lng != null ? { lat: row.anchor_lat, lng: row.anchor_lng } : null))
      .filter(Boolean) as LatLng[];
    const flightPoints = filteredFlights
      .map((row) => (row.hive_lat != null && row.hive_lng != null ? { lat: row.hive_lat, lng: row.hive_lng } : null))
      .filter(Boolean) as LatLng[];
    const commentPoints = comments
      .map((comment) => (comment.anchor_lat != null && comment.anchor_lng != null ? { lat: comment.anchor_lat, lng: comment.anchor_lng } : null))
      .filter(Boolean) as LatLng[];
    return [...field, ...hives, ...bloomPoints, ...flightPoints, ...commentPoints];
  }, [field, hives, filteredBlooms, filteredFlights, comments]);

  const runCebaPlacement = useCallback(
    (targetPolygon: LatLng[], targetCrop: string) => {
      if (targetPolygon.length < 3) {
        toast.error("Draw at least 3 field corners first (or click Load Makueni Demo Orchard).");
        return;
      }
      const targetSignature = targetPolygon
        .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
        .join("|");
      const matchesLoadedField = targetSignature === fieldPolygonSignature;

      const res = optimizeForagePatternPlacement({
        fieldPolygon: targetPolygon,
        cropName: targetCrop,
        framesPerHive,
        windKmh,
        windFromDeg,
        ambientTempC,
        competingFloraPct,
        topography: matchesLoadedField ? (siteMicroclimate?.topography ?? null) : null,
        vpdKpa: matchesLoadedField ? siteMicroclimate?.vpdKpa : undefined,
        satelliteCells:
          matchesLoadedField && realSatelliteCells.length > 0
            ? realSatelliteCells
            : undefined,
        neighborApiaries,
        exclusionPolygons: activeExclusionPolygons,
        hiveUnits: iotHealth?.hasConnectedIoT ? iotHealth.hiveUnits : undefined,
        bloomHotspots: filteredBlooms
          .filter((b) => b.anchor_lat != null && b.anchor_lng != null)
          .map((b) => ({
            lat: b.anchor_lat as number,
            lng: b.anchor_lng as number,
            intensity: b.intensity,
          })),
        flightLogs: filteredFlights
          .filter((f) => f.hive_lat != null && f.hive_lng != null)
          .map((f) => ({
            lat: f.hive_lat as number,
            lng: f.hive_lng as number,
            bearingDeg: f.flight_bearing_deg,
            distanceM: f.flight_distance_m,
            beesPerMinute: f.bees_per_minute,
            pollenLoads: f.pollen_loads,
          })),
      });
      if (!res) return;
      setAiPlacement(res);
      setHives(res.pads.map((p) => ({ lat: p.lat, lng: p.lng })));
      setFitTrigger((n) => n + 1);
      cachePlacementPlanOffline({
        id: savedRunId ? `run-${savedRunId}` : `plan-${res.crop.id}-${Date.now()}`,
        name: `${res.crop.name} Tactical Plan (${res.hectares.toFixed(1)} ha)`,
        cropName: res.crop.name,
        totalHives: res.recommendedTotalHives,
        pads: res.pads.map((p) => ({
          id: `Pad-${p.id}`,
          lat: p.lat,
          lng: p.lng,
          hivesAllocated: p.hivesAllocated,
          entranceBearingDeg: p.entranceBearingDeg,
          entranceCompass: p.entranceCompass,
          rationale: p.rationale,
        })),
        metadata: {
          meanFieldSaturationPct: res.meanFieldSaturationPct,
          coldSpotPct: res.coldSpotPct,
          effectiveDecayLambdaM: res.effectiveDecayLambdaM,
          carryingCapacityStatus: res.carryingCapacity.status,
          topographyApplied: res.topographyApplied,
          satelliteWeightingApplied: res.satelliteWeightingApplied,
          iotSynced: res.iotSynced,
        },
      });
      saveSharedPollinationContext({
        cropId: res.crop.id,
        hectares: Math.max(0.5, Math.round(res.hectares * 10) / 10),
        hives: res.recommendedTotalHives,
        framesPerHive,
        ambientTempC,
        windKmh,
        windFromDeg,
        competingFloraPressure: competingFloraPct / 100,
        forageFlightRadiusM: res.effectiveDecayLambdaM,
        placementMeanSatPct: res.meanFieldSaturationPct,
        placementColdSpotPct: res.coldSpotPct,
        placementPadCount: res.pads.length,
        placementEntranceBearingDeg: res.pads[0]?.entranceBearingDeg ?? null,
        precisePlacement: {
          source: "ceba_ai_optimizer",
          updatedAtIso: new Date().toISOString(),
          cropId: res.crop.id,
          cropName: res.crop.name,
          hectares: Math.max(0.5, Number(res.hectares.toFixed(2))),
          acres: Number(res.acres.toFixed(2)),
          totalHives: res.recommendedTotalHives,
          framesPerHive,
          fieldPolygon: targetPolygon,
          pads: res.pads.map((p) => ({
            id: p.id,
            lat: p.lat,
            lng: p.lng,
            hivesAllocated: p.hivesAllocated,
            entranceBearingDeg: p.entranceBearingDeg,
            entranceCompass: p.entranceCompass,
            localSaturationPct: p.localSaturationPct,
            rationale: p.rationale,
          })),
          meanFieldSaturationPct: res.meanFieldSaturationPct,
          coldSpotPct: res.coldSpotPct,
          effectiveDecayLambdaM: res.effectiveDecayLambdaM,
          windKmh,
          windFromDeg,
          ambientTempC,
          competingFloraPct,
        },
      });
      toast.success(
        `CEBA AI placed ${res.pads.length} pads (${res.recommendedTotalHives} hives) — cached offline & synced live (${res.meanFieldSaturationPct}% saturation).`
      );
    },
    [
      framesPerHive,
      windKmh,
      windFromDeg,
      ambientTempC,
      competingFloraPct,
      filteredBlooms,
      filteredFlights,
      fieldPolygonSignature,
      siteMicroclimate,
      realSatelliteCells,
      neighborApiaries,
      activeExclusionPolygons,
      iotHealth,
      savedRunId,
    ]
  );

  const syncCurrentPlacementToSuite = useCallback(() => {
    if (field.length < 3 || hives.length === 0) {
      toast.error("Draw a field polygon (≥3 points) and place at least 1 hive pad first.");
      return;
    }
    if (aiPlacement && aiPlacement.pads.length === hives.length) {
      saveSharedPollinationContext({
        cropId: aiPlacement.crop.id,
        hectares: Math.max(0.5, Math.round(aiPlacement.hectares * 10) / 10),
        hives: aiPlacement.recommendedTotalHives,
        framesPerHive,
        ambientTempC,
        windKmh,
        windFromDeg,
        competingFloraPressure: competingFloraPct / 100,
        forageFlightRadiusM: aiPlacement.effectiveDecayLambdaM,
        placementMeanSatPct: aiPlacement.meanFieldSaturationPct,
        placementColdSpotPct: aiPlacement.coldSpotPct,
        placementPadCount: aiPlacement.pads.length,
        placementEntranceBearingDeg: aiPlacement.pads[0]?.entranceBearingDeg ?? null,
        precisePlacement: {
          source: "ceba_ai_optimizer",
          updatedAtIso: new Date().toISOString(),
          cropId: aiPlacement.crop.id,
          cropName: aiPlacement.crop.name,
          hectares: Math.max(0.5, Number(aiPlacement.hectares.toFixed(2))),
          acres: Number(aiPlacement.acres.toFixed(2)),
          totalHives: aiPlacement.recommendedTotalHives,
          framesPerHive,
          fieldPolygon: field,
          pads: aiPlacement.pads.map((p) => ({
            id: p.id,
            lat: p.lat,
            lng: p.lng,
            hivesAllocated: p.hivesAllocated,
            entranceBearingDeg: p.entranceBearingDeg,
            entranceCompass: p.entranceCompass,
            localSaturationPct: p.localSaturationPct,
            rationale: p.rationale,
          })),
          meanFieldSaturationPct: aiPlacement.meanFieldSaturationPct,
          coldSpotPct: aiPlacement.coldSpotPct,
          effectiveDecayLambdaM: aiPlacement.effectiveDecayLambdaM,
          windKmh,
          windFromDeg,
          ambientTempC,
          competingFloraPct,
        },
      });
      toast.success("Synced AI GPS placement to Pollination Planning, Calcs & Precision Builds.");
      return;
    }

    const sciCrop = getScientificCrop(cropKey);
    const areaM2 = polygonAreaM2(field);
    const hectares = Math.max(0.4, Number((areaM2 / 10_000).toFixed(2)));
    const acres = Number((areaM2 / 4046.8564).toFixed(2));
    const entranceBearingDeg = computeOptimalEntranceBearing(
      windFromDeg,
      siteMicroclimate?.topography,
    );
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const entranceCompass = dirs[Math.round((((entranceBearingDeg % 360) + 360) % 360) / 45) % 8];
    const approxSatPct = Math.max(35, Math.min(98, Math.round(stats.coveragePct || 75)));
    const coldSpotPct = Math.max(0, Math.round(100 - approxSatPct));

    saveSharedPollinationContext({
      cropId: sciCrop.id,
      hectares,
      hives: hives.length,
      framesPerHive,
      ambientTempC,
      windKmh,
      windFromDeg,
      competingFloraPressure: competingFloraPct / 100,
      forageFlightRadiusM: sciCrop.decayLambdaM,
      placementMeanSatPct: approxSatPct,
      placementColdSpotPct: coldSpotPct,
      placementPadCount: hives.length,
      placementEntranceBearingDeg: entranceBearingDeg,
      precisePlacement: {
        source: "manual_gps_map",
        updatedAtIso: new Date().toISOString(),
        cropId: sciCrop.id,
        cropName: sciCrop.name,
        hectares,
        acres,
        totalHives: hives.length,
        framesPerHive,
        fieldPolygon: field,
        pads: hives.map((pt, idx) => ({
          id: idx + 1,
          lat: pt.lat,
          lng: pt.lng,
          hivesAllocated: 1,
          entranceBearingDeg,
          entranceCompass,
          localSaturationPct: approxSatPct,
          rationale: "Manual GPS hive drop",
        })),
        meanFieldSaturationPct: approxSatPct,
        coldSpotPct,
        effectiveDecayLambdaM: sciCrop.decayLambdaM,
        windKmh,
        windFromDeg,
        ambientTempC,
        competingFloraPct,
      },
    });
    toast.success(`Synced ${hives.length} manual GPS hive drops (${acres.toFixed(1)} ac) to Planning, Calcs & Precision Builds.`);
  }, [field, hives, aiPlacement, cropKey, framesPerHive, ambientTempC, windKmh, windFromDeg, competingFloraPct, stats.coveragePct, siteMicroclimate]);

  const loadMakueniDemo = useCallback(() => {
    setCropKey("Mango");
    setField(DEMO_MAKUENI_ORCHARD_POLYGON);
    setFitTrigger((n) => n + 1);
    runCebaPlacement(DEMO_MAKUENI_ORCHARD_POLYGON, "Mango");
  }, [runCebaPlacement]);

  const copyGpsPadPlan = useCallback(() => {
    if (!aiPlacement) return;
    const lines = [
      `CEBA AI Precision Hive Placement Plan — ${aiPlacement.crop.name} (${aiPlacement.hectares} ha)`,
      aiPlacement.scientificSummary,
      "",
      ...aiPlacement.pads.map(
        (p) =>
          `Pad #${p.id}: (${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}) | ${p.hivesAllocated} hives | Entrance: ${p.entranceBearingDeg}° ${p.entranceCompass} | ${p.rationale}`
      ),
    ];
    void navigator.clipboard?.writeText(lines.join("\n"));
    toast.success("Copied GPS pad coordinates & entrance bearings to clipboard");
  }, [aiPlacement]);

  if (!isOpen && !embedded) return null;

  return (
    <div className={embedded ? "w-full space-y-6" : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"}>
      <div className={embedded ? "w-full space-y-6" : "max-w-7xl mx-auto p-6"}>
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <MapPin className="w-7 h-7 text-honey" />
            <div>
              <h1 className="font-sans text-2xl font-bold text-honey">
                Precision Hive Placement Map {readOnly && <span className="text-xs text-muted-foreground ml-2">(read-only)</span>}
              </h1>
              <p className="text-xs text-muted-foreground">
                Map, bloom phenology, bee-flight data, and coverage panels stay synced per saved run version.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={syncCurrentPlacementToSuite}
              disabled={field.length < 3 || hives.length === 0}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              title="Push exact GPS polygon and hive pads to Pollination Planning, Pollination Calcs, and Precision Builds"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Sync to Planning, Calcs &amp; Precision Build
            </button>
            {!embedded && (
              <button onClick={onClose} className="w-9 h-9 rounded-lg border border-border hover:border-primary/50 flex items-center justify-center text-muted-foreground hover:text-foreground" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 mb-3 flex-wrap p-3 rounded-xl border border-border bg-muted/20">
          {!readOnly && (
            <>
              <button onClick={() => setMode("field")} className={`px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${mode === "field" ? "border-honey bg-honey/15 text-honey" : "border-border text-muted-foreground hover:text-foreground"}`}>
                <Plus className="w-3.5 h-3.5" /> Add field corner
              </button>
              <button onClick={() => setMode("hive")} className={`px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${mode === "hive" ? "border-honey bg-honey/15 text-honey" : "border-border text-muted-foreground hover:text-foreground"}`}>
                <MapPin className="w-3.5 h-3.5" /> Drop hive
              </button>
              <button onClick={() => setMode("exclusion")} className={`px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${mode === "exclusion" ? "border-rose-600 bg-rose-600/15 text-rose-600 dark:text-rose-400" : "border-border text-muted-foreground hover:text-foreground"}`}>
                <ShieldAlert className="w-3.5 h-3.5" /> Exclusion zone
                {exclusionPolygons.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600/20 text-[10px] font-bold">
                    {exclusionPolygons.length}
                  </span>
                )}
              </button>
            </>
          )}
          <button onClick={() => setMode("comment")} className={`px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${mode === "comment" ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            <MessageSquare className="w-3.5 h-3.5" /> Pin comment
          </button>
          <span className="mx-1 h-6 border-l border-border" />
          <select value={cropKey} onChange={(event) => { const nextCrop = normalizeCropLabel(event.target.value); setCropKey(nextCrop); setMoaFilters((prev) => ({ ...prev, crop: nextCrop })); }} disabled={readOnly} className="bg-background border border-border rounded-lg px-2 h-9 text-xs disabled:opacity-50">
            {["Almonds", "Apples", "Blueberries", "Avocado", "Sunflower", "Coffee", "Macadamia", "Mango", "Sidr"].map((crop) => <option key={crop}>{crop}</option>)}
          </select>
          <label className="text-xs text-muted-foreground flex items-center gap-1.5">
            Frames/hive
            <input type="number" min={1} max={30} value={framesPerHive} onChange={(event) => setFramesPerHive(Math.max(1, +event.target.value || 1))} disabled={readOnly} className="w-16 bg-background border border-border rounded-lg px-2 h-9 text-xs disabled:opacity-50" />
          </label>
          <button onClick={() => setTile((current) => (current === "sat" ? "street" : "sat"))} className="px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-border text-muted-foreground hover:text-foreground">
            <Layers className="w-3.5 h-3.5" /> {tile === "sat" ? "Satellite" : "Street"}
          </button>
          {!readOnly && (
            <button onClick={reset} className="px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-border text-muted-foreground hover:text-destructive">
              <Trash2 className="w-3.5 h-3.5" /> Reset
            </button>
          )}
          <span className="mx-1 h-6 border-l border-border" />
          {!readOnly && (
            <select value={savedRunId} onChange={(event) => { setSavedRunId(event.target.value); setSelectedVersion("current"); }} className="bg-background border border-border rounded-lg px-2 h-9 text-xs max-w-[220px]">
              <option value="">Attach to harvest run...</option>
              {savedRuns.map((run) => <option key={run.id} value={run.id}>{run.crop} · {new Date(run.created_at).toLocaleDateString()}</option>)}
            </select>
          )}
          {savedRunId && (
            <select value={selectedVersion} onChange={(event) => setSelectedVersion(event.target.value)} className="bg-background border border-border rounded-lg px-2 h-9 text-xs max-w-[220px]">
              <option value="current">current layout</option>
              {versions.map((version) => <option key={version.id} value={version.id}>{version.version_label} · {new Date(version.created_at).toLocaleDateString()}</option>)}
            </select>
          )}
          {!readOnly && (
            <>
              <button onClick={() => persistToRun(false)} disabled={saving || !savedRunId} className="px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-honey/40 bg-honey/10 text-honey hover:bg-honey/20 disabled:opacity-50">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save layout
              </button>
              <button onClick={() => persistToRun(true)} disabled={saving || !savedRunId} className="px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-honey/40 text-honey hover:bg-honey/10 disabled:opacity-50">
                <GitBranch className="w-3.5 h-3.5" /> Save as new version
              </button>
            </>
          )}
          <button onClick={exportMapPDF} disabled={exporting} className="px-3 h-9 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-primary/40 text-primary hover:bg-primary/10 disabled:opacity-50">
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />} Export Map PDF
          </button>
        </div>

        {/* Exclusion Polygon Hazard Drawing Sub-bar */}
        {!readOnly && (mode === "exclusion" || draftExclusion.length > 0 || exclusionPolygons.length > 0) && (
          <div className="mb-3 p-3 rounded-xl border border-rose-500/35 bg-rose-500/5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                <ShieldAlert className="w-3.5 h-3.5" />
                Hazard Exclusion Polygons
              </span>
              <select
                value={draftExclusionType}
                onChange={(e) => setDraftExclusionType(e.target.value as ExclusionZoneType)}
                className="h-7 rounded-md border border-rose-500/30 bg-background px-2 text-xs"
                aria-label="Exclusion hazard type"
              >
                <option value="water">Water / Wetland</option>
                <option value="steep_slope">Steep Slope</option>
                <option value="frost_pocket">Frost Pocket</option>
                <option value="spray_buffer">Spray Buffer</option>
              </select>
              <span className="text-muted-foreground">
                {mode === "exclusion"
                  ? `Click map to sketch corners (${draftExclusion.length} placed)`
                  : `${exclusionPolygons.length} saved zone(s)`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {draftExclusion.length >= 3 && (
                <button
                  type="button"
                  onClick={commitDraftExclusion}
                  className="px-2.5 h-7 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  Finish Zone ({draftExclusion.length} pts)
                </button>
              )}
              {draftExclusion.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftExclusion([])}
                  className="px-2.5 h-7 rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
                >
                  Cancel Draft
                </button>
              )}
              {exclusionPolygons.map((zone, idx) => (
                <span
                  key={zone.id ?? `excl-chip-${idx}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[11px] font-medium"
                >
                  {zone.label || EXCLUSION_ZONE_LABELS[zone.type]}
                  <button
                    type="button"
                    onClick={() => removeExclusionPolygon(zone.id, idx)}
                    aria-label={`Remove ${zone.label || zone.type} exclusion zone`}
                    className="hover:text-rose-900 dark:hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {(exclusionPolygons.length > 0 || draftExclusion.length > 0) && (
                <button
                  type="button"
                  onClick={clearExclusionZones}
                  className="px-2 h-7 rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-medium"
                >
                  Clear Zones
                </button>
              )}
            </div>
          </div>
        )}

        {/* CEBA AI Forage-Pattern Auto-Placement Controls */}
        {!readOnly && (
          <div className="mb-3 p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold text-foreground">
                  CEBA AI Forage-Pattern Hive Placement Optimizer (v4.0)
                </span>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  Anisotropic wind/odor-plume + Copernicus DEM + Sentinel-2 + 3 km carrying capacity
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshSiteMicroclimate()}
                  disabled={loadingMicroclimate || field.length < 3}
                  className="px-2.5 h-8 rounded-lg border border-border bg-background text-xs font-medium text-foreground hover:border-emerald-500 disabled:opacity-45 inline-flex items-center gap-1.5"
                  title="Refresh live Copernicus 90m DEM elevation, slope, landform, and VPD at field centroid"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingMicroclimate ? "animate-spin" : ""}`} />
                  Refresh DEM
                </button>
                <button
                  type="button"
                  onClick={loadMakueniDemo}
                  className="px-3 h-8 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:border-emerald-500"
                >
                  Load Makueni Demo Orchard
                </button>
                <button
                  type="button"
                  onClick={() => runCebaPlacement(field, cropKey)}
                  className="px-3.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Run CEBA AI Placement
                </button>
              </div>
            </div>

            {/* Live Copernicus DEM Topography & Microclimate Ribbon */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-border/70 bg-background/70 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                <Mountain className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {loadingMicroclimate ? (
                  <span>Fetching Copernicus 90m DEM &amp; atmospheric VPD...</span>
                ) : siteMicroclimate ? (
                  <>
                    <span className="font-semibold text-foreground">
                      {siteMicroclimate.topography.elevationM} m
                    </span>
                    <span>· Slope {siteMicroclimate.topography.slopePct}% ({siteMicroclimate.topography.aspectCardinal})</span>
                    <span>· {siteMicroclimate.topography.landformLabel}</span>
                    <span>· VPD <strong className="text-foreground">{siteMicroclimate.vpdKpa.toFixed(2)} kPa</strong></span>
                  </>
                ) : (
                  <span>Draw ≥3 field corners to load live Copernicus 90m DEM topography &amp; VPD.</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                <span>
                  {iotHealth?.hasConnectedIoT
                    ? `IoT Live: ${iotHealth.connectedDeviceCount} sensor(s)`
                    : "IoT: None connected"}
                </span>
                <span>·</span>
                <span>{neighborApiaries.length} apiary site(s) indexed</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Wind: {windKmh} km/h</span>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={windKmh}
                  onChange={(e) => setWindKmh(+e.target.value)}
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Wind FROM: {windFromDeg}°</span>
                <select
                  value={windFromDeg}
                  onChange={(e) => setWindFromDeg(+e.target.value)}
                  className="w-full h-7 rounded border border-border bg-background px-2 text-xs"
                >
                  <option value={0}>N (0°)</option>
                  <option value={45}>NE (45°)</option>
                  <option value={90}>E (90°)</option>
                  <option value={135}>SE (135°)</option>
                  <option value={180}>S (180°)</option>
                  <option value={225}>SW (225°)</option>
                  <option value={270}>W (270°)</option>
                  <option value={315}>NW (315°)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Temp: {ambientTempC}°C</span>
                <input
                  type="range"
                  min={12}
                  max={42}
                  value={ambientTempC}
                  onChange={(e) => setAmbientTempC(+e.target.value)}
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Competing Weeds: {competingFloraPct}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={competingFloraPct}
                  onChange={(e) => setCompetingFloraPct(+e.target.value)}
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3">
          <Stat label="Field corners" value={`${field.length}`} />
          <Stat label="Field area" value={`${stats.acres.toFixed(2)} ac`} highlight />
          <Stat label="Hives placed" value={`${hives.length}`} />
          <Stat label="Frames / acre" value={`${stats.framesPerAcre.toFixed(1)}`} highlight />
          <Stat label="Coverage" value={`${stats.coveragePct.toFixed(0)}%`} highlight />
        </div>

        <div ref={exportWrapRef} className="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
          <div className="xl:col-span-3">
            {(!readOnly || field.length >= 3) && (
              <SatelliteLayerControlBar
                grid={satelliteGrid}
                loading={loadingSatellite}
                layerMode={satLayerMode}
                onLayerModeChange={setSatLayerMode}
                selectedWindow={satWindow}
                onWindowChange={setSatWindow}
                onRefresh={() => {
                  void handleRefreshSatellite();
                }}
                className="mb-3"
              />
            )}
            <div ref={mapWrapRef} className="rounded-xl overflow-hidden border border-border" style={{ height: 560 }}>
              <MapContainer preferCanvas center={defaultCenter} zoom={13} style={{ height: "100%", width: "100%" }}>
                <MapInvalidator trigger={isOpen ? 1 : 0} />
                <FitBounds points={combinedFitPoints} triggerKey={fitTrigger} />
                {tile === "sat" ? (
                  <TileLayer
                    attribution='Tiles © Esri'
                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                    crossOrigin
                    updateWhenZooming={false}
                    updateWhenIdle={true}
                    keepBuffer={2}
                  />
                ) : (
                  <TileLayer
                    attribution='© OpenStreetMap contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{y}/{x}.png"
                    crossOrigin
                    updateWhenZooming={false}
                    updateWhenIdle={true}
                    keepBuffer={2}
                  />
                )}
                <ClickHandler onClick={handleClick} />

                {field.length >= 3 && (
                  <Polygon positions={field.map((point) => [point.lat, point.lng] as [number, number])} pathOptions={{ color: "hsl(43,74%,49%)", fillColor: "hsl(43,74%,49%)", fillOpacity: 0.18, weight: 2 }} />
                )}
                <SatelliteGridMapOverlay
                  grid={satelliteGrid}
                  layerMode={satLayerMode}
                  selectedWindow={satWindow}
                />
                {exclusionPolygons.map((zone, idx) =>
                  zone.points.length >= 3 ? (
                    <Polygon
                      key={zone.id ?? `excl-poly-${idx}`}
                      positions={zone.points.map((pt) => [pt.lat, pt.lng] as [number, number])}
                      pathOptions={{
                        color: "#dc2626",
                        fillColor: "#dc2626",
                        fillOpacity: 0.22,
                        weight: 2,
                        dashArray: "6 5",
                      }}
                    >
                      <Tooltip sticky direction="top">
                        <span className="text-[11px] font-semibold text-rose-700">
                          Exclusion: {zone.label || EXCLUSION_ZONE_LABELS[zone.type]}
                        </span>
                      </Tooltip>
                    </Polygon>
                  ) : null,
                )}
                {draftExclusion.length >= 3 && (
                  <Polygon
                    positions={draftExclusion.map((pt) => [pt.lat, pt.lng] as [number, number])}
                    pathOptions={{
                      color: "#dc2626",
                      fillColor: "#dc2626",
                      fillOpacity: 0.14,
                      weight: 2,
                      dashArray: "5 5",
                    }}
                  />
                )}
                {draftExclusion.length === 2 && (
                  <Polyline
                    positions={draftExclusion.map((pt) => [pt.lat, pt.lng] as [number, number])}
                    pathOptions={{ color: "#dc2626", weight: 2, dashArray: "5 5" }}
                  />
                )}
                {draftExclusion.map((pt, idx) => (
                  <Marker
                    key={`draft-excl-pt-${idx}`}
                    position={[pt.lat, pt.lng]}
                    icon={exclusionVertexIcon}
                  />
                ))}
                {hives.map((hive, index) => {
                  const matchedPad =
                    aiPlacement && aiPlacement.pads.length === hives.length
                      ? aiPlacement.pads[index]
                      : null;
                  return (
                    <Fragment key={`hive-wrap-${index}`}>
                      <Marker
                        position={[hive.lat, hive.lng]}
                        icon={hiveIcon}
                        eventHandlers={{ click: () => setFocus({ kind: "hive", label: matchedPad ? `Pad #${matchedPad.id}` : `Hive ${index + 1}`, point: hive }) }}
                      >
                        <Popup>
                          <div className="min-w-[180px] space-y-1.5 text-xs">
                            <div className="font-bold text-slate-900">
                              {matchedPad
                                ? `Pad #${matchedPad.id} (${matchedPad.hivesAllocated} hives)`
                                : `Hive Drop #${index + 1}`}
                            </div>
                            <div className="font-mono text-[11px] text-slate-600">
                              {hive.lat.toFixed(5)}, {hive.lng.toFixed(5)}
                            </div>
                            {matchedPad && (
                              <div className="text-[11px] text-slate-700">
                                Entrance:{" "}
                                <strong>
                                  {matchedPad.entranceBearingDeg}° {matchedPad.entranceCompass}
                                </strong>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                matchedPad
                                  ? openFieldDropForPad(matchedPad)
                                  : openFieldDropForManualHive(hive, index)
                              }
                              className="mt-1 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              Field Drop / Compass
                            </button>
                          </div>
                        </Popup>
                      </Marker>
                      <Circle
                        center={[hive.lat, hive.lng]}
                        radius={aiPlacement ? aiPlacement.effectiveDecayLambdaM : radius}
                        pathOptions={{ color: aiPlacement ? "#10b981" : "hsl(43,74%,49%)", fillColor: aiPlacement ? "#10b981" : "hsl(43,74%,49%)", fillOpacity: 0.08, weight: 1.5, dashArray: "4 4" }}
                      />
                    </Fragment>
                  );
                })}
                {aiPlacement?.corridors.map((c) => (
                  <Polyline
                    key={`corridor-${c.padId}`}
                    positions={[
                      [c.from.lat, c.from.lng],
                      [c.to.lat, c.to.lng],
                    ]}
                    pathOptions={{ color: "#10b981", weight: 3, opacity: 0.9 }}
                  />
                ))}
                {comments.filter((comment) => comment.anchor_lat != null && comment.anchor_lng != null).map((comment) => (
                  <Marker
                    key={`comment-${comment.id}`}
                    position={[comment.anchor_lat as number, comment.anchor_lng as number]}
                    icon={commentIcon}
                    eventHandlers={{ click: () => setFocus({ kind: "comment", label: comment.author_name, point: { lat: comment.anchor_lat as number, lng: comment.anchor_lng as number } }) }}
                  />
                ))}
                {filteredBlooms.slice(0, 25).map((row) => row.anchor_lat != null && row.anchor_lng != null ? (
                  <Marker
                    key={`bloom-${row.id}`}
                    position={[row.anchor_lat, row.anchor_lng]}
                    icon={bloomIcon}
                    eventHandlers={{ click: () => setFocus({ kind: "bloom", label: row.zone_label || row.crop, point: { lat: row.anchor_lat as number, lng: row.anchor_lng as number } }) }}
                  />
                ) : null)}
                {filteredFlights.slice(0, 25).map((row) => (
                  row.hive_lat != null && row.hive_lng != null ? (
                    <Marker
                      key={`flight-${row.id}`}
                      position={[row.hive_lat, row.hive_lng]}
                      icon={flightIcon}
                      eventHandlers={{ click: () => setFocus({ kind: "flight", label: row.hive_label, point: { lat: row.hive_lat as number, lng: row.hive_lng as number } }) }}
                    />
                  ) : null
                ))}
                {filteredFlights.map((row) => Array.isArray(row.flight_path) && row.flight_path.length >= 2 ? (
                  <Polyline
                    key={`path-${row.id}`}
                    positions={row.flight_path.map((point) => [point.lat, point.lng] as [number, number])}
                    pathOptions={{ color: "hsl(262,83%,58%)", weight: 2, opacity: 0.75 }}
                  />
                ) : null)}
                {draftAnchor && <Marker position={[draftAnchor.lat, draftAnchor.lng]} icon={commentIcon} />}
              </MapContainer>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {aiPlacement
                ? aiPlacement.scientificSummary
                : "Click the map to add field corners, drop hives, or pin comments."}
            </p>

            {aiPlacement && (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                      <Compass className="w-4 h-4 text-emerald-600" />
                      CEBA AI GPS Hive-Pad Deployment Plan ({aiPlacement.pads.length} pads · {aiPlacement.recommendedTotalHives} hives)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Mean saturation: <strong>{aiPlacement.meanFieldSaturationPct}%</strong> · Cold spots: <strong>{aiPlacement.coldSpotPct}%</strong> · Projected yield lift: <strong>+{aiPlacement.yieldProof.yieldLiftPct}%</strong> (95% CI +{aiPlacement.yieldProof.yieldLiftLowPct}%–+{aiPlacement.yieldProof.yieldLiftHighPct}%) · ROI: <strong>{aiPlacement.yieldProof.netRoiRatio}×</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingDropCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                        <Navigation className="w-3 h-3" />
                        {pendingDropCount} offline drop{pendingDropCount === 1 ? "" : "s"} pending sync
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={copyGpsPadPlan}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:border-emerald-500"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy GPS Plan
                    </button>
                  </div>
                </div>

                {/* v4 Tactical Placement Telemetry Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {/* 1. Carrying Capacity Status */}
                  <div
                    className={`rounded-lg border p-2.5 text-xs ${
                      aiPlacement.carryingCapacity.status === "overstocked"
                        ? "border-rose-500/40 bg-rose-500/10"
                        : aiPlacement.carryingCapacity.status === "caution"
                          ? "border-amber-500/40 bg-amber-500/10"
                          : "border-emerald-500/30 bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[11px] text-muted-foreground font-medium">
                        Carrying Capacity (3 km)
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          aiPlacement.carryingCapacity.status === "overstocked"
                            ? "bg-rose-600 text-white"
                            : aiPlacement.carryingCapacity.status === "caution"
                              ? "bg-amber-500 text-slate-950"
                              : "bg-emerald-600 text-white"
                        }`}
                      >
                        {aiPlacement.carryingCapacity.status}
                      </span>
                    </div>
                    <div className="font-semibold text-foreground">
                      {aiPlacement.carryingCapacity.hivesPerForageHa} hives/ha · {aiPlacement.carryingCapacity.totalLocalHives} local
                    </div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {aiPlacement.carryingCapacity.nearbyApiaryCount} neighbor apiary/apiaries within 3 km
                    </div>
                  </div>

                  {/* 2. Topography Applied */}
                  <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[11px] text-muted-foreground font-medium inline-flex items-center gap-1">
                        <Mountain className="w-3 h-3 text-emerald-600" />
                        Topography Applied
                      </span>
                      <span
                        className={`text-[10px] font-semibold ${
                          aiPlacement.topographyApplied
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {aiPlacement.topographyApplied ? "DEM Active" : "Baseline"}
                      </span>
                    </div>
                    {aiPlacement.topographyApplied && siteMicroclimate?.topography ? (
                      <>
                        <div className="font-semibold text-foreground">
                          {siteMicroclimate.topography.elevationM} m · {siteMicroclimate.topography.slopePct}% slope
                        </div>
                        <div className="text-[10.5px] text-muted-foreground truncate">
                          {siteMicroclimate.topography.landformLabel} · VPD {siteMicroclimate.vpdKpa.toFixed(2)} kPa
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold text-foreground">Flat Baseline</div>
                        <div className="text-[10.5px] text-muted-foreground">
                          Click Refresh DEM &amp; re-run
                        </div>
                      </>
                    )}
                  </div>

                  {/* 3. Excluded Hazard Zones */}
                  <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[11px] text-muted-foreground font-medium inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3 text-rose-600" />
                        Excluded Hazard Zones
                      </span>
                      <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                        {activeExclusionPolygons.length} zone{activeExclusionPolygons.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="font-semibold text-foreground">
                      {aiPlacement.excludedCandidatesCount} candidate{aiPlacement.excludedCandidatesCount === 1 ? "" : "s"} masked
                    </div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {aiPlacement.satelliteWeightingApplied
                        ? "Sentinel-2 vigor weighted"
                        : "Zero synthetic satellite bias"}
                    </div>
                  </div>

                  {/* 4. IoT Colony Assignment (Strict No-IoT Honesty) */}
                  <div
                    className={`rounded-lg border p-2.5 text-xs ${
                      aiPlacement.iotSynced
                        ? "border-emerald-500/35 bg-emerald-500/5"
                        : "border-border bg-muted/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[11px] text-muted-foreground font-medium inline-flex items-center gap-1">
                        <Cpu className="w-3 h-3 text-emerald-600" />
                        IoT Colony Assignment
                      </span>
                      {aiPlacement.iotSynced && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>
                    {aiPlacement.iotSynced ? (
                      <>
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Grade-A IoT Assigned
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {aiPlacement.pads.reduce(
                            (sum, p) => sum + (p.assignedHives?.length ?? 0),
                            0,
                          )}{" "}
                          assigned · {aiPlacement.holdHivesCount} withheld (Hold)
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold text-foreground">
                          No IoT Connected — Generic Pad Sizing
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">
                          Connect hive sensors to assign specific colonies
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {aiPlacement.carryingCapacity.warning && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
                      aiPlacement.carryingCapacity.status === "overstocked"
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{aiPlacement.carryingCapacity.warning}</span>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border text-xs text-muted-foreground">
                        <th className="py-1.5 pr-3">Pad</th>
                        <th className="py-1.5 pr-3">GPS Coordinates</th>
                        <th className="py-1.5 pr-3">Hives</th>
                        <th className="py-1.5 pr-3">Entrance</th>
                        <th className="py-1.5 pr-3">Forage-Pattern Rationale</th>
                        <th className="py-1.5 text-right">Field Drop</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aiPlacement.pads.map((pad) => (
                        <tr key={pad.id} className="border-b border-border/50 last:border-none">
                          <td className="py-2 pr-3 font-bold text-emerald-600">#{pad.id}</td>
                          <td className="py-2 pr-3 font-mono text-foreground whitespace-nowrap">
                            {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}
                          </td>
                          <td className="py-2 pr-3 font-bold">{pad.hivesAllocated}</td>
                          <td className="py-2 pr-3 font-mono whitespace-nowrap">
                            {pad.entranceBearingDeg}° {pad.entranceCompass}
                          </td>
                          <td className="py-2 pr-3 text-muted-foreground">
                            <div>{pad.rationale}</div>
                            {pad.assignedHives && pad.assignedHives.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {pad.assignedHives.map((h) => (
                                  <span
                                    key={h.hiveId}
                                    className="inline-flex items-center rounded bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                                  >
                                    {h.hiveName} · {h.grade} ({h.beeFrames}f)
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openFieldDropForPad(pad)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
                              title={`Open GPS walk-to-pad & compass alignment for Pad #${pad.id}`}
                            >
                              <Compass className="w-3.5 h-3.5" />
                              Field Drop / Compass
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-2 space-y-4">
            <section className="p-4 rounded-xl border border-border bg-card">
              <h3 className="font-sans text-sm font-bold text-foreground mb-3">MOA filters</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-3">
                <Field label="Crop">
                  <input value={moaFilters.crop} onChange={(event) => setMoaFilters((prev) => ({ ...prev, crop: event.target.value }))} className={inputCls} />
                </Field>
                <Field label="Date from">
                  <input type="date" value={moaFilters.dateFrom} onChange={(event) => setMoaFilters((prev) => ({ ...prev, dateFrom: event.target.value }))} className={inputCls} />
                </Field>
                <Field label="Date to">
                  <input type="date" value={moaFilters.dateTo} onChange={(event) => setMoaFilters((prev) => ({ ...prev, dateTo: event.target.value }))} className={inputCls} />
                </Field>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Toggle label="Coverage" checked={moaFilters.showCoverage} onChange={(checked) => setMoaFilters((prev) => ({ ...prev, showCoverage: checked }))} />
                  <Toggle label="Bloom" checked={moaFilters.showBloom} onChange={(checked) => setMoaFilters((prev) => ({ ...prev, showBloom: checked }))} />
                  <Toggle label="Flight" checked={moaFilters.showFlight} onChange={(checked) => setMoaFilters((prev) => ({ ...prev, showFlight: checked }))} />
                  <Toggle label="Comments" checked={moaFilters.showComments} onChange={(checked) => setMoaFilters((prev) => ({ ...prev, showComments: checked }))} />
                </div>
              </div>
            </section>

            {focus && (
              <section className="p-4 rounded-xl border border-primary/30 bg-primary/5">
                <div className="text-xs text-primary font-semibold mb-1">Map focus</div>
                <div className="text-sm text-foreground">{focus.kind} · {focus.label}</div>
                <div className="text-xs text-muted-foreground font-mono">{focus.point.lat.toFixed(5)}, {focus.point.lng.toFixed(5)}</div>
              </section>
            )}

            {moaFilters.showCoverage && (
              <Panel icon={<Activity className="w-4 h-4 text-honey" />} title="Coverage panel">
                <Line label="Crop" value={cropKey} />
                <Line label="Radius" value={`${radius} m`} />
                <Line label="Coverage" value={`${stats.coveragePct.toFixed(1)}%`} />
                <Line label="Bloom records" value={`${filteredBlooms.length}`} />
                <Line label="Flight records" value={`${filteredFlights.length}`} />
              </Panel>
            )}

            {moaFilters.showBloom && (
              <Panel icon={<Flower2 className="w-4 h-4 text-honey" />} title="Bloom panel">
                {filteredBlooms.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {blooms.length === 0
                        ? "No bloom observations logged yet. Save a real field observation in Bloom Phenology to map floral peaks here."
                        : `No bloom observations match the active crop, date range, or map focus (${blooms.length} logged).`}
                    </p>
                    {blooms.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoaFilters((prev) => ({ ...prev, crop: "", dateFrom: "", dateTo: "" }));
                          setFocus(null);
                        }}
                        className="text-xs font-medium text-honey hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredBlooms.slice(0, 6).map((row) => (
                    <div key={row.id} className="p-3 rounded-lg border border-border bg-muted/20">
                      <div className="text-sm font-semibold text-foreground">{row.zone_label || row.crop}</div>
                      <div className="text-xs text-muted-foreground">{row.observed_on} · intensity {row.intensity}%</div>
                      <div className="text-xs text-muted-foreground">start {row.bloom_start || "—"} · peak {row.peak_bloom || "—"} · end {row.bloom_end || "—"}</div>
                    </div>
                  ))
                )}
              </Panel>
            )}

            {moaFilters.showFlight && (
              <Panel icon={<Plane className="w-4 h-4 text-honey" />} title="Bee-flight panel">
                {filteredFlights.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {flights.length === 0
                        ? "No bee-flight logs recorded yet. Log a flight count in Bee Flight Tracker or connect an IoT sensor to map flight corridors."
                        : `No flight logs match the active date range or map focus (${flights.length} logged).`}
                    </p>
                    {flights.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoaFilters((prev) => ({ ...prev, dateFrom: "", dateTo: "" }));
                          setFocus(null);
                        }}
                        className="text-xs font-medium text-honey hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredFlights.slice(0, 6).map((row) => (
                    <div key={row.id} className="p-3 rounded-lg border border-border bg-muted/20">
                      <div className="text-sm font-semibold text-foreground">{row.hive_label} · {row.bees_per_minute}/min</div>
                      <div className="text-xs text-muted-foreground">{new Date(row.observed_at).toLocaleString()} · {row.florage_source || "—"} · {row.foraging_zone || "unknown"} zone</div>
                      <div className="text-xs text-muted-foreground">distance {row.flight_distance_m ?? "—"} m · storage {row.storage_level_pct ?? "—"}% · nutrition {row.nutrition_score ?? "—"}/100</div>
                    </div>
                  ))
                )}
              </Panel>
            )}
          </div>
        </div>

        {savedRunId && moaFilters.showComments && (
          <section className="mt-6 p-5 rounded-xl border border-border bg-card">
            <h3 className="font-sans text-base font-bold text-foreground mb-3 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-honey" /> Threaded comments ({comments.length})
            </h3>
            <div className="space-y-2 mb-4">
              <input value={draftAuthor} onChange={(event) => setDraftAuthor(event.target.value)} placeholder="Your name (optional)" className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm" />
              <textarea value={draftBody} onChange={(event) => setDraftBody(event.target.value)} placeholder={replyTo ? "Write your reply..." : draftAnchor ? `Comment pinned at ${draftAnchor.lat.toFixed(5)}, ${draftAnchor.lng.toFixed(5)}` : "General comment, or click the map with Pin comment mode to anchor it"} rows={3} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm resize-y min-h-[64px]" />
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={postComment} disabled={posting || !draftBody.trim()} className="px-3 py-2 rounded-lg bg-honey/15 hover:bg-honey/25 text-honey border border-honey/40 text-sm font-medium flex items-center gap-2 disabled:opacity-50">
                  {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {replyTo ? "Post reply" : "Post comment"}
                </button>
                {(draftAnchor || replyTo) && (
                  <button onClick={() => { setDraftAnchor(null); setReplyTo(null); }} className="px-3 py-2 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground">
                    Clear anchor / reply
                  </button>
                )}
              </div>
            </div>

            {(threaded.root || []).length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No comments yet — be the first to leave one.</p>
            ) : (
              <div className="space-y-2">
                {(threaded.root || []).map((comment) => (
                  <CommentNode key={comment.id} comment={comment} replies={threaded[comment.id] || []} onReply={setReplyTo} onFocus={(point) => setFocus(point)} />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <MobileFieldDropCompassModal
        isOpen={activeDropPad !== null}
        onClose={() => setActiveDropPad(null)}
        pad={activeDropPad}
        availableHives={availableHives}
        onDropConfirmed={() => {
          setPendingDropCount(loadPendingHiveDrops().length);
        }}
      />
    </div>
  );
}

function CommentNode({
  comment,
  replies,
  onReply,
  onFocus,
}: {
  comment: AnchoredComment;
  replies: AnchoredComment[];
  onReply: (id: string) => void;
  onFocus: (focus: FocusPoint) => void;
}) {
  return (
    <div className="p-3 rounded-lg border border-border bg-muted/20">
      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1 gap-2 flex-wrap">
        <span className="font-semibold text-honey">{comment.author_name}</span>
        <span>{new Date(comment.created_at).toLocaleString()}</span>
      </div>
      <p className="text-sm text-foreground whitespace-pre-wrap">{comment.body}</p>
      {comment.anchor_lat != null && comment.anchor_lng != null && (
        <button
          onClick={() => onFocus({ kind: "comment", label: comment.author_name, point: { lat: comment.anchor_lat as number, lng: comment.anchor_lng as number } })}
          className="mt-2 text-xs text-primary hover:underline"
        >
          Focus map on {comment.anchor_lat.toFixed(5)}, {comment.anchor_lng.toFixed(5)}
        </button>
      )}
      <button onClick={() => onReply(comment.id)} className="mt-2 block text-xs text-primary hover:underline">Reply</button>
      {replies.length > 0 && (
        <div className="mt-3 ml-4 space-y-2 border-l-2 border-border pl-3">
          {replies.map((reply) => (
            <CommentNode key={reply.id} comment={reply} replies={[]} onReply={onReply} onFocus={onFocus} />
          ))}
        </div>
      )}
    </div>
  );
}

function Panel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="p-4 rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 mb-3">{icon}<h3 className="font-sans text-sm font-bold text-foreground">{title}</h3></div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`p-3 rounded-xl border ${highlight ? "border-honey/40 bg-honey/5" : "border-border bg-muted/30"}`}>
      <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
      <div className={`font-sans text-base font-bold ${highlight ? "text-honey" : "text-foreground"}`}>{value}</div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-border bg-muted/20 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="accent-honey" />
      <span className="text-xs text-foreground">{label}</span>
    </label>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs text-muted-foreground mb-1.5 block">{label}</label>
      {children}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground font-semibold text-right">{value}</span>
    </div>
  );
}

const inputCls = "w-full bg-background border border-border rounded-lg px-3 py-2 text-sm outline-none";
