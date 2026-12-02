import {
  Activity,
  CloudSun,
  Flower2,
  HeartPulse,
  Home,
  Loader2,
  MapPin,
  Scale,
  Thermometer,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";
import { buildWeatherFacts, formatTraceDate, hasTraceValue } from "@/lib/traceabilityNarrative";

interface BatchDashboardDataPanelProps {
  traceData: TraceResponse;
  dashboardData: BatchDashboardData | null;
  loading?: boolean;
}

const fmtNum = (n: number | null | undefined, unit = "", digits = 1): string => {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return `${n.toFixed(digits)}${unit}`;
};

const fmtDelta = (n: number | null | undefined): string => {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)} kg`;
};

const BatchDashboardDataPanel = ({
  traceData,
  dashboardData,
  loading = false,
}: BatchDashboardDataPanelProps) => {
  const apiary = dashboardData?.apiaryRecord;
  const hive = dashboardData?.hiveRecord;
  const farmer = dashboardData?.farmerRecord;
  const forageZones = dashboardData?.forageZones || [];
  const dailyAverages = dashboardData?.dailyAverages || [];
  const weatherHistory = dashboardData?.weatherHistory || [];
  const inspections = dashboardData?.inspections || [];
  const weatherFacts = buildWeatherFacts(traceData, dashboardData?.weatherSummary);
  const summary = dashboardData?.telemetrySummary;

  const lat = apiary?.latitude ?? traceData.apiary?.latitude;
  const lng = apiary?.longitude ?? traceData.apiary?.longitude;

  const apiaryRows = [
    apiary?.name || traceData.apiary?.name
      ? { label: "Apiary", value: String(apiary?.name || traceData.apiary?.name) }
      : null,
    apiary?.location_name || traceData.apiary?.location_name
      ? { label: "Location", value: String(apiary?.location_name || traceData.apiary?.location_name) }
      : null,
    apiary?.county || traceData.apiary?.county
      ? { label: "County", value: String(apiary?.county || traceData.apiary?.county) }
      : null,
    typeof lat === "number" && typeof lng === "number"
      ? { label: "Coordinates", value: `${lat.toFixed(4)}, ${lng.toFixed(4)}` }
      : null,
    apiary?.type || traceData.apiary?.environment_type
      ? { label: "Environment", value: String(apiary?.type || traceData.apiary?.environment_type) }
      : null,
    typeof apiary?.hive_count === "number"
      ? { label: "Dashboard Hives", value: String(apiary.hive_count) }
      : null,
    typeof apiary?.size_acres === "number"
      ? { label: "Footprint", value: `${apiary.size_acres} acres` }
      : null,
  ].filter((r): r is { label: string; value: string } => Boolean(r));

  const hiveRows = [
    hive?.hive_code || traceData.hive?.hive_code
      ? { label: "Hive Code", value: String(hive?.hive_code || traceData.hive?.hive_code) }
      : null,
    hive?.hive_type || traceData.hive?.hive_type
      ? { label: "Hive Type", value: String(hive?.hive_type || traceData.hive?.hive_type) }
      : null,
    hive?.bee_type || traceData.hive?.bee_type
      ? { label: "Bee Species", value: String(hive?.bee_type || traceData.hive?.bee_type) }
      : null,
    typeof (hive?.frame_count ?? traceData.hive?.frame_count) === "number"
      ? {
          label: "Frames",
          value:
            typeof hive?.brood_frames === "number"
              ? `${hive.frame_count ?? traceData.hive?.frame_count} total (${hive.brood_frames} brood)`
              : `${hive?.frame_count ?? traceData.hive?.frame_count}`,
        }
      : null,
    hive?.material || traceData.hive?.material
      ? { label: "Material", value: String(hive?.material || traceData.hive?.material) }
      : null,
    hive?.status || traceData.hive?.status
      ? { label: "Status", value: String(hive?.status || traceData.hive?.status) }
      : null,
  ].filter((r): r is { label: string; value: string } => Boolean(r));

  const farmerRows = [
    farmer?.name || traceData.farmer?.name
      ? { label: "Farmer / Steward", value: String(farmer?.name || traceData.farmer?.name) }
      : null,
    farmer?.location_name || traceData.farmer?.location_name
      ? { label: "Location", value: String(farmer?.location_name || traceData.farmer?.location_name) }
      : null,
    farmer?.county || traceData.farmer?.county
      ? { label: "County", value: String(farmer?.county || traceData.farmer?.county) }
      : null,
    typeof farmer?.experience_years === "number"
      ? { label: "Experience", value: `${farmer.experience_years} years` }
      : null,
    farmer?.certification_status
      ? { label: "Certification", value: farmer.certification_status }
      : null,
    farmer?.registration_date || traceData.farmer?.registration_date
      ? {
          label: "Registered",
          value: formatTraceDate(farmer?.registration_date || traceData.farmer?.registration_date),
        }
      : null,
  ].filter((r): r is { label: string; value: string } => Boolean(r));

  const recordedFlora =
    apiary?.forage_type ||
    traceData.apiary?.flora_types?.join(", ") ||
    traceData.florage_type ||
    "";

  const healthSnapshotRows = traceData.health_snapshot
    ? Object.entries(traceData.health_snapshot)
        .filter(([, v]) => hasTraceValue(v))
        .map(([k, v]) => ({ label: k.replace(/_/g, " "), value: String(v) }))
    : [];

  return (
    <div className="space-y-6 my-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-beeyield-green block mb-1">
            Live BeeYield Dashboard Records
          </span>
          <h3 className="text-2xl font-black text-neutral-900 tracking-tight">
            Apiary, Hive, Forage, Weather, Daily Telemetry &amp; Colony Health
          </h3>
          <p className="text-xs text-neutral-500 font-medium mt-1">
            Displays all available records from BeeYield Dashboard for this 2026 batch—zero fabricated data.
          </p>
        </div>
        {loading ? (
          <Badge variant="outline" className="gap-1.5 text-xs font-bold px-3 py-1">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-beeyield-green" />
            Syncing Dashboard...
          </Badge>
        ) : (
          <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold px-3 py-1">
            Real Data Only
          </Badge>
        )}
      </div>

      {/* 1. Apiary, Hive & Farmer Records */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <MapPin className="h-4 w-4 text-beeyield-green" />
            <h4 className="font-bold text-sm text-neutral-900">Apiary Record</h4>
          </div>
          <div className="space-y-2 text-xs">
            {apiaryRows.map((r) => (
              <div key={r.label} className="flex justify-between gap-2">
                <span className="text-neutral-500 font-semibold">{r.label}</span>
                <span className="text-neutral-900 font-bold text-right">{r.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <Home className="h-4 w-4 text-amber-600" />
            <h4 className="font-bold text-sm text-neutral-900">Hive Record</h4>
          </div>
          <div className="space-y-2 text-xs">
            {hiveRows.map((r) => (
              <div key={r.label} className="flex justify-between gap-2">
                <span className="text-neutral-500 font-semibold">{r.label}</span>
                <span className="text-neutral-900 font-bold text-right">{r.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <User className="h-4 w-4 text-beeyield-green" />
            <h4 className="font-bold text-sm text-neutral-900">Farmer Record</h4>
          </div>
          <div className="space-y-2 text-xs">
            {farmerRows.map((r) => (
              <div key={r.label} className="flex justify-between gap-2">
                <span className="text-neutral-500 font-semibold">{r.label}</span>
                <span className="text-neutral-900 font-bold text-right">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Daily Temperature Averages, Humidity & Weight Changes */}
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Thermometer className="h-4 w-4 text-beeyield-green" />
            <h4 className="font-bold text-base text-neutral-900">
              Daily Temperature Averages, Humidity &amp; Weight Changes
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {summary?.overallAvgTempC !== null && summary?.overallAvgTempC !== undefined && (
              <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                Avg Temp: {summary.overallAvgTempC.toFixed(1)} °C
              </span>
            )}
            {summary?.overallAvgHumidityPct !== null && summary?.overallAvgHumidityPct !== undefined && (
              <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-900 font-bold">
                Avg Humidity: {summary.overallAvgHumidityPct.toFixed(1)}%
              </span>
            )}
            {summary?.latestWeightKg !== null && summary?.latestWeightKg !== undefined && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold inline-flex items-center gap-1">
                <Scale className="h-3 w-3" />
                Weight: {summary.latestWeightKg.toFixed(2)} kg
                {summary.totalWeightChangeKg !== null ? ` (${fmtDelta(summary.totalWeightChangeKg)})` : ""}
              </span>
            )}
          </div>
        </div>

        {dailyAverages.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 text-[10px] uppercase tracking-wider text-neutral-500">
                  <th className="py-2 pr-3 font-bold">Date</th>
                  <th className="py-2 px-3 font-bold">Daily Avg Temp</th>
                  <th className="py-2 px-3 font-bold">Min / Max</th>
                  <th className="py-2 px-3 font-bold">Avg Humidity</th>
                  <th className="py-2 px-3 font-bold">Avg Weight</th>
                  <th className="py-2 px-3 font-bold">Daily Δ Weight</th>
                  <th className="py-2 pl-3 font-bold text-right">Readings</th>
                </tr>
              </thead>
              <tbody>
                {dailyAverages.slice(-14).map((d) => (
                  <tr key={d.date} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-neutral-800">{d.date}</td>
                    <td className="py-2.5 px-3 font-bold text-beeyield-green">{fmtNum(d.avgTempC, " °C", 1)}</td>
                    <td className="py-2.5 px-3 text-neutral-600">
                      {d.minTempC !== null && d.maxTempC !== null
                        ? `${d.minTempC.toFixed(1)}–${d.maxTempC.toFixed(1)} °C`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-neutral-800">{fmtNum(d.avgHumidityPct, "%", 1)}</td>
                    <td className="py-2.5 px-3 text-neutral-800">{fmtNum(d.avgWeightKg, " kg", 2)}</td>
                    <td
                      className={`py-2.5 px-3 font-bold ${
                        d.weightChangeKg !== null && d.weightChangeKg > 0
                          ? "text-emerald-700"
                          : d.weightChangeKg !== null && d.weightChangeKg < 0
                            ? "text-amber-700"
                            : "text-neutral-500"
                      }`}
                    >
                      {fmtDelta(d.weightChangeKg)}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-neutral-500">{d.sampleCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-neutral-500 italic">
            No live in-hive temperature, humidity, or scale readings are recorded in BeeYield Dashboard for this hive yet. BeeYield only displays real measured records—no simulated values are generated.
          </p>
        )}
      </div>

      {/* 3. Forage, Weather & Colony Health */}
      <div className="grid md:grid-cols-3 gap-4">
        {/* Forage */}
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <Flower2 className="h-4 w-4 text-amber-600" />
            <h4 className="font-bold text-sm text-neutral-900">Forage Record</h4>
          </div>
          {recordedFlora && (
            <p className="text-xs text-neutral-700 font-medium mb-3">{recordedFlora}</p>
          )}
          {forageZones.length > 0 ? (
            <div className="space-y-2 text-xs">
              {forageZones.slice(0, 4).map((z) => (
                <div key={z.id} className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-100">
                  <p className="font-bold text-neutral-900">{z.zone_name || z.flora_type || "Forage Zone"}</p>
                  <p className="text-neutral-600">
                    {[
                      z.flora_type,
                      typeof z.radius_km === "number" ? `${z.radius_km} km` : null,
                      z.season,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
              ))}
            </div>
          ) : !recordedFlora ? (
            <p className="text-xs text-neutral-500 italic">No forage zones recorded yet.</p>
          ) : null}
        </div>

        {/* Weather */}
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <CloudSun className="h-4 w-4 text-sky-600" />
            <h4 className="font-bold text-sm text-neutral-900">Weather Record</h4>
          </div>
          {weatherFacts.length > 0 ? (
            <div className="space-y-2 text-xs">
              {weatherFacts.map((w) => (
                <div key={w.label} className="flex justify-between gap-2">
                  <span className="text-neutral-500 font-semibold">{w.label}</span>
                  <span className="text-neutral-900 font-bold text-right">{w.value}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-500 italic">No live weather observation cached for this apiary yet.</p>
          )}
          {weatherHistory.length > 0 && (
            <div className="mt-3 pt-3 border-t border-neutral-100 space-y-1.5 text-[11px]">
              <p className="font-bold text-neutral-500 uppercase tracking-wider text-[10px]">
                Daily Weather Temp Averages
              </p>
              {weatherHistory.slice(-5).map((wh) => (
                <div key={wh.date} className="flex justify-between text-neutral-700">
                  <span className="font-mono">{wh.date}</span>
                  <span className="font-bold">{fmtNum(wh.avgTempC, " °C", 1)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Colony Health */}
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-100">
            <HeartPulse className="h-4 w-4 text-emerald-600" />
            <h4 className="font-bold text-sm text-neutral-900">Colony Health</h4>
          </div>
          {inspections.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {inspections.slice(0, 2).map((ins) => (
                <div key={ins.id} className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-100">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-emerald-900">
                      {formatTraceDate(ins.inspection_date)}
                    </span>
                    {ins.health_status && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        {ins.health_status}
                      </span>
                    )}
                  </div>
                  <div className="text-neutral-700 space-y-0.5">
                    {ins.brood_pattern && <p>Brood: {ins.brood_pattern}</p>}
                    {typeof ins.queen_seen === "boolean" && (
                      <p>Queen: {ins.queen_seen ? "Seen" : "Not seen"}</p>
                    )}
                    {typeof ins.varroa_mite_count === "number" && (
                      <p>Varroa count: {ins.varroa_mite_count}</p>
                    )}
                    {ins.findings && <p className="text-neutral-600 mt-1">{ins.findings}</p>}
                  </div>
                </div>
              ))}
            </div>
          ) : healthSnapshotRows.length > 0 ? (
            <div className="space-y-2 text-xs">
              {healthSnapshotRows.map((h) => (
                <div key={h.label} className="flex justify-between gap-2">
                  <span className="text-neutral-500 font-semibold capitalize">{h.label}</span>
                  <span className="text-neutral-900 font-bold text-right">{h.value}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-neutral-500 italic">
              <Activity className="h-3.5 w-3.5 mt-0.5 shrink-0 text-neutral-400" />
              <span>No formal inspection logs recorded in BeeYield Dashboard for this hive yet.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BatchDashboardDataPanel;

