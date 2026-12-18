import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Compass,
  Crosshair,
  Hexagon,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  angularDifferenceDegrees,
  bearingToCompass,
  computeBearingDegrees,
  haversineDistanceMeters,
  HiveDropConfirmation,
  loadPendingHiveDrops,
  normalizeBearing,
  queueHiveDropConfirmation,
  subscribeToFieldDropUpdates,
  syncPendingHiveDrops,
} from "@/services/fieldDropOfflineService";

export interface FieldDropPadTarget {
  id: string;
  lat: number;
  lng: number;
  hivesAllocated: number;
  entranceBearingDeg: number;
  entranceCompass: string;
  rationale: string;
}

export interface FieldDropAvailableHive {
  id: string;
  label: string;
}

export interface MobileFieldDropCompassModalProps {
  isOpen: boolean;
  onClose: () => void;
  pad: FieldDropPadTarget | null;
  availableHives?: FieldDropAvailableHive[];
  onDropConfirmed?: (confirmation: HiveDropConfirmation) => void;
  apiaryId?: string;
  apiaryName?: string;
}

type GpsStatus = "acquiring" | "active" | "denied" | "unavailable" | "unsupported";
type CompassStatus =
  | "initializing"
  | "permission_required"
  | "active"
  | "denied"
  | "unavailable";

interface LiveGpsPosition {
  lat: number;
  lng: number;
  accuracyM: number | null;
  updatedAt: number;
}

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

