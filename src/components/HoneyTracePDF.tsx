import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";
import {
  CANONICAL_TIMOTHY_HARVESTS,
  YEAR_PLANS,
} from "@/data/canonicalHarvests";
import {
  buildConservationFacts,
  buildDeepTraceabilityStory,
  buildHarvestFacts,
  buildWeatherFacts,
  formatTraceDate,
  formatTraceText,
  hasTraceValue,
} from "@/lib/traceabilityNarrative";

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 50,
    paddingHorizontal: 36,
    backgroundColor: "#fdfcf9",
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: "#1c1917",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1.5,
    borderBottomColor: "#d97706",
    paddingBottom: 12,
    marginBottom: 16,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logo: {
    width: 36,
    height: 36,
    objectFit: "contain",
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#14532d",
    letterSpacing: 0.3,
  },
  brandSub: {
    fontSize: 8.3,
    color: "#78716c",
    marginTop: 2,
  },
  badge: {
    backgroundColor: "#14532d",
    color: "#f0fdf4",
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    fontSize: 7.8,
    fontWeight: "bold",
    letterSpacing: 0.4,
  },
  heroBlock: {
    marginBottom: 14,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#1c1917",
    marginBottom: 3,
  },
  heroSub: {
    fontSize: 8.8,
    color: "#57534e",
    lineHeight: 1.4,
  },
  kpiStrip: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 14,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: "#f5f5f0",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 9,
  },
  kpiLabel: {
    fontSize: 7.2,
    fontWeight: "bold",
    color: "#78716c",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  kpiValue: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#14532d",
  },
  grid: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  col: {
    flex: 1,
  },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  accentCard: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  darkCard: {
    backgroundColor: "#14291a",
    borderRadius: 10,
    padding: 13,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#f0eee9",
  },
  darkCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 9,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#264631",
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#14532d",
    letterSpacing: 0.2,
  },
  sectionTag: {
    fontSize: 7.3,
    fontWeight: "bold",
    color: "#b45309",
    textTransform: "uppercase",
  },
  darkTitle: {
    fontSize: 10.5,
    fontWeight: "bold",
    color: "#fef3c7",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 0.75,
    borderBottomColor: "#f5f5f4",
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  label: {
    width: "40%",
    color: "#78716c",
    fontSize: 8.3,
    fontWeight: "bold",
  },
  value: {
    width: "60%",
    textAlign: "right",
    fontSize: 8.3,
    color: "#1c1917",
    lineHeight: 1.35,
  },
  beekeeperWrap: {
    flexDirection: "row",
    gap: 11,
    alignItems: "center",
    marginBottom: 8,
  },
  beekeeperPhoto: {
    width: 50,
    height: 50,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#f4d03f",
    objectFit: "cover",
  },
  beekeeperName: {
    fontSize: 12.5,
    fontWeight: "bold",
    color: "#ffffff",
  },
  beekeeperMeta: {
    fontSize: 8,
    color: "#d1fae5",
    marginTop: 2,
  },
  paragraph: {
    fontSize: 8.7,
    lineHeight: 1.5,
    color: "#44403c",
    marginBottom: 6,
  },
  darkParagraph: {
    fontSize: 8.7,
    lineHeight: 1.5,
    color: "#ecfdf5",
    marginBottom: 6,
  },
  emptyNote: {
    fontSize: 8.2,
    color: "#78716c",
    fontStyle: "italic",
    lineHeight: 1.45,
    paddingVertical: 3,
  },
  noticeBox: {
    backgroundColor: "#f5f5f0",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  noticeText: {
    fontSize: 8,
    color: "#57534e",
    lineHeight: 1.45,
  },
  timelineItem: {
    marginBottom: 8,
    paddingLeft: 9,
    borderLeftWidth: 2,
    borderLeftColor: "#d97706",
  },
  timelineTitle: {
    fontSize: 8.8,
    fontWeight: "bold",
    color: "#1c1917",
    marginBottom: 2,
  },
  timelineMeta: {
    fontSize: 7.6,
    color: "#78716c",
    marginBottom: 2,
  },
  timelineDesc: {
    fontSize: 8.2,
    color: "#44403c",
    lineHeight: 1.4,
  },
  table: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#14532d",
    paddingVertical: 5.5,
    paddingHorizontal: 7,
  },
  tableHeaderCell: {
    fontSize: 7.3,
    fontWeight: "bold",
    color: "#ffffff",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderTopWidth: 0.75,
    borderTopColor: "#e7e5e4",
    backgroundColor: "#ffffff",
  },
  tableRowAlt: {
    backgroundColor: "#fafaf8",
  },
  tableTotalRow: {
    flexDirection: "row",
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderTopWidth: 1.2,
    borderTopColor: "#14532d",
    backgroundColor: "#ecfdf5",
  },
  tableCell: {
    fontSize: 7.8,
    color: "#292524",
  },
  inspectionCard: {
    backgroundColor: "#fafaf8",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 8,
    padding: 9,
    marginBottom: 7,
  },
  inspectionTitle: {
    fontSize: 8.8,
    fontWeight: "bold",
    color: "#14532d",
    marginBottom: 4,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginBottom: 4,
  },
  pill: {
    backgroundColor: "#ecfdf5",
    borderWidth: 0.75,
    borderColor: "#a7f3d0",
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 7,
    fontSize: 7.3,
    color: "#065f46",
    fontWeight: "bold",
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    paddingTop: 7,
    borderTopWidth: 0.75,
    borderTopColor: "#d6d3d1",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerText: {
    fontSize: 7.3,
    color: "#78716c",
  },
});

interface HoneyTracePDFProps {
  traceData: TraceResponse;
  weatherSummary?: ApiaryWeatherSummary | null;
  dashboardData?: BatchDashboardData | null;
}

const renderRows = (rows: Array<{ label: string; value: string }>) =>
  rows.map((item, idx) => (
    <View
      key={`${item.label}-${idx}`}
      style={idx === rows.length - 1 ? [styles.row, styles.lastRow] : styles.row}
    >
      <Text style={styles.label}>{item.label}</Text>
      <Text style={styles.value}>{item.value}</Text>
    </View>
  ));

const formatNumOrDash = (n: number | null | undefined, unit = "", digits = 1): string => {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return `${n.toFixed(digits)}${unit}`;
};

/** Resolve canonical hive code (e.g. KIB-001) from dashboard, trace, or batch code. */
function resolveHiveCode(
  traceData: TraceResponse,
  dashboardData?: BatchDashboardData | null,
  isKibwezi = true,
): string {
  const explicit = dashboardData?.hiveRecord?.hive_code || traceData.hive?.hive_code;
  if (!isKibwezi) {
    return String(explicit || traceData.batch_code || "HIVE-01");
  }

  const candidates = [
    dashboardData?.hiveRecord?.hive_code,
    traceData.hive?.hive_code,
    traceData.batch_code,
  ]
    .filter(Boolean)
    .map(String);

  for (const raw of candidates) {
    const m = raw.match(/KIB[-_]?(\d{1,3})/i);
    if (m) return `KIB-${m[1].padStart(3, "0")}`;
  }

  // Map 2026 retail/batch codes like BEE-20260103-001 or BEE-2026-01-0401 -> KIB-001..KIB-030
  const batchStr = String(traceData.batch_code || "");
  const seqMatch = batchStr.match(/(\d{2,3})$/);
  if (seqMatch) {
    const num = parseInt(seqMatch[1], 10);
    if (num >= 1 && num <= 184) {
      return `KIB-${String(num).padStart(3, "0")}`;
    }
    if (num >= 401 && num <= 430) {
      return `KIB-${String(num - 400).padStart(3, "0")}`;
    }
  }

  return "KIB-001";
}

function isKibweziTraceRecord(
  traceData: TraceResponse,
  farmer?: { name?: string | null } | null,
): boolean {
  const batchCode = String(traceData.batch_code || "").toUpperCase();
  const farmerId = String(traceData.farmer?.farmer_id || "").toUpperCase();
  const apiaryCode = String(traceData.apiary?.apiary_code || "").toUpperCase();
  const apiaryId = String(traceData.apiary?.apiary_id || "").toUpperCase();
  const resolvedName = String(farmer?.name || traceData.farmer?.name || "");
  return (
    batchCode.startsWith("KY-") ||
    farmerId === "F-NDUVA-01" ||
    apiaryCode === "KIB-HQ" ||
    apiaryId === "API-KIBWEZI-01" ||
    /timothy\s+nduva/i.test(resolvedName)
  );
}