const ALIGNMENT_TOLERANCE_DEG = 15;
const ARRIVAL_RADIUS_M = 5;
const COMPASS_DETECTION_TIMEOUT_MS = 2500;

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  bearingDeg: number,
): { x: number; y: number } {
  const rad = ((bearingDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArcSector(
  cx: number,
  cy: number,
  radius: number,
  startBearingDeg: number,
  endBearingDeg: number,
): string {
  const start = polarToCartesian(cx, cy, radius, startBearingDeg);
  const end = polarToCartesian(cx, cy, radius, endBearingDeg);
  const span = ((endBearingDeg - startBearingDeg) + 360) % 360;
  const largeArcFlag = span > 180 ? 1 : 0;
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function formatWalkDistance(distanceM: number, compass: string): string {
  if (!Number.isFinite(distanceM)) return "--";
  if (distanceM >= 1000) {
    return `${(distanceM / 1000).toFixed(2)} km ${compass}`;
  }
  return `${Math.round(distanceM)} m ${compass}`;
}

function getScreenOrientationAngle(): number {
  if (typeof window === "undefined") return 0;
  const angle = window.screen?.orientation?.angle;
  return typeof angle === "number" && Number.isFinite(angle) ? angle : 0;
}

function requiresIosOrientationPermission(): boolean {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
    return false;
  }
  const ctor = DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
  return typeof ctor.requestPermission === "function";
}

export const MobileFieldDropCompassModal: React.FC<MobileFieldDropCompassModalProps> = ({
  isOpen,
  onClose,
  pad,
  availableHives,
  onDropConfirmed,
  apiaryId,
  apiaryName,
}) => {
  const [selectedHiveId, setSelectedHiveId] = useState<string>("");
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("acquiring");
  const [gpsPosition, setGpsPosition] = useState<LiveGpsPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsRetryToken, setGpsRetryToken] = useState(0);

  const [compassStatus, setCompassStatus] = useState<CompassStatus>("initializing");
  const [measuredHeadingDeg, setMeasuredHeadingDeg] = useState<number | null>(null);
  const [compassPermissionGranted, setCompassPermissionGranted] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [pendingCount, setPendingCount] = useState<number>(() =>
    loadPendingHiveDrops().length,
  );
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastConfirmation, setLastConfirmation] = useState<HiveDropConfirmation | null>(null);

  const receivedAbsoluteRef = useRef(false);
  const hasHeadingRef = useRef(false);

  const padId = pad?.id ?? "";
  const targetBearingDeg = useMemo(
    () => normalizeBearing(pad?.entranceBearingDeg ?? 0),
    [pad?.entranceBearingDeg],
  );
  const targetCompass = useMemo(
    () => pad?.entranceCompass?.trim() || bearingToCompass(targetBearingDeg),
    [pad?.entranceCompass, targetBearingDeg],
  );

  // Reset per-pad confirmation UI state when opening for a new pad
  useEffect(() => {
    if (!isOpen) return;
    setSelectedHiveId("");
    setLastConfirmation(null);
    setPendingCount(loadPendingHiveDrops().length);
  }, [isOpen, padId]);

  // Track online/offline state and pending drop count reactively
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const unsubscribeDrops = subscribeToFieldDropUpdates((count) => {
      setPendingCount(count);
    });

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribeDrops();
    };
  }, []);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Live GPS Walk-to-Pad via navigator.geolocation.watchPosition
  useEffect(() => {
    if (!isOpen || !pad) return;

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("unsupported");
      setGpsPosition(null);
      setGpsError("Geolocation API is not supported on this device/browser.");
      return;
    }

    setGpsStatus("acquiring");
    setGpsError(null);

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        setGpsPosition({
          lat: latitude,
          lng: longitude,
          accuracyM: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy : null,
          updatedAt: position.timestamp || Date.now(),
        });
        setGpsStatus("active");
        setGpsError(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus("denied");
          setGpsError("Location permission denied. Enable GPS to track distance to pad.");
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsStatus("unavailable");
          setGpsError("GPS signal unavailable. Move to open sky and retry.");
        } else {
          setGpsStatus("unavailable");
          setGpsError(err.message || "GPS acquisition timed out. Tap Retry.");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 15000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isOpen, pad, gpsRetryToken]);

  // Live Magnetometer Compass Alignment via DeviceOrientationEvent
  useEffect(() => {
    if (!isOpen || !pad) return;

    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
      setCompassStatus("unavailable");
      setMeasuredHeadingDeg(null);
      return;
    }

    if (requiresIosOrientationPermission() && !compassPermissionGranted) {
      setCompassStatus("permission_required");
      setMeasuredHeadingDeg(null);
      return;
    }

    receivedAbsoluteRef.current = false;
    hasHeadingRef.current = false;
    setCompassStatus("initializing");
    setMeasuredHeadingDeg(null);

    const handleOrientation = (
      rawEvent: Event,
      fromAbsoluteEvent: boolean,
    ) => {
      const event = rawEvent as DeviceOrientationEventWithWebkit;

      // Prefer true webkitCompassHeading (iOS Safari)
      if (
        typeof event.webkitCompassHeading === "number" &&
        Number.isFinite(event.webkitCompassHeading)
      ) {
        hasHeadingRef.current = true;
        setMeasuredHeadingDeg(normalizeBearing(event.webkitCompassHeading));
        setCompassStatus("active");
        return;
      }

      if (fromAbsoluteEvent) {
        receivedAbsoluteRef.current = true;
      } else if (receivedAbsoluteRef.current) {
        // Ignore relative fallback events once absolute orientation is streaming
        return;
      }

      if (typeof event.alpha === "number" && Number.isFinite(event.alpha)) {
        const screenAngle = getScreenOrientationAngle();
        const heading = normalizeBearing(360 - event.alpha + screenAngle);
        hasHeadingRef.current = true;
        setMeasuredHeadingDeg(heading);
        setCompassStatus("active");
      }
    };

    const onAbsolute = (e: Event) => handleOrientation(e, true);
    const onStandard = (e: Event) => handleOrientation(e, false);

    window.addEventListener("deviceorientationabsolute", onAbsolute, true);
    window.addEventListener("deviceorientation", onStandard, true);

    const detectionTimer = window.setTimeout(() => {
      if (!hasHeadingRef.current) {
        setCompassStatus("unavailable");
      }
    }, COMPASS_DETECTION_TIMEOUT_MS);

    return () => {
      window.clearTimeout(detectionTimer);
      window.removeEventListener("deviceorientationabsolute", onAbsolute, true);
      window.removeEventListener("deviceorientation", onStandard, true);
    };
  }, [isOpen, pad, compassPermissionGranted]);

  const handleRequestIosCompass = useCallback(async () => {
    try {
      const ctor = DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
      if (typeof ctor.requestPermission !== "function") {
        setCompassPermissionGranted(true);
        return;
      }
      const permission = await ctor.requestPermission();
      if (permission === "granted") {
        setCompassPermissionGranted(true);
        setCompassStatus("initializing");
        toast.success("Magnetometer compass enabled.");
      } else {
        setCompassStatus("denied");
        toast.error("Compass permission denied. Use a physical compass to align entrance.");
      }
    } catch {
      setCompassStatus("unavailable");
      toast.error("Unable to activate compass sensor on this device.");
    }
  }, []);

  // Derived real-time GPS distance & walk bearing
  const gpsGuidance = useMemo(() => {
    if (!pad || !gpsPosition) return null;
    const distanceM = haversineDistanceMeters(
      gpsPosition.lat,
      gpsPosition.lng,
      pad.lat,
      pad.lng,
    );
    const walkBearingDeg = computeBearingDegrees(
      gpsPosition.lat,
      gpsPosition.lng,
      pad.lat,
      pad.lng,
    );
    const walkCompass = bearingToCompass(walkBearingDeg);
    return {
      distanceM,
      walkBearingDeg,
      walkCompass,
      isArrived: distanceM <= ARRIVAL_RADIUS_M,
      formatted: formatWalkDistance(distanceM, walkCompass),
    };
  }, [pad, gpsPosition]);

  // Derived real-time compass alignment against target entrance bearing
  const compassAlignment = useMemo(() => {
    if (measuredHeadingDeg === null) {
      return {
        isAligned: false,
        diffDeg: null as number | null,
        measuredCompass: null as string | null,
      };
    }
    const diffDeg = angularDifferenceDegrees(measuredHeadingDeg, targetBearingDeg);
    return {
      isAligned: Math.abs(diffDeg) <= ALIGNMENT_TOLERANCE_DEG,
      diffDeg,
      measuredCompass: bearingToCompass(measuredHeadingDeg),
    };
  }, [measuredHeadingDeg, targetBearingDeg]);

  const handleConfirmDrop = useCallback(async () => {
    if (!pad || isConfirming) return;
    setIsConfirming(true);
    try {
      const chosenHive = availableHives?.find((h) => h.id === selectedHiveId);
      const actualLat = gpsPosition ? gpsPosition.lat : pad.lat;
      const actualLng = gpsPosition ? gpsPosition.lng : pad.lng;
      const distanceErrorM = gpsPosition
        ? haversineDistanceMeters(pad.lat, pad.lng, gpsPosition.lat, gpsPosition.lng)
        : 0;

      const queued = queueHiveDropConfirmation({
        padId: pad.id,
        hiveId: chosenHive?.id,
        hiveName: chosenHive?.label,
        apiaryId,
        apiaryName,
        targetLat: pad.lat,
        targetLng: pad.lng,
        actualLat,
        actualLng,
        distanceErrorM,
        targetEntranceBearingDeg: targetBearingDeg,
        measuredHeadingDeg: measuredHeadingDeg ?? undefined,
      });

      setLastConfirmation(queued);
      setPendingCount(loadPendingHiveDrops().length);
      onDropConfirmed?.(queued);

      const syncResult = await syncPendingHiveDrops();
      setPendingCount(syncResult.pendingCount);

      const syncedNow = syncResult.syncedIds.includes(queued.id);
      if (syncedNow) {
        const syncedRecord: HiveDropConfirmation = {
          ...queued,
          status: "synced",
          syncedAt: new Date().toISOString(),
        };
        setLastConfirmation(syncedRecord);
        toast.success(
          chosenHive
            ? `${chosenHive.label} drop confirmed & synced (${Math.round(targetBearingDeg)}° ${targetCompass}).`
            : `Pad ${pad.id} drop confirmed & synced.`,
        );
      } else {
        toast.info(
          syncResult.offline
            ? "Drop saved offline (Airplane Mode). Queued for cloud sync when signal returns."
            : "Drop saved locally and queued for sync (cloud table or connection pending).",
        );
      }
    } finally {
      setIsConfirming(false);
    }
  }, [
    apiaryId,
    apiaryName,
    availableHives,
    gpsPosition,
    isConfirming,
    measuredHeadingDeg,
    onDropConfirmed,
    pad,
    selectedHiveId,
    targetBearingDeg,
    targetCompass,
  ]);

  const handleManualSync = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const result = await syncPendingHiveDrops();
      setPendingCount(result.pendingCount);

      if (result.offline) {
        toast.info("Device is offline — pending drops remain safely stored locally.");
      } else if (result.attempted === 0) {
        toast.success("All field drops are already synced.");
      } else if (result.syncedCount > 0 && result.pendingCount === 0) {
        toast.success(`Synced ${result.syncedCount} pending hive drop(s) to BeeYield.`);
      } else if (result.syncedCount > 0) {
        toast.info(
          `Synced ${result.syncedCount} drop(s); ${result.pendingCount} still pending.`,
        );
      } else {
        toast.warning(
          `Could not sync ${result.pendingCount} drop(s) yet. Saved safely offline.`,
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing]);

  if (!isOpen || !pad) return null;

  const targetSectorPath = describeArcSector(
    120,
    120,
    86,
    normalizeBearing(targetBearingDeg - ALIGNMENT_TOLERANCE_DEG),
    normalizeBearing(targetBearingDeg + ALIGNMENT_TOLERANCE_DEG),
  );
  const targetEdgePoint = polarToCartesian(120, 120, 86, targetBearingDeg);
  const headingTipPoint =
    measuredHeadingDeg !== null
      ? polarToCartesian(120, 120, 74, measuredHeadingDeg)
      : null;
  const headingTailPoint =
    measuredHeadingDeg !== null
      ? polarToCartesian(120, 120, 22, normalizeBearing(measuredHeadingDeg + 180))
      : null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="field-drop-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-lg max-h-[94vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-border bg-card text-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-border bg-card/95 backdrop-blur-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2
                id="field-drop-modal-title"
                className="text-sm sm:text-base font-bold tracking-tight truncate"
              >
                Field Drop &amp; Compass Guide
              </h2>
              <p className="text-xs text-muted-foreground truncate">
                Pad <span className="font-semibold text-foreground">{pad.id}</span> ·{" "}
                {pad.hivesAllocated} hive{pad.hivesAllocated === 1 ? "" : "s"} allocated
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={cn(
                "inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold border",
                isOnline
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
              )}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? "Online" : "Offline"}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg border border-border bg-muted/40 hover:bg-muted flex items-center justify-center transition-colors"
              aria-label="Close field drop modal"
            >
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* 1. Live GPS Walk-to-Pad Card */}
          <section className="rounded-xl border border-border bg-muted/25 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Navigation className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Live GPS Walk-to-Pad
              </div>
              {gpsPosition?.accuracyM !== null && gpsPosition?.accuracyM !== undefined && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-background border border-border tabular-nums">
                  GPS ±{Math.round(gpsPosition.accuracyM)} m
                </span>
              )}
            </div>

            {gpsStatus === "active" && gpsGuidance ? (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums text-foreground">
                    {gpsGuidance.formatted}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    Target {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}
                  </div>
                </div>

                {gpsGuidance.isArrived ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Within 5 m — Ready to Drop
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Crosshair className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    Walk toward{" "}
                    <span className="font-semibold text-foreground">
                      {Math.round(gpsGuidance.walkBearingDeg)}° {gpsGuidance.walkCompass}
                    </span>{" "}
                    until within {ARRIVAL_RADIUS_M} m of the pad center.
                  </p>
                )}
              </div>
            ) : gpsStatus === "acquiring" ? (
              <div className="flex items-center gap-2.5 py-1 text-xs text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                <span>Acquiring high-accuracy GPS lock...</span>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">
                      {gpsError || "Live GPS position unavailable."}
                    </p>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      Target pad: {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}. Confirming offline
                      will log target pad coordinates.
                    </p>
                  </div>
                </div>
                {gpsStatus !== "unsupported" && (
                  <button
                    type="button"
                    onClick={() => setGpsRetryToken((n) => n + 1)}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-background border border-border text-foreground font-medium hover:bg-muted transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
          </section>

          {/* 2. Live Magnetometer Compass Alignment Card */}
          <section
            className={cn(
              "rounded-xl border p-3.5 space-y-3 transition-colors",
              compassAlignment.isAligned
                ? "border-emerald-500/50 bg-emerald-500/10"
                : "border-border bg-muted/20",
            )}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Entrance Bearing Alignment
              </div>
              <span
                className={cn(
                  "text-xs font-bold px-2.5 py-0.5 rounded-full border tabular-nums",
                  compassAlignment.isAligned
                    ? "bg-emerald-500 text-white border-emerald-600"
                    : "bg-background text-foreground border-border",
                )}
              >
                Target: {Math.round(targetBearingDeg)}° {targetCompass}
              </span>
            </div>

            {/* SVG Compass Dial */}
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative w-48 h-48 shrink-0">
                <svg
                  viewBox="0 0 240 240"
                  className="w-full h-full select-none"
                  role="img"
                  aria-label={`Compass dial targeting ${Math.round(targetBearingDeg)} degrees ${targetCompass}`}
                >
                  {/* Outer Dial Ring */}
                  <circle
                    cx="120"
                    cy="120"
                    r="106"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className={
                      compassAlignment.isAligned
                        ? "text-emerald-500"
                        : "text-border"
                    }
                  />
                  <circle
                    cx="120"
                    cy="120"
                    r="86"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                    className="text-muted-foreground/30"
                  />

                  {/* Graduation Ticks (every 15 degrees) */}
                  {Array.from({ length: 24 }, (_, idx) => {
                    const deg = idx * 15;
                    const isMajor = deg % 45 === 0;
                    const inner = polarToCartesian(120, 120, isMajor ? 92 : 98, deg);
                    const outer = polarToCartesian(120, 120, 104, deg);
                    return (
                      <line
                        key={deg}
                        x1={inner.x}
                        y1={inner.y}
                        x2={outer.x}
                        y2={outer.y}
                        stroke="currentColor"
                        strokeWidth={isMajor ? 2 : 1}
                        className={
                          deg === 0
                            ? "text-rose-500"
                            : isMajor
                              ? "text-foreground/70"
                              : "text-muted-foreground/45"
                        }
                      />
                    );
                  })}

                  {/* Cardinal Labels */}
                  {(
                    [
                      { label: "N", deg: 0, className: "fill-rose-500 font-bold text-[13px]" },
                      { label: "E", deg: 90, className: "fill-foreground font-semibold text-[12px]" },
                      { label: "S", deg: 180, className: "fill-foreground font-semibold text-[12px]" },
                      { label: "W", deg: 270, className: "fill-foreground font-semibold text-[12px]" },
                    ] as const
                  ).map((item) => {
                    const pos = polarToCartesian(120, 120, 114, item.deg);
                    return (
                      <text
                        key={item.label}
                        x={pos.x}
                        y={pos.y}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className={item.className}
                      >
                        {item.label}
                      </text>
                    );
                  })}

                  {/* ±15° Target Entrance Tolerance Wedge */}
                  <path
                    d={targetSectorPath}
                    fill={
                      compassAlignment.isAligned
                        ? "rgba(16, 185, 129, 0.30)"
                        : "rgba(245, 158, 11, 0.22)"
                    }
                    stroke={compassAlignment.isAligned ? "#10b981" : "#f59e0b"}
                    strokeWidth="1.5"
                  />

                  {/* Target Entrance Bearing Ray */}
                  <line
                    x1="120"
                    y1="120"
                    x2={targetEdgePoint.x}
                    y2={targetEdgePoint.y}
                    stroke={compassAlignment.isAligned ? "#059669" : "#d97706"}
                    strokeWidth="2.5"
                    strokeDasharray="5 3"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={targetEdgePoint.x}
                    cy={targetEdgePoint.y}
                    r="5"
                    fill={compassAlignment.isAligned ? "#10b981" : "#f59e0b"}
                  />

                  {/* Live Device Heading Needle (only when real magnetometer active) */}
                  {headingTipPoint && headingTailPoint && (
                    <g>
                      <line
                        x1={headingTailPoint.x}
                        y1={headingTailPoint.y}
                        x2={headingTipPoint.x}
                        y2={headingTipPoint.y}
                        stroke={compassAlignment.isAligned ? "#10b981" : "#0284c7"}
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                      <circle
                        cx={headingTipPoint.x}
                        cy={headingTipPoint.y}
                        r="6"
                        fill={compassAlignment.isAligned ? "#10b981" : "#0284c7"}
                      />
                    </g>
                  )}

                  {/* Center Readout Hub */}
                  <circle
                    cx="120"
                    cy="120"
                    r="28"
                    className="fill-card stroke-border"
                    strokeWidth="1.5"
                  />
                  <text
                    x="120"
                    y="116"
                    textAnchor="middle"
                    dominantBaseline="central"
                    className={cn(
                      "font-extrabold text-[15px] tabular-nums",
                      compassAlignment.isAligned
                        ? "fill-emerald-600 dark:fill-emerald-400"
                        : "fill-foreground",
                    )}
                  >
                    {measuredHeadingDeg !== null
                      ? `${Math.round(measuredHeadingDeg)}°`
                      : `${Math.round(targetBearingDeg)}°`}
                  </text>
                  <text
                    x="120"
                    y="132"
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-muted-foreground font-semibold text-[10px]"
                  >
                    {compassAlignment.measuredCompass ?? targetCompass}
                  </text>
                </svg>
              </div>

              {/* Compass Telemetry & Instructions */}
              <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
                {compassStatus === "permission_required" && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      iOS requires permission to read your device&apos;s live magnetometer compass.
                    </p>
                    <button
                      type="button"
                      onClick={handleRequestIosCompass}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                    >
                      <Compass className="w-4 h-4" />
                      Enable iOS Compass
                    </button>
                  </div>
                )}

                {compassStatus === "active" &&
                  measuredHeadingDeg !== null &&
                  compassAlignment.diffDeg !== null && (
                    <div className="space-y-2">
                      {compassAlignment.isAligned ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-bold shadow-xs">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Aligned within ±{ALIGNMENT_TOLERANCE_DEG}°!
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-800 dark:text-sky-200 text-xs font-semibold">
                          Rotate {Math.abs(Math.round(compassAlignment.diffDeg))}°{" "}
                          {compassAlignment.diffDeg > 0 ? "Right (CW)" : "Left (CCW)"}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Device heading:{" "}
                        <span className="font-semibold text-foreground tabular-nums">
                          {Math.round(measuredHeadingDeg)}° {compassAlignment.measuredCompass}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Point hive entrance toward{" "}
                        <span className="font-semibold text-foreground">
                          {Math.round(targetBearingDeg)}° {targetCompass}
                        </span>
                        .
                      </p>
                    </div>
                  )}

                {compassStatus === "initializing" && (
                  <div className="flex items-center justify-center sm:justify-start gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                    <span>Listening for magnetometer sensor...</span>
                  </div>
                )}

                {(compassStatus === "unavailable" || compassStatus === "denied") && (
                  <div className="rounded-lg border border-border bg-background/80 p-2.5 text-xs text-muted-foreground space-y-1">
                    <p className="font-semibold text-foreground">
                      {compassStatus === "denied"
                        ? "Compass Permission Denied"
                        : "No Magnetometer Detected"}
                    </p>
                    <p>
                      Desktop browsers and devices without a magnetometer cannot stream live
                      heading. Use a pocket compass to face the hive entrance toward{" "}
                      <span className="font-semibold text-foreground">
                        {Math.round(targetBearingDeg)}° {targetCompass}
                      </span>
                      .
                    </p>
                  </div>
                )}

                {pad.rationale && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground border-t border-border/70 pt-2">
                    <span className="font-semibold text-foreground">Why this bearing:</span>{" "}
                    {pad.rationale}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 3. Optional Hive Assignment */}
          {availableHives && availableHives.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="field-drop-hive-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
              >
                <Hexagon className="w-3.5 h-3.5 text-amber-500" />
                Assign Physical Hive (Optional)
              </label>
              <select
                id="field-drop-hive-select"
                value={selectedHiveId}
                onChange={(e) => setSelectedHiveId(e.target.value)}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="">Unassigned (Pad-level drop confirmation)</option>
                {availableHives.map((hive) => (
                  <option key={hive.id} value={hive.id}>
                    {hive.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Last drop confirmation receipt */}
          {lastConfirmation && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Drop Recorded ({lastConfirmation.status === "synced" ? "Synced" : "Pending Sync"})
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  Offset: {lastConfirmation.distanceErrorM.toFixed(1)} m
                </span>
              </div>
              <p className="text-muted-foreground tabular-nums">
                Coords: {lastConfirmation.actualLat.toFixed(5)},{" "}
                {lastConfirmation.actualLng.toFixed(5)} · Bearing:{" "}
                {Math.round(
                  lastConfirmation.measuredHeadingDeg ??
                    lastConfirmation.targetEntranceBearingDeg,
                )}
                °{" "}
                {bearingToCompass(
                  lastConfirmation.measuredHeadingDeg ??
                    lastConfirmation.targetEntranceBearingDeg,
                )}
              </p>
            </div>
          )}

          {/* 4. Primary Action: Confirm Hive Drop (Works Offline) */}
          <button
            type="button"
            onClick={handleConfirmDrop}
            disabled={isConfirming}
            className="w-full h-11 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-2"
          >
            {isConfirming ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
            Confirm Hive Drop (Works Offline)
          </button>

          {/* 5. Pending Offline Drop Queue & 1-Tap Sync Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CloudOff
                className={cn(
                  "w-4 h-4 shrink-0",
                  pendingCount > 0 ? "text-amber-500" : "text-emerald-500",
                )}
              />
              <span>
                <strong className="text-foreground tabular-nums">{pendingCount}</strong> pending
                offline drop{pendingCount === 1 ? "" : "s"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncing || pendingCount === 0}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted disabled:opacity-50 text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
              Sync Pending Drops
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MobileFieldDropCompassModal;