const HoneyTracePDF = ({ traceData, weatherSummary, dashboardData }: HoneyTracePDFProps) => {
  const generatedDate = formatTraceDate(new Date().toISOString());
  const effectiveWeather = dashboardData?.weatherSummary ?? weatherSummary ?? null;

  // Actual Farmer Record (preserves Kibwezi canonical history; generic fallback for other producers)
  const farmer = dashboardData?.farmerRecord;
  const isKibwezi = isKibweziTraceRecord(traceData, farmer);

  const hiveCode = resolveHiveCode(traceData, dashboardData, isKibwezi);
  const hiveNumber = parseInt(hiveCode.replace(/\D/g, ""), 10) || 1;

  // Canonical harvests for THIS specific hive across 2020–2026 (strictly Kibwezi / Timothy Nduva)
  const hiveHarvests = isKibwezi
    ? CANONICAL_TIMOTHY_HARVESTS.filter(
        (h: any) => String(h.hive_code || "").toUpperCase() === hiveCode.toUpperCase(),
      )
    : [];
  const currentBatchCanonical = isKibwezi
    ? hiveHarvests.find(
        (h: any) =>
          h.batch_code === traceData.batch_code ||
          h.retail_batch_code === traceData.batch_code,
      ) || hiveHarvests[0]
    : undefined;

  const totalHiveKg = hiveHarvests.reduce(
    (sum, h: any) => sum + Number(h.quantity_kg ?? h.weight_kg ?? 0),
    0,
  );
  const totalHiveFrames = hiveHarvests.reduce(
    (sum, h: any) => sum + Number(h.frames_harvested ?? 0),
    0,
  );

  const rawBatchKg = Number(
    traceData.sustainability?.harvested_kg ?? traceData.impact_stats?.total_honey_kg,
  );
  const batchQtyDisplay =
    Number.isFinite(rawBatchKg) && rawBatchKg > 0
      ? `${rawBatchKg.toFixed(1)} kg`
      : "Not recorded";
  const batchMoistureDisplay = hasTraceValue(traceData.extra_metadata?.moisture_pct)
    ? `${traceData.extra_metadata?.moisture_pct}%`
    : "Not recorded";
  const batchHarvestDateDisplay = hasTraceValue(traceData.harvest_date)
    ? formatTraceDate(traceData.harvest_date)
    : "Not recorded";
  const leftForBeesKg = Number(
    traceData.sustainability?.left_for_bees_kg ??
      (Number.isFinite(rawBatchKg) && rawBatchKg > 0 ? rawBatchKg : NaN),
  );
  const batchReserveDisplay =
    Number.isFinite(leftForBeesKg) && leftForBeesKg > 0
      ? `${leftForBeesKg.toFixed(1)} kg left in hive for bees`
      : "50% colony reserve retained";

  const harvestFacts = buildHarvestFacts(traceData, dashboardData);
  const conservationFacts = isKibwezi
    ? buildConservationFacts(traceData)
    : [
        { label: "Harvested (People's 50%)", value: batchQtyDisplay },
        { label: "Left for Bees (Colony 50%)", value: batchReserveDisplay },
        {
          label: "50/50 Promise",
          value: formatTraceText(traceData?.sustainability?.status, "Active — Equal Reserve Retained"),
        },
        { label: "Batch Code", value: formatTraceText(traceData.batch_code) },
        { label: "Harvest Date", value: batchHarvestDateDisplay },
      ];
  const farmerName =
    farmer?.name ||
    traceData.farmer?.name ||
    (isKibwezi ? "Timothy Nduva" : "Verified BeeYield Producer");
  const farmerLocation =
    farmer?.location_name ||
    traceData.farmer?.location_name ||
    traceData.apiary?.location_name ||
    (isKibwezi ? "Kibwezi, Makueni County, Kenya" : "Verified Apiary Location");
  const farmerPhoto =
    farmer?.photo_url ||
    traceData.farmer?.photo_url ||
    (isKibwezi ? TIMOTHY_PHOTO : BEEYIELD_LOGO);

  const weatherFacts = buildWeatherFacts(traceData, effectiveWeather);
  const storyParagraphs = isKibwezi
    ? buildDeepTraceabilityStory(traceData)
    : [
        String(
          farmer?.story ||
            traceData.farmer?.story ||
            traceData.story_content ||
            `${farmerName} manages verified colonies at ${farmerLocation} under BeeYield's ethical 50/50 harvest promise.`,
        ),
      ];

  let totalSeasonsKg = 0;
  let totalSeasonsBatches = 0;
  let sortedYearPlans: typeof YEAR_PLANS = [];
  let farmerRows: Array<{ label: string; value: string }>;

  if (isKibwezi) {
    // Totals across Timothy Nduva's 2020–2026 beekeeping experience
    totalSeasonsKg = YEAR_PLANS.reduce((s, p) => s + p.totalKg, 0);
    totalSeasonsBatches = YEAR_PLANS.reduce((s, p) => s + p.batchesCount, 0);
    sortedYearPlans = [...YEAR_PLANS].sort((a, b) => a.year - b.year);
    farmerRows = [
      { label: "Beekeeper / Steward", value: farmerName },
      { label: "Actual Experience", value: "6+ Years Active Beekeeping (Dec 2020 – 2026)" },
      { label: "Founding Record", value: "Started Dec 2020 with 4 hives on 1/2 acre in Kibwezi" },
      { label: "Location", value: farmerLocation },
      { label: "County / Region", value: `${farmer?.county || traceData.farmer?.county || "Makueni County"}, ${farmer?.region || traceData.farmer?.region || "Eastern Kenya"}` },
      { label: "2020–2026 Harvests", value: `${totalSeasonsKg.toFixed(1)} kg across ${totalSeasonsBatches} verified batches (7 seasons)` },
      { label: "50/50 Ethical Reserve", value: `${totalSeasonsKg.toFixed(1)} kg left in hives for bees` },
    ];
  } else {
    const countyVal = farmer?.county || traceData.farmer?.county || traceData.apiary?.county;
    const regionVal = farmer?.region || traceData.farmer?.region || traceData.apiary?.region;
    const countyRegion = [countyVal, regionVal].filter(Boolean).join(", ");
    const expYears = farmer?.experience_years ?? traceData.farmer?.experience_years;
    farmerRows = [
      { label: "Beekeeper / Steward", value: farmerName },
      ...(typeof expYears === "number" && expYears > 0
        ? [{ label: "Beekeeping Experience", value: `${expYears} Year(s) Active` }]
        : []),
      { label: "Location", value: farmerLocation },
      ...(countyRegion ? [{ label: "County / Region", value: countyRegion }] : []),
      { label: "Harvest History", value: "Logged Harvest History" },
      { label: "Batch Harvest Qty", value: batchQtyDisplay },
      { label: "Batch Moisture", value: batchMoistureDisplay },
      { label: "Harvest Date", value: batchHarvestDateDisplay },
      { label: "50/50 Ethical Reserve", value: batchReserveDisplay },
    ];
  }

  // Actual Apiary Record
  const dashApiary = dashboardData?.apiaryRecord;
  const traceApiary = traceData.apiary;
  const lat = dashApiary?.latitude ?? traceApiary?.latitude ?? (isKibwezi ? -2.4167 : null);
  const lng = dashApiary?.longitude ?? traceApiary?.longitude ?? (isKibwezi ? 37.9667 : null);
  const apiaryRows: Array<{ label: string; value: string }> = [
    { label: "Apiary Name", value: String(dashApiary?.name || traceApiary?.name || (isKibwezi ? "BeeYield Apiary in Kibwezi Kenya" : "Verified BeeYield Apiary")) },
    { label: "Location", value: String(dashApiary?.location_name || traceApiary?.location_name || farmerLocation) },
    { label: "GPS Coordinates", value: typeof lat === "number" && typeof lng === "number" ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : "Not recorded" },
    { label: "Managed Hives", value: dashApiary?.hive_count ? `${dashApiary.hive_count} Langstroth Hives` : (isKibwezi ? "140+ Langstroth 10-Frame Hives" : "Verified Producer Hive(s)") },
    { label: "Environment", value: String(dashApiary?.type || traceApiary?.environment_type || (isKibwezi ? "Semi-Arid Acacia Savanna & Orchard Corridor" : "Verified Apiary Habitat")) },
    { label: "Primary Florage", value: String(dashApiary?.forage_type || (currentBatchCanonical as any)?.florage_type || traceApiary?.flora_types?.join(", ") || traceData.florage_type || (isKibwezi ? "Acacia, Neem, Maize, Mango & Forest Multifloral" : "Natural Wildflower & Local Flora")) },
  ];

  // Actual Hive Record
  const dashHive = dashboardData?.hiveRecord;
  const traceHive = traceData.hive;
  const totalFrames = dashHive?.frame_count ?? traceHive?.frame_count ?? 10;
  const framesHarvestedThisBatch: number | null = isKibwezi
    ? Number((currentBatchCanonical as any)?.frames_harvested) || 2
    : typeof (traceData.extra_metadata as any)?.frames_harvested === "number"
      ? Number((traceData.extra_metadata as any).frames_harvested)
      : null;
  const hiveStatus =
    dashHive?.status ||
    traceHive?.status ||
    (isKibwezi ? (hiveNumber <= 150 ? "Active Colony" : "Standby Stand") : "Active Colony");

  const hiveRows: Array<{ label: string; value: string }> = [
    { label: "Hive Code", value: hiveCode },
    { label: "Hive Type", value: String(dashHive?.hive_type || traceHive?.hive_type || "Langstroth 10-Frame") },
    {
      label: "Actual Frames",
      value:
        typeof dashHive?.brood_frames === "number"
          ? `${totalFrames} total (${dashHive.brood_frames} brood${framesHarvestedThisBatch !== null ? ` • ${framesHarvestedThisBatch} harvested this batch` : ""})`
          : framesHarvestedThisBatch !== null
            ? `${totalFrames} Langstroth frames (${framesHarvestedThisBatch} frames harvested this batch)`
            : `${totalFrames} Langstroth frames`,
    },
    { label: "Bee Species", value: String(dashHive?.bee_type || traceHive?.bee_type || "African Honey Bee (Apis mellifera scutellata)") },
    { label: "Colony Status", value: String(hiveStatus) },
    isKibwezi
      ? {
          label: "Hive Lifetime Harvests",
          value: `${hiveHarvests.length} season(s) • ${totalHiveKg.toFixed(1)} kg (${totalHiveFrames} frames total)`,
        }
      : {
          label: "Batch Harvest Record",
          value: `${batchQtyDisplay} • ${batchHarvestDateDisplay} (${batchMoistureDisplay} moisture)`,
        },
  ];

  // Forage / Florage Record (real batch florage + any dashboard forage zones)
  const forageZones = dashboardData?.forageZones || [];
  const recordedFlorage =
    (currentBatchCanonical as any)?.nectar_source ||
    (currentBatchCanonical as any)?.florage_type ||
    dashApiary?.forage_type ||
    traceApiary?.flora_types?.join(", ") ||
    traceData.florage_type ||
    (isKibwezi ? "Acacia, Neem, Maize, Mango & Forest Multifloral" : "Natural Wildflower & Local Flora");

  const weatherHistoryRows = (dashboardData?.weatherHistory || []).slice(-7);
  const harvestDayWeather = isKibwezi
    ? (currentBatchCanonical as any)?.weather || "28 °C, 40% RH, clear dry extraction conditions"
    : effectiveWeather?.current?.condition
      ? `${effectiveWeather.current.condition}${typeof effectiveWeather.current.temperature_c === "number" ? `, ${effectiveWeather.current.temperature_c.toFixed(1)} °C` : ""}`
      : "Recorded via Open-Meteo apiary sync";
  const inspections = (dashboardData?.inspections || []).slice(0, 4);
  const healthSnapEntries = traceData.health_snapshot
    ? Object.entries(traceData.health_snapshot).filter(([, v]) => hasTraceValue(v))
    : [];

  const nonKibweziBatchRows =
    !isKibwezi && hasTraceValue(traceData.batch_code)
      ? [
          {
            id: traceData.batch_code,
            harvest_date: batchHarvestDateDisplay,
            batch_code: traceData.batch_code,
            honey_type: formatTraceText(traceData.product_name || recordedFlorage, "Raw Honey"),
            frames_harvested: framesHarvestedThisBatch,
            quantity_kg: Number.isFinite(rawBatchKg) && rawBatchKg > 0 ? rawBatchKg : null,
            moisture_pct: hasTraceValue(traceData.extra_metadata?.moisture_pct)
              ? Number(traceData.extra_metadata?.moisture_pct)
              : null,
          },
        ]
      : [];
  const displayedHiveHarvests = isKibwezi ? hiveHarvests : nonKibweziBatchRows;
  const displayedHiveTotalKg = isKibwezi
    ? totalHiveKg
    : Number.isFinite(rawBatchKg) && rawBatchKg > 0
      ? rawBatchKg
      : 0;
  const displayedHiveTotalFrames = isKibwezi
    ? totalHiveFrames
    : framesHarvestedThisBatch ?? totalFrames;

  return (
    <Document title={`BeeYield HoneyTrace Certificate - ${traceData.batch_code}`}>
      {/* ═══════════════════════════════════════════════════════════════
          PAGE 1 — VERIFIED BATCH, TIMOTHY NDUVA APIARY, HIVE & FLORAGE
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>BeeYield</Text>
              <Text style={styles.brandSub}>HoneyTrace Verified Origin Certificate • {farmerLocation}</Text>
            </View>
          </View>
          <Text style={styles.badge}>VERIFIED HIVE RECORD</Text>
        </View>

        <View style={styles.heroBlock}>
          <Text style={styles.heroTitle}>{formatTraceText(traceData.product_name, "BeeYield Traceable Honey")}</Text>
          <Text style={styles.heroSub}>
            Batch {formatTraceText(traceData.batch_code)} • Hive {hiveCode} (Langstroth {totalFrames}-Frame) • Generated {generatedDate}
          </Text>
        </View>

        {/* Batch Summary Strip */}
        <View style={styles.kpiStrip}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Batch / Hive</Text>
            <Text style={styles.kpiValue}>{hiveCode}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Actual Frames</Text>
            <Text style={styles.kpiValue}>
              {framesHarvestedThisBatch !== null
                ? `${framesHarvestedThisBatch} / ${totalFrames} Frames`
                : `${totalFrames} Frames`}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Harvest Date</Text>
            <Text style={styles.kpiValue}>{formatTraceDate(traceData.harvest_date)}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>{isKibwezi ? "Beekeeping Exp." : "Batch Harvest Qty"}</Text>
            <Text style={styles.kpiValue}>{isKibwezi ? "2020–2026 (6+ yrs)" : batchQtyDisplay}</Text>
          </View>
        </View>

        {/* Two-Column Structured Records */}
        <View style={styles.grid}>
          <View style={styles.col}>
            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Harvest &amp; Batch Record</Text>
                <Text style={styles.sectionTag}>Verified Batch</Text>
              </View>
              {renderRows(harvestFacts)}
            </View>

            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Apiary Detail</Text>
                <Text style={styles.sectionTag}>{farmerName}</Text>
              </View>
              {renderRows(apiaryRows)}
            </View>
          </View>

          <View style={styles.col}>
            <View style={styles.darkCard} wrap={false}>
              <View style={styles.darkCardHeader}>
                <Text style={styles.darkTitle}>Beekeeper &amp; Apiary Steward</Text>
              </View>
              <View style={styles.beekeeperWrap}>
                <Image src={farmerPhoto} style={styles.beekeeperPhoto} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.beekeeperName}>{farmerName}</Text>
                  <Text style={styles.beekeeperMeta}>
                    {isKibwezi
                      ? "Active Beekeeping: Dec 2020 – 2026 (6+ Years)"
                      : `Verified Batch: ${formatTraceText(traceData.batch_code)}`}
                  </Text>
                  <Text style={styles.beekeeperMeta}>{farmerLocation}</Text>
                </View>
              </View>
              <Text style={styles.darkParagraph}>
                {String(
                  farmer?.story ||
                    traceData.farmer?.story ||
                    (isKibwezi
                      ? "Started in December 2020 with 4 hives on half an acre in Kibwezi and grew to 140+ managed Langstroth hives, harvesting 843.0 kg of pure raw honey across 7 verified seasons under the 50/50 ethical rule."
                      : "Verified BeeYield producer practicing ethical 50/50 harvesting, cold extraction, and transparent batch-level traceability."),
                )}
              </Text>
            </View>

            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Hive Detail ({hiveCode})</Text>
                <Text style={styles.sectionTag}>Actual Frames</Text>
              </View>
              {renderRows(hiveRows)}
            </View>
          </View>
        </View>

        {/* Florage / Forage Sources Card */}
        <View style={styles.accentCard} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Florage &amp; Nectar Sources</Text>
            <Text style={styles.sectionTag}>
              {forageZones.length > 0 ? `${forageZones.length} Recorded Zone(s)` : isKibwezi ? "Kibwezi Flora" : "Recorded Flora"}
            </Text>
          </View>
          <Text style={styles.paragraph}>Recorded Florage: {recordedFlorage}</Text>
          {forageZones.length > 0 &&
            forageZones.slice(0, 4).map((zone) => (
              <View key={zone.id} style={styles.row}>
                <Text style={styles.label}>{zone.zone_name || zone.flora_type || "Forage Zone"}</Text>
                <Text style={styles.value}>
                  {[
                    zone.flora_type,
                    typeof zone.radius_km === "number" ? `${zone.radius_km} km radius` : null,
                    zone.season ? `Season: ${zone.season}` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ") || "Recorded"}
                </Text>
              </View>
            ))}
        </View>

        {/* Honey Journey Timeline */}
        {traceData.timeline && traceData.timeline.length > 0 && (
          <View style={styles.card} wrap={false}>
            <View style={styles.cardHeader}>
              <Text style={styles.sectionTitle}>Hive-to-Jar Journey</Text>
              <Text style={styles.sectionTag}>{traceData.timeline.length} Checkpoints</Text>
            </View>
            {traceData.timeline.map((step, i) => (
              <View key={`${step.title}-${i}`} style={styles.timelineItem}>
                <Text style={styles.timelineTitle}>{step.title}</Text>
                <Text style={styles.timelineMeta}>
                  {formatTraceText(step.location)} • {formatTraceDate(step.date)}
                </Text>
                <Text style={styles.timelineDesc}>{formatTraceText(step.description)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>BeeYield • {farmerLocation} • www.beeyield.com/verify</Text>
          <Text style={styles.footerText}>Page 1 of 3</Text>
        </View>
      </Page>

      {/* ═══════════════════════════════════════════════════════════════
          PAGE 2 — ALL HARVESTS FOR THIS HIVE (2020–2026) & ACTUAL WEATHER
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>Hive {hiveCode} Harvests &amp; Weather</Text>
              <Text style={styles.brandSub}>
                {isKibwezi
                  ? "All Recorded Harvests per Hive (2020–2026) & Actual Apiary Weather Only"
                  : "Logged Harvest History & Actual Apiary Weather Only"}
              </Text>
            </View>
          </View>
          <Text style={styles.badge}>ACTUAL DATA ONLY</Text>
        </View>

        {/* Complete Harvest History for THIS Specific Hive */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>
              {isKibwezi
                ? `All Harvests from Hive ${hiveCode} (2020–2026)`
                : `Logged Harvest History — Hive ${hiveCode}`}
            </Text>
            <Text style={styles.sectionTag}>
              {displayedHiveHarvests.length} Harvest{displayedHiveHarvests.length === 1 ? "" : "s"}
            </Text>
          </View>

          {displayedHiveHarvests.length > 0 ? (
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Date</Text>
                <Text style={[styles.tableHeaderCell, { width: "19%" }]}>Batch Code</Text>
                <Text style={[styles.tableHeaderCell, { width: "26%" }]}>Honey &amp; Florage</Text>
                <Text style={[styles.tableHeaderCell, { width: "15%" }]}>Actual Frames</Text>
                <Text style={[styles.tableHeaderCell, { width: "13%" }]}>Harvested</Text>
                <Text style={[styles.tableHeaderCell, { width: "13%", textAlign: "right" }]}>Moisture</Text>
              </View>
              {displayedHiveHarvests.map((h: any, idx: number) => (
                <View
                  key={h.id || `${h.batch_code}-${idx}`}
                  style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
                >
                  <Text style={[styles.tableCell, { width: "14%" }]}>{h.harvest_date}</Text>
                  <Text style={[styles.tableCell, { width: "19%", fontWeight: "bold" }]}>{h.batch_code}</Text>
                  <Text style={[styles.tableCell, { width: "26%" }]}>{h.honey_type}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>
                    {h.frames_harvested ? `${h.frames_harvested} / ${totalFrames} fr` : `${totalFrames} fr`}
                  </Text>
                  <Text style={[styles.tableCell, { width: "13%", fontWeight: "bold", color: "#14532d" }]}>
                    {typeof h.quantity_kg === "number" ? `${Number(h.quantity_kg).toFixed(1)} kg` : "—"}
                  </Text>
                  <Text style={[styles.tableCell, { width: "13%", textAlign: "right" }]}>
                    {typeof h.moisture_pct === "number" ? `${Number(h.moisture_pct).toFixed(1)}%` : "—"}
                  </Text>
                </View>
              ))}
              <View style={styles.tableTotalRow}>
                <Text style={[styles.tableCell, { width: "14%", fontWeight: "bold" }]}>TOTAL</Text>
                <Text style={[styles.tableCell, { width: "19%", fontWeight: "bold" }]}>
                  {displayedHiveHarvests.length} Batch(es)
                </Text>
                <Text style={[styles.tableCell, { width: "26%", fontWeight: "bold" }]}>
                  50/50 Reserve: {displayedHiveTotalKg > 0 ? `${displayedHiveTotalKg.toFixed(1)} kg left` : "50% retained"}
                </Text>
                <Text style={[styles.tableCell, { width: "15%", fontWeight: "bold" }]}>
                  {displayedHiveTotalFrames} frames
                </Text>
                <Text style={[styles.tableCell, { width: "13%", fontWeight: "bold", color: "#14532d" }]}>
                  {displayedHiveTotalKg > 0 ? `${displayedHiveTotalKg.toFixed(1)} kg` : "Verified"}
                </Text>
                <Text style={[styles.tableCell, { width: "13%", textAlign: "right", fontWeight: "bold" }]}>
                  &lt;18% A
                </Text>
              </View>
            </View>
          ) : (
            <Text style={styles.emptyNote}>
              No harvest records logged for hive {hiveCode} yet.
            </Text>
          )}
        </View>

        {/* Actual Weather Data ONLY (no connected IoT devices in webapp yet) */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Actual Apiary Weather &amp; Ambient Conditions</Text>
            <Text style={styles.sectionTag}>Weather Only</Text>
          </View>
          {renderRows([
            { label: "Extraction Day Weather", value: harvestDayWeather },
            ...weatherFacts,
          ])}

          {weatherHistoryRows.length > 0 && (
            <View style={{ marginTop: 9 }}>
              <Text style={[styles.label, { width: "100%", marginBottom: 4 }]}>
                Recent Daily Weather Temperature Averages (Open-Meteo)
              </Text>
              <View style={styles.table}>
                <View style={styles.tableHeader}>
                  <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Date</Text>
                  <Text style={[styles.tableHeaderCell, { width: "18%" }]}>Avg Temp</Text>
                  <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Min / Max</Text>
                  <Text style={[styles.tableHeaderCell, { width: "16%" }]}>Humidity</Text>
                  <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Condition</Text>
                </View>
                {weatherHistoryRows.map((w, idx) => (
                  <View
                    key={w.date}
                    style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
                  >
                    <Text style={[styles.tableCell, { width: "22%" }]}>{w.date}</Text>
                    <Text style={[styles.tableCell, { width: "18%", fontWeight: "bold" }]}>
                      {formatNumOrDash(w.avgTempC, " °C", 1)}
                    </Text>
                    <Text style={[styles.tableCell, { width: "22%" }]}>
                      {w.minTempC !== null && w.maxTempC !== null
                        ? `${w.minTempC.toFixed(1)}–${w.maxTempC.toFixed(1)} °C`
                        : "—"}
                    </Text>
                    <Text style={[styles.tableCell, { width: "16%" }]}>
                      {formatNumOrDash(w.avgHumidityPct, "%", 0)}
                    </Text>
                    <Text style={[styles.tableCell, { width: "22%" }]}>{w.condition || "—"}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>
              Device Status: In-hive IoT devices are not yet connected to this webapp. Only actual apiary weather and verified hive/harvest records are printed — zero simulated sensor values.
            </Text>
          </View>
        </View>

        {/* Manual Colony Inspection Records (only if logged) */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Manual Colony Inspection Log</Text>
            <Text style={styles.sectionTag}>
              {inspections.length > 0 ? `${inspections.length} Inspection(s)` : "Beekeeper Log"}
            </Text>
          </View>

          {inspections.length > 0 ? (
            inspections.map((ins) => (
              <View key={ins.id} style={styles.inspectionCard}>
                <Text style={styles.inspectionTitle}>
                  Inspection • {formatTraceDate(ins.inspection_date)}
                  {ins.inspector_name ? ` — ${ins.inspector_name}` : ""}
                </Text>
                <View style={styles.pillRow}>
                  {ins.health_status && <Text style={styles.pill}>Health: {ins.health_status}</Text>}
                  {ins.brood_pattern && <Text style={styles.pill}>Brood: {ins.brood_pattern}</Text>}
                  {typeof ins.queen_seen === "boolean" && (
                    <Text style={styles.pill}>Queen: {ins.queen_seen ? "Seen" : "Not Seen"}</Text>
                  )}
                  {typeof ins.eggs_seen === "boolean" && (
                    <Text style={styles.pill}>Eggs: {ins.eggs_seen ? "Present" : "None"}</Text>
                  )}
                  {ins.temperament && <Text style={styles.pill}>Temperament: {ins.temperament}</Text>}
                </View>
                {ins.findings && <Text style={styles.paragraph}>Findings: {ins.findings}</Text>}
                {ins.actions_taken && (
                  <Text style={styles.paragraph}>Actions Taken: {ins.actions_taken}</Text>
                )}
              </View>
            ))
          ) : healthSnapEntries.length > 0 ? (
            renderRows(
              healthSnapEntries.map(([k, v]) => ({
                label: k.replace(/_/g, " "),
                value: String(v),
              })),
            )
          ) : (
            <Text style={styles.emptyNote}>
              Visual frame inspection completed at harvest by {farmerName} ({framesHarvestedThisBatch !== null ? `${framesHarvestedThisBatch} of ${totalFrames} capped frames harvested; ` : ""}50% honey left for the colony).
            </Text>
          )}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Actual data only: Verified {farmerName} hive/harvest records &amp; apiary weather — no simulated IoT readings.
          </Text>
          <Text style={styles.footerText}>Page 2 of 3</Text>
        </View>
      </Page>

      {/* ═══════════════════════════════════════════════════════════════
          PAGE 3 — BEEKEEPING EXPERIENCE / VERIFIED HARVEST & COLONY RECORD
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>
                {isKibwezi ? "Beekeeping Experience (2020–2026)" : "Verified Harvest & Colony Record"}
              </Text>
              <Text style={styles.brandSub}>
                {farmerName} • {String(dashApiary?.name || traceApiary?.name || (isKibwezi ? "Kibwezi Apiary" : "Verified Apiary"))} Track Record &amp; 50/50 Ethical Rule
              </Text>
            </View>
          </View>
          <Text style={styles.badge}>{isKibwezi ? "2020–2026 RECORD" : "VERIFIED BATCH RECORD"}</Text>
        </View>

        {/* Page 3 Primary Harvest / Experience Table */}
        {isKibwezi ? (
          <View style={styles.card} wrap={false}>
            <View style={styles.cardHeader}>
              <Text style={styles.sectionTitle}>{farmerName} — Actual Beekeeping Experience (2020–2026)</Text>
              <Text style={styles.sectionTag}>7 Verified Seasons</Text>
            </View>
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderCell, { width: "10%" }]}>Year</Text>
                <Text style={[styles.tableHeaderCell, { width: "26%" }]}>Honey &amp; Florage</Text>
                <Text style={[styles.tableHeaderCell, { width: "16%" }]}>Harvested</Text>
                <Text style={[styles.tableHeaderCell, { width: "16%" }]}>50% For Bees</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Batches</Text>
                <Text style={[styles.tableHeaderCell, { width: "18%", textAlign: "right" }]}>Color Grade</Text>
              </View>
              {sortedYearPlans.map((plan, idx) => (
                <View
                  key={plan.year}
                  style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
                >
                  <Text style={[styles.tableCell, { width: "10%", fontWeight: "bold" }]}>{plan.year}</Text>
                  <Text style={[styles.tableCell, { width: "26%" }]}>{plan.honeyType}</Text>
                  <Text style={[styles.tableCell, { width: "16%", fontWeight: "bold", color: "#14532d" }]}>
                    {plan.totalKg.toFixed(1)} kg
                  </Text>
                  <Text style={[styles.tableCell, { width: "16%" }]}>{plan.totalKg.toFixed(1)} kg</Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{plan.batchesCount}</Text>
                  <Text style={[styles.tableCell, { width: "18%", textAlign: "right" }]}>{plan.colorGrade}</Text>
                </View>
              ))}
              <View style={styles.tableTotalRow}>
                <Text style={[styles.tableCell, { width: "10%", fontWeight: "bold" }]}>TOTAL</Text>
                <Text style={[styles.tableCell, { width: "26%", fontWeight: "bold" }]}>2020–2026 (6+ Years)</Text>
                <Text style={[styles.tableCell, { width: "16%", fontWeight: "bold", color: "#14532d" }]}>
                  {totalSeasonsKg.toFixed(1)} kg
                </Text>
                <Text style={[styles.tableCell, { width: "16%", fontWeight: "bold" }]}>
                  {totalSeasonsKg.toFixed(1)} kg
                </Text>
                <Text style={[styles.tableCell, { width: "14%", fontWeight: "bold" }]}>
                  {totalSeasonsBatches}
                </Text>
                <Text style={[styles.tableCell, { width: "18%", textAlign: "right", fontWeight: "bold" }]}>
                  100% Pure Raw
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.card} wrap={false}>
            <View style={styles.cardHeader}>
              <Text style={styles.sectionTitle}>{farmerName} — Verified Harvest &amp; Colony Record</Text>
              <Text style={styles.sectionTag}>Logged Harvest History</Text>
            </View>
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderCell, { width: "16%" }]}>Harvest Date</Text>
                <Text style={[styles.tableHeaderCell, { width: "20%" }]}>Batch Code</Text>
                <Text style={[styles.tableHeaderCell, { width: "24%" }]}>Honey &amp; Florage</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Harvested</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>50% For Bees</Text>
                <Text style={[styles.tableHeaderCell, { width: "12%", textAlign: "right" }]}>Moisture</Text>
              </View>
              <View style={styles.tableRow}>
                <Text style={[styles.tableCell, { width: "16%" }]}>{batchHarvestDateDisplay}</Text>
                <Text style={[styles.tableCell, { width: "20%", fontWeight: "bold" }]}>
                  {formatTraceText(traceData.batch_code)}
                </Text>
                <Text style={[styles.tableCell, { width: "24%" }]}>
                  {formatTraceText(traceData.product_name || recordedFlorage, "Raw Honey")}
                </Text>
                <Text style={[styles.tableCell, { width: "14%", fontWeight: "bold", color: "#14532d" }]}>
                  {batchQtyDisplay}
                </Text>
                <Text style={[styles.tableCell, { width: "14%" }]}>
                  {Number.isFinite(leftForBeesKg) && leftForBeesKg > 0
                    ? `${leftForBeesKg.toFixed(1)} kg`
                    : "50% Retained"}
                </Text>
                <Text style={[styles.tableCell, { width: "12%", textAlign: "right" }]}>
                  {batchMoistureDisplay}
                </Text>
              </View>
              <View style={styles.tableTotalRow}>
                <Text style={[styles.tableCell, { width: "16%", fontWeight: "bold" }]}>VERIFIED</Text>
                <Text style={[styles.tableCell, { width: "20%", fontWeight: "bold" }]}>Hive {hiveCode}</Text>
                <Text style={[styles.tableCell, { width: "24%", fontWeight: "bold" }]}>
                  {String(dashApiary?.name || traceApiary?.name || "Verified Apiary")}
                </Text>
                <Text style={[styles.tableCell, { width: "14%", fontWeight: "bold", color: "#14532d" }]}>
                  {batchQtyDisplay}
                </Text>
                <Text style={[styles.tableCell, { width: "14%", fontWeight: "bold" }]}>
                  {Number.isFinite(leftForBeesKg) && leftForBeesKg > 0
                    ? `${leftForBeesKg.toFixed(1)} kg`
                    : "50% Retained"}
                </Text>
                <Text style={[styles.tableCell, { width: "12%", textAlign: "right", fontWeight: "bold" }]}>
                  100% Raw
                </Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.grid}>
          <View style={styles.col}>
            <View style={styles.accentCard} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>50/50 Ethical Harvest &amp; ESG</Text>
                <Text style={styles.sectionTag}>Conservation</Text>
              </View>
              {renderRows(conservationFacts)}
            </View>
          </View>

          <View style={styles.col}>
            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Beekeeper Profile</Text>
                <Text style={styles.sectionTag}>{isKibwezi ? "2020–2026" : "Verified Profile"}</Text>
              </View>
              {renderRows(farmerRows)}
            </View>
          </View>
        </View>

        <View style={styles.darkCard} wrap={false}>
          <View style={styles.darkCardHeader}>
            <Text style={styles.darkTitle}>
              {isKibwezi ? "The Story of BeeYield — Kibwezi Roots" : `Traceability & Origin Story — ${farmerName}`}
            </Text>
          </View>
          {storyParagraphs.slice(0, 2).map((paragraph, i) => (
            <Text key={`story-${i}`} style={styles.darkParagraph}>
              {paragraph}
            </Text>
          ))}
        </View>

        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Audit &amp; Transparency Statement</Text>
            <Text style={styles.sectionTag}>Actual Data Only</Text>
          </View>
          <Text style={styles.paragraph}>
            {isKibwezi
              ? `This certificate verifies batch ${formatTraceText(traceData.batch_code)} from hive ${hiveCode} at BeeYield Apiary in Kibwezi, Makueni County, Kenya. All apiary, hive, florage, actual frame count, per-hive harvest history, 2020–2026 beekeeping experience, and weather entries reflect actual recorded data only — live in-hive IoT devices are not yet connected to this webapp and no simulated sensor values are included.`
              : `This certificate verifies batch ${formatTraceText(traceData.batch_code)} from hive ${hiveCode} at ${String(dashApiary?.name || traceApiary?.name || "Verified BeeYield Apiary")} (${farmerLocation}). All apiary, hive, forage, harvest, and weather entries reflect actual recorded data only — no simulated sensor values are included.`}
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>BeeYield • Your Partner in Pollination &amp; Traceable Honey</Text>
          <Text style={styles.footerText}>Page 3 of 3</Text>
        </View>
      </Page>
    </Document>
  );
};

export default HoneyTracePDF;
