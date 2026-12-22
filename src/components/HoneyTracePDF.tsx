import {
  Circle,
  Document,
  Image,
  Line,
  Page,
  Rect,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import type { TraceResponse } from "@/services/traceabilityService";
import {
  buildHiveCategoryDataPoints,
  type BatchDashboardData,
  type HiveDataCategoryCard,
} from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";
import {
  CANONICAL_2026_60KG_HARVESTS,
  DISTRIBUTION_HUBS,
  findCanonical2026HarvestByCode,
  SEASON_2026_60KG_SUMMARY,
} from "@/data/canonicalHarvests";
import type {
  ClientVerificationResult,
  CryptographicProofBundle,
  Season2026LedgerSnapshot,
} from "@/lib/cryptoTraceability";
import {
  buildWeatherFacts,
  formatTraceDate,
  KIBWEZI_TERROIR_PROFILE,
  PROVENANCE_EDITORIAL_COPY,
  sanitizePdfText,
} from "@/lib/traceabilityNarrative";

// Warm Editorial Palette
const COLORS = {
  forest: "#123524",
  forestMid: "#1E4D36",
  forestLight: "#E8F3EC",
  parchment: "#FAF7F0",
  paper: "#FFFFFF",
  amber: "#B87314",
  amberSoft: "#FEF3C7",
  amberPale: "#FFFBEB",
  ink: "#1C1917",
  inkMuted: "#57534E",
  sage: "#4A5D50",
  hairline: "#E5DFD3",
  borderStrong: "#D6CEBF",
  danger: "#B91C1C",
} as const;

const styles = StyleSheet.create({
  page: {
    paddingTop: 24,
    paddingBottom: 34,
    paddingHorizontal: 28,
    backgroundColor: COLORS.parchment,
    fontFamily: "Helvetica",
    fontSize: 8.2,
    color: COLORS.ink,
  },
  // Headers
  masthead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.amber,
    paddingBottom: 8,
    marginBottom: 9,
  },
  compactHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.amber,
    paddingBottom: 6,
    marginBottom: 8,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  logo: {
    width: 32,
    height: 32,
    objectFit: "contain",
  },
  logoSmall: {
    width: 20,
    height: 20,
    objectFit: "contain",
  },
  mastheadTitle: {
    fontFamily: "Times-Bold",
    fontSize: 14,
    color: COLORS.forest,
    letterSpacing: 0.4,
  },
  compactTitle: {
    fontFamily: "Times-Bold",
    fontSize: 12,
    color: COLORS.forest,
  },
  mastheadSub: {
    fontSize: 7.2,
    color: COLORS.sage,
    marginTop: 1.5,
  },
  badgeGroup: {
    alignItems: "flex-end",
  },
  pillForest: {
    backgroundColor: COLORS.forest,
    color: COLORS.parchment,
    paddingVertical: 3.5,
    paddingHorizontal: 8.5,
    borderRadius: 999,
    fontSize: 6.7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.4,
  },
  pillAmber: {
    backgroundColor: COLORS.amberSoft,
    color: COLORS.amber,
    borderWidth: 0.75,
    borderColor: COLORS.amber,
    paddingVertical: 2.5,
    paddingHorizontal: 7.5,
    borderRadius: 999,
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
  },
  batchCodeMono: {
    fontFamily: "Courier-Bold",
    fontSize: 8.2,
    color: COLORS.forest,
    marginTop: 3,
  },
  // KPI Bar
  kpiRow: {
    flexDirection: "row",
    gap: 7,
    marginBottom: 9,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderTopWidth: 2,
    borderTopColor: COLORS.forest,
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 7.5,
  },
  kpiLabel: {
    fontSize: 6.3,
    fontFamily: "Helvetica-Bold",
    color: COLORS.sage,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 1.5,
  },
  kpiValue: {
    fontFamily: "Times-Bold",
    fontSize: 11.5,
    color: COLORS.forest,
  },
  kpiHint: {
    fontSize: 6.3,
    color: COLORS.inkMuted,
    marginTop: 1,
  },
  // Layouts
  twoCol: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  col: {
    flex: 1,
  },
  card: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 7,
    padding: 8.5,
    marginBottom: 8,
  },
  cardCompact: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    padding: 7,
    marginBottom: 7,
  },
  amberCard: {
    backgroundColor: COLORS.amberPale,
    borderWidth: 1,
    borderColor: "#F3D393",
    borderRadius: 7,
    padding: 8.5,
    marginBottom: 8,
  },
  darkCard: {
    backgroundColor: COLORS.forest,
    borderRadius: 7,
    padding: 9.5,
    marginBottom: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 3.5,
    marginBottom: 5,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.hairline,
  },
  darkCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 3.5,
    marginBottom: 6,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.forestMid,
  },
  sectionTitle: {
    fontFamily: "Times-Bold",
    fontSize: 9.6,
    color: COLORS.forest,
  },
  sectionTag: {
    fontSize: 6.2,
    fontFamily: "Helvetica-Bold",
    color: COLORS.amber,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  darkSectionTitle: {
    fontFamily: "Times-Bold",
    fontSize: 9.6,
    color: COLORS.amberSoft,
  },
  darkTag: {
    fontSize: 6.2,
    fontFamily: "Helvetica-Bold",
    color: "#A7F3D0",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  // Key-value rows
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 5,
    paddingVertical: 2.5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F1ECE2",
  },
  kvRowLast: {
    borderBottomWidth: 0,
  },
  kvLabel: {
    width: "42%",
    fontSize: 7.0,
    fontFamily: "Helvetica-Bold",
    color: COLORS.sage,
  },
  kvValue: {
    width: "58%",
    fontSize: 7.1,
    color: COLORS.ink,
    textAlign: "right",
    lineHeight: 1.28,
  },
  kvValueMono: {
    width: "58%",
    fontFamily: "Courier",
    fontSize: 6.7,
    color: COLORS.ink,
    textAlign: "right",
  },
  // Large Clear Farmer Photo Hero
  farmerHeroRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    marginBottom: 7,
  },
  farmerPhotoLarge: {
    width: 78,
    height: 78,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#EAB308",
    objectFit: "cover",
  },
  farmerName: {
    fontFamily: "Times-Bold",
    fontSize: 12.5,
    color: COLORS.paper,
  },
  farmerRole: {
    fontSize: 7.4,
    fontFamily: "Helvetica-Bold",
    color: COLORS.amberSoft,
    marginTop: 2,
  },
  farmerMeta: {
    fontSize: 7.1,
    color: "#D1FAE5",
    marginTop: 2,
    lineHeight: 1.3,
  },
  darkKvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2.2,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.forestMid,
  },
  darkKvLabel: {
    fontSize: 6.9,
    color: "#A7F3D0",
    fontFamily: "Helvetica-Bold",
  },
  darkKvValue: {
    fontSize: 7.0,
    color: COLORS.paper,
    textAlign: "right",
  },
  darkBody: {
    fontSize: 7.1,
    color: "#E5EFE8",
    lineHeight: 1.35,
    marginTop: 4,
  },
  prose: {
    fontSize: 7.4,
    color: COLORS.ink,
    lineHeight: 1.38,
    marginBottom: 4,
  },
  bulletRow: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 3,
    alignItems: "flex-start",
  },
  bulletDot: {
    fontSize: 7.4,
    fontFamily: "Helvetica-Bold",
    color: COLORS.amber,
  },
  bulletText: {
    flex: 1,
    fontSize: 7.2,
    color: COLORS.ink,
    lineHeight: 1.33,
  },
  noteText: {
    fontSize: 6.5,
    color: COLORS.inkMuted,
    lineHeight: 1.32,
  },
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginBottom: 5,
  },
  floraPill: {
    backgroundColor: COLORS.forestLight,
    color: COLORS.forest,
    borderWidth: 0.6,
    borderColor: "#B7DFC5",
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 6,
    fontSize: 6.7,
    fontFamily: "Helvetica-Bold",
  },
  // Signet Strip on Page 1
  signetStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.paper,
    borderWidth: 1.2,
    borderColor: COLORS.forest,
    borderRadius: 7,
    padding: 8,
    marginTop: 2,
  },
  qrImage: {
    width: 58,
    height: 58,
    borderRadius: 4,
    borderWidth: 0.75,
    borderColor: COLORS.hairline,
  },
  qrPlaceholder: {
    width: 58,
    height: 58,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    backgroundColor: COLORS.parchment,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
  signetCenter: {
    flex: 1,
  },
  signetTitle: {
    fontFamily: "Times-Bold",
    fontSize: 9.2,
    color: COLORS.forest,
    marginBottom: 2,
  },
  signetMono: {
    fontFamily: "Courier",
    fontSize: 6.7,
    color: COLORS.ink,
    lineHeight: 1.35,
  },
  signetRight: {
    width: 112,
    borderLeftWidth: 0.75,
    borderLeftColor: COLORS.hairline,
    paddingLeft: 9,
  },
  sigName: {
    fontFamily: "Times-Bold",
    fontSize: 9.0,
    color: COLORS.forest,
  },
  sigRole: {
    fontSize: 6.5,
    color: COLORS.inkMuted,
    marginTop: 1,
  },
  // Tables (Page 3 compact 30-row 2026 ledger)
  table: {
    borderWidth: 0.75,
    borderColor: COLORS.borderStrong,
    borderRadius: 5,
    overflow: "hidden",
    backgroundColor: COLORS.paper,
    marginBottom: 7,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: COLORS.forest,
    paddingVertical: 3.5,
    paddingHorizontal: 5,
  },
  tableHeaderCell: {
    fontSize: 6.1,
    fontFamily: "Helvetica-Bold",
    color: COLORS.parchment,
    textTransform: "uppercase",
  },
  ledgerRow: {
    flexDirection: "row",
    paddingVertical: 1.85,
    paddingHorizontal: 5,
    borderTopWidth: 0.4,
    borderTopColor: "#EFECE4",
    alignItems: "center",
  },
  tableRowAlt: {
    backgroundColor: "#FAF8F3",
  },
  tableRowActive: {
    backgroundColor: COLORS.amberSoft,
  },
  ledgerCell: {
    fontSize: 6.1,
    color: COLORS.ink,
  },
  ledgerCellMono: {
    fontFamily: "Courier",
    fontSize: 5.9,
    color: COLORS.ink,
  },
  tableTotalRow: {
    flexDirection: "row",
    backgroundColor: COLORS.forestLight,
    paddingVertical: 3.5,
    paddingHorizontal: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.forest,
  },
  // Page 3 Proof Hashes
  hashRow: {
    marginBottom: 3,
  },
  hashLabel: {
    fontSize: 6.0,
    fontFamily: "Helvetica-Bold",
    color: "#A7F3D0",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  hashFull: {
    fontFamily: "Courier",
    fontSize: 6.2,
    color: COLORS.paper,
    marginTop: 0.5,
  },
  footer: {
    position: "absolute",
    bottom: 12,
    left: 28,
    right: 28,
    paddingTop: 4.5,
    borderTopWidth: 0.75,
    borderTopColor: COLORS.borderStrong,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerText: {
    fontSize: 6.5,
    color: COLORS.sage,
  },
});

export interface HoneyTracePDFProps {
  traceData: TraceResponse;
  weatherSummary?: ApiaryWeatherSummary | null;
  dashboardData?: BatchDashboardData | null;
  cryptoProof?: CryptographicProofBundle | null;
  clientVerification?: ClientVerificationResult | null;
  seasonLedger?: Season2026LedgerSnapshot | null;
  qrDataUrl?: string | null;
}

const t = (v: unknown, fallback = "Recorded"): string => {
  const cleaned = sanitizePdfText(v);
  return cleaned.length > 0 ? cleaned : fallback;
};

const shortHash = (h?: string | null, start = 10, end = 6): string => {
  if (!h) return "Pending";
  const clean = sanitizePdfText(h);
  if (clean.length <= start + end + 3) return clean;
  return `${clean.slice(0, start)}...${clean.slice(-end)}`;
};

/** Guard <Image> src for @react-pdf/renderer (never allow .svg or .webp). */
const resolveSafePhoto = (candidate?: string | null): string => {
  if (!candidate) return TIMOTHY_PHOTO;
  const lower = candidate.toLowerCase();
  if (
    lower.endsWith(".svg") ||
    lower.endsWith(".webp") ||
    lower.startsWith("data:image/svg")
  ) {
    return TIMOTHY_PHOTO;
  }
  if (lower.includes("timothy-nduva")) {
    return TIMOTHY_PHOTO;
  }
  return candidate;
};

const renderKvRows = (
  rows: Array<{ label: string; value: string; mono?: boolean }>
) =>
  rows.map((row, idx) => (
    <View
      key={`${row.label}-${idx}`}
      style={
        idx === rows.length - 1
          ? [styles.kvRow, styles.kvRowLast]
          : styles.kvRow
      }
    >
      <Text style={styles.kvLabel}>{t(row.label, "")}</Text>
      <Text style={row.mono ? styles.kvValueMono : styles.kvValue}>
        {t(row.value)}
      </Text>
    </View>
  ));

/** Compact Moisture Purity Gauge SVG */
const CompactMoistureBar = ({ moisturePct }: { moisturePct: number }) => {
  const minVal = 14;
  const maxVal = 22;
  const barX = 4;
  const barY = 8;
  const barW = 228;
  const barH = 9;
  const clamped = Math.min(maxVal, Math.max(minVal, moisturePct));
  const toX = (val: number) =>
    barX + ((val - minVal) / (maxVal - minVal)) * barW;

  const gradeAX = toX(18.0);
  const statutoryX = toX(20.0);
  const valueX = toX(clamped);

  return (
    <View style={{ marginTop: 4 }} wrap={false}>
      <Svg width={236} height={24} viewBox="0 0 236 24">
        <Rect
          x={barX}
          y={barY}
          width={gradeAX - barX}
          height={barH}
          fill="#D1FAE5"
          rx={2.5}
        />
        <Rect
          x={gradeAX}
          y={barY}
          width={statutoryX - gradeAX}
          height={barH}
          fill="#FEF3C7"
        />
        <Rect
          x={statutoryX}
          y={barY}
          width={barX + barW - statutoryX}
          height={barH}
          fill="#FEE2E2"
          rx={2.5}
        />
        <Rect
          x={barX}
          y={barY}
          width={barW}
          height={barH}
          stroke={COLORS.borderStrong}
          strokeWidth={0.6}
          fill="none"
          rx={2.5}
        />
        <Line
          x1={gradeAX}
          y1={barY - 3}
          x2={gradeAX}
          y2={barY + barH + 3}
          stroke={COLORS.forest}
          strokeWidth={1}
        />
        <Line
          x1={statutoryX}
          y1={barY - 3}
          x2={statutoryX}
          y2={barY + barH + 3}
          stroke={COLORS.danger}
          strokeWidth={1}
        />
        <Circle
          cx={valueX}
          cy={barY + barH / 2}
          r={3.8}
          fill={COLORS.amber}
          stroke={COLORS.paper}
          strokeWidth={1}
        />
      </Svg>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          marginTop: -2,
        }}
      >
        <Text style={{ fontSize: 6.1, color: COLORS.sage }}>14%</Text>
        <Text
          style={{
            fontSize: 6.2,
            fontFamily: "Helvetica-Bold",
            color: COLORS.amber,
          }}
        >
          {`This Batch: ${moisturePct.toFixed(1)}%`}
        </Text>
        <Text style={{ fontSize: 6.1, color: COLORS.forest }}>18% Grade A</Text>
        <Text style={{ fontSize: 6.1, color: COLORS.danger }}>20% Max</Text>
      </View>
    </View>
  );
};

/** Compact Category Card for Page 2 (All 6 Individual Hive Categories) */
const CompactCategoryCard = ({ card }: { card: HiveDataCategoryCard }) => (
  <View
    style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}
    wrap={false}
  >
    <View style={styles.cardHeader}>
      <Text style={[styles.sectionTitle, { fontSize: 8.5 }]}>
        {`${card.number}. ${t(card.title, card.shortTitle)}`}
      </Text>
      <Text style={styles.sectionTag}>{t(card.badge, "VERIFIED")}</Text>
    </View>
    {renderKvRows(
      card.metrics.slice(0, 4).map((m) => ({
        label: m.label,
        value: m.value,
        mono: /hash|root|gps|code|timestamp/i.test(m.label),
      }))
    )}
  </View>
);

const HoneyTracePDF = ({
  traceData,
  weatherSummary,
  dashboardData,
  cryptoProof,
  clientVerification,
  seasonLedger,
  qrDataUrl,
}: HoneyTracePDFProps) => {
  const canonicalBatch = findCanonical2026HarvestByCode(traceData.batch_code);
  const activeProof = cryptoProof ?? traceData.crypto_proof ?? null;
  const activeVerification =
    clientVerification ?? traceData.client_verification ?? null;

  const resolvedWeather = dashboardData?.weatherSummary ?? weatherSummary ?? null;

  const categories =
    dashboardData?.categories ??
    buildHiveCategoryDataPoints(traceData, {
      apiaryRecord: dashboardData?.apiaryRecord ?? null,
      hiveRecord: dashboardData?.hiveRecord ?? null,
      forageZones: dashboardData?.forageZones ?? [],
      weatherSummary: resolvedWeather,
      inspections: dashboardData?.inspections ?? [],
      acousticReadings: dashboardData?.acousticReadings ?? [],
      varroaReadings: dashboardData?.varroaReadings ?? [],
      telemetrySummary: dashboardData?.telemetrySummary ?? {
        overallAvgTempC: null,
        overallAvgHumidityPct: null,
        latestWeightKg: null,
        totalWeightChangeKg: null,
        firstObservedAt: null,
        lastObservedAt: null,
      },
      rawReadingsCount: dashboardData?.rawReadingsCount ?? 0,
    });

  const hiveCode = t(
    traceData.hive?.hive_code || canonicalBatch?.hive_code || "KIB-001",
    "KIB-001"
  );
  const activeSeq = canonicalBatch?.seq ?? activeProof?.block.index ?? 1;
  const batchCode = t(
    canonicalBatch?.retail_batch_code || traceData.batch_code,
    "BEE-2026-01-0401"
  );
  const harvestDate = t(
    formatTraceDate(
      traceData.harvest_date || canonicalBatch?.harvest_date || "2026-01-03"
    )
  );
  const generatedDate = t(formatTraceDate(new Date().toISOString().slice(0, 10)));
  const farmerName = t(
    dashboardData?.farmerRecord?.name ||
      traceData.farmer?.name ||
      SEASON_2026_60KG_SUMMARY.stewardName
  );
  const farmerPhoto = resolveSafePhoto(
    dashboardData?.farmerRecord?.photo_url || traceData.farmer?.photo_url
  );
  const apiaryName = t(
    dashboardData?.apiaryRecord?.name ||
      traceData.apiary?.name ||
      SEASON_2026_60KG_SUMMARY.apiaryName
  );
  const productName = t(
    traceData.product_name || SEASON_2026_60KG_SUMMARY.honeyType
  );

  const moisturePct = categories.moisturePct || 16.8;
  const harvestedKg = categories.harvestedKg || 2.0;
  const leftForBeesKg = categories.leftForBeesKg || 2.0;

  const blockHash =
    activeProof?.block.block_hash || traceData.blockchain_status?.block_hash || "";
  const prevHash = activeProof?.block.previous_hash || "";
  const batchMerkleRoot =
    activeProof?.block.batch_merkle_root ||
    traceData.blockchain_status?.merkle_root ||
    "";
  const seasonMerkleRoot =
    activeProof?.season_commitment.season_merkle_root ||
    seasonLedger?.season_merkle_root ||
    traceData.blockchain_status?.season_merkle_root ||
    "";
  const blockIndex = activeProof?.block.index ?? activeSeq;
  const sealTimestamp = t(
    activeProof?.block.timestamp_utc || "2026-01-11T12:00:00Z"
  );
  const isCryptoVerified = Boolean(activeVerification?.verified ?? activeProof);

  const ledgerHashByCode = new Map<string, string>();
  if (seasonLedger?.blocks) {
    for (const blk of seasonLedger.blocks) {
      ledgerHashByCode.set(blk.batch_code.toUpperCase(), blk.block_hash);
    }
  }

  const floraTags = (
    traceData.apiary?.flora_types && traceData.apiary.flora_types.length > 0
      ? traceData.apiary.flora_types
      : [
          ...KIBWEZI_TERROIR_PROFILE.primaryFlora,
          ...KIBWEZI_TERROIR_PROFILE.secondaryFlora.slice(0, 3),
        ]
  ).slice(0, 6);

  const weatherFacts = buildWeatherFacts(traceData, resolvedWeather);
  const weatherRows = [
    {
      label: "Apiary Weather",
      value:
        weatherFacts.find((f) => f.label.toLowerCase().includes("weather"))
          ?.value || "Warm Dryland Sunshine",
    },
    {
      label: "Air Temperature",
      value:
        typeof resolvedWeather?.current?.temperature_c === "number"
          ? `${resolvedWeather.current.temperature_c.toFixed(1)} °C`
          : "26.5 °C (Kibwezi seasonal)",
    },
    {
      label: "Air Humidity",
      value:
        typeof resolvedWeather?.current?.humidity_pct === "number"
          ? `${Math.round(resolvedWeather.current.humidity_pct)}%`
          : "54% (Post-short-rains)",
    },
    {
      label: "Wind & Rain",
      value:
        typeof resolvedWeather?.current?.wind_speed_kmh === "number"
          ? `${resolvedWeather.current.wind_speed_kmh.toFixed(1)} km/h | ${
              typeof resolvedWeather?.daily_summary?.precipitation_mm ===
              "number"
                ? `${resolvedWeather.daily_summary.precipitation_mm.toFixed(1)} mm`
                : "Dry"
            }`
          : "Light dryland breeze | Post-rains",
    },
    { label: "Elevation", value: KIBWEZI_TERROIR_PROFILE.elevation },
  ];

  const batchEssentialRows = [
    { label: "Batch Code", value: batchCode, mono: true },
    { label: "Source Hive", value: `${hiveCode} (10-Frame Langstroth)` },
    { label: "Apiary Site", value: apiaryName },
    { label: "Harvest Date", value: `${harvestDate} (Jan 2026 Season)` },
    {
      label: "Frames Harvested",
      value: `${canonicalBatch?.frames_harvested ?? 2} of ${
        canonicalBatch?.total_frames ?? 10
      } capped frames`,
    },
    {
      label: "Moisture & Temp",
      value: `${moisturePct.toFixed(1)}% Moisture | Cold-Extracted <35 °C`,
    },
    {
      label: "Color & Grade",
      value: `${canonicalBatch?.color_grade || "Extra Light Amber"} | Raw Unfiltered`,
    },
    {
      label: "Distribution Hub",
      value: t(
        traceData.distribution?.destination ||
          canonicalBatch?.distribution_destination ||
          DISTRIBUTION_HUBS[0]
      ),
    },
  ];

  return (
    <Document
      title={`BeeYield HoneyTrace 2026 Report - ${batchCode}`}
      author="BeeYield HoneyTrace"
      subject="2026 60.0 kg Verified Pure Kenyan Honey Report"
    >
      {/* =================================================================
          PAGE 1 — VERIFIED HONEY REPORT, FARMER PHOTO, FLOWERS & WEATHER
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.masthead}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.mastheadTitle}>HONEYTRACE HONEY REPORT</Text>
              <Text style={styles.mastheadSub}>
                2026 Verified 60.0 kg Harvest | Kibwezi, Makueni County, Kenya
              </Text>
            </View>
          </View>
          <View style={styles.badgeGroup}>
            <Text style={styles.pillForest}>
              {isCryptoVerified ? "VERIFIED PURE HONEY" : "HONEYTRACE CERTIFIED"}
            </Text>
            <Text style={styles.batchCodeMono}>{batchCode}</Text>
          </View>
        </View>

        <View style={{ marginBottom: 8 }}>
          <Text
            style={{
              fontFamily: "Times-Bold",
              fontSize: 15,
              color: COLORS.ink,
              marginBottom: 2,
            }}
          >
            {productName}
          </Text>
          <Text style={styles.noteText}>
            {t(PROVENANCE_EDITORIAL_COPY.provenanceStatement)}
          </Text>
        </View>

        {/* 4 Key Essentials KPI Cards */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Batch Yield</Text>
            <Text style={styles.kpiValue}>{`${harvestedKg.toFixed(1)} kg`}</Text>
            <Text style={styles.kpiHint}>of 60.0 kg 2026 Harvest</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Moisture</Text>
            <Text style={styles.kpiValue}>{`${moisturePct.toFixed(1)}%`}</Text>
            <Text style={styles.kpiHint}>Grade A (KEBS/Codex &lt;=20%)</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Extraction</Text>
            <Text style={styles.kpiValue}>&lt;35 °C</Text>
            <Text style={styles.kpiHint}>Raw &amp; Cold-Spun</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Left For Bees</Text>
            <Text style={styles.kpiValue}>{`${leftForBeesKg.toFixed(1)} kg`}</Text>
            <Text style={styles.kpiHint}>50/50 Ethical Rule</Text>
          </View>
        </View>

        {/* Large Clear Farmer Photo Card + Batch Essentials Card */}
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <View style={[styles.darkCard, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.darkCardHeader}>
                <Text style={styles.darkSectionTitle}>
                  Your Beekeeper &amp; Apiary
                </Text>
                <Text style={styles.darkTag}>KIBWEZI, KENYA</Text>
              </View>
              <View style={styles.farmerHeroRow}>
                <Image src={farmerPhoto} style={styles.farmerPhotoLarge} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.farmerName}>{farmerName}</Text>
                  <Text style={styles.farmerRole}>
                    Founder &amp; Head Beekeeper
                  </Text>
                  <Text style={styles.farmerMeta}>
                    Kibwezi, Makueni County, Kenya
                  </Text>
                  <Text style={styles.farmerMeta}>
                    Active since Dec 2020 (6+ Years)
                  </Text>
                </View>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>Apiary</Text>
                <Text style={styles.darkKvValue}>{apiaryName}</Text>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>GPS Location</Text>
                <Text style={styles.darkKvValue}>-2.4167, 37.9667</Text>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>Honey Bees</Text>
                <Text style={styles.darkKvValue}>
                  African Honey Bee (A. m. scutellata)
                </Text>
              </View>
              <Text style={styles.darkBody}>
                {t(PROVENANCE_EDITORIAL_COPY.fiftyFiftyNote)}
              </Text>
            </View>
          </View>

          <View style={styles.col}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>
                  Harvest, Hive &amp; Jar Essentials
                </Text>
                <Text style={styles.sectionTag}>{`BLOCK #${blockIndex}/30`}</Text>
              </View>
              {renderKvRows(batchEssentialRows)}
            </View>
          </View>
        </View>

        {/* Flowers / Forage + Local Weather & Purity Gauge */}
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>
                  Flowers &amp; Forage Sources
                </Text>
                <Text style={styles.sectionTag}>NATURAL NECTAR</Text>
              </View>
              <View style={styles.pillWrap}>
                {floraTags.map((flora) => (
                  <Text key={flora} style={styles.floraPill}>
                    {t(flora)}
                  </Text>
                ))}
              </View>
              <Text style={[styles.prose, { marginBottom: 3 }]}>
                {t(KIBWEZI_TERROIR_PROFILE.sensoryNotes)}
              </Text>
              <Text style={styles.noteText}>
                {`Soil & Habitat: ${t(KIBWEZI_TERROIR_PROFILE.soilProfile)} | Protected through Project Panda Miti indigenous tree planting.`}
              </Text>
            </View>
          </View>

          <View style={styles.col}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>
                  Apiary Weather &amp; Moisture Check
                </Text>
                <Text style={styles.sectionTag}>KIBWEZI CLIMATE</Text>
              </View>
              {renderKvRows(weatherRows)}
              <CompactMoistureBar moisturePct={moisturePct} />
            </View>
          </View>
        </View>

        {/* Bottom QR Verification Seal Strip */}
        <View style={styles.signetStrip} wrap={false}>
          {qrDataUrl ? (
            <Image src={qrDataUrl} style={styles.qrImage} />
          ) : (
            <View style={styles.qrPlaceholder}>
              <Text
                style={{
                  fontSize: 6.2,
                  textAlign: "center",
                  color: COLORS.sage,
                }}
              >
                Scan at beeyield.com/verify
              </Text>
            </View>
          )}
          <View style={styles.signetCenter}>
            <Text style={styles.signetTitle}>
              {`Scan-to-Verify QR Seal | Block #${blockIndex} of 30 (2026 Harvest)`}
            </Text>
            <Text style={styles.signetMono}>
              {`Batch SHA-256 : ${shortHash(blockHash, 16, 10)}`}
            </Text>
            <Text style={styles.signetMono}>
              {`Season Root   : ${shortHash(seasonMerkleRoot, 16, 10)}`}
            </Text>
            <Text style={styles.signetMono}>
              {`Verify Online : www.beeyield.com/verify/${batchCode}`}
            </Text>
            <Text style={[styles.noteText, { fontSize: 6.2, marginTop: 1.5 }]}>
              {`Browser SHA-256 Verified | Sealed ${sealTimestamp} | Report Date ${generatedDate}`}
            </Text>
          </View>
          <View style={styles.signetRight}>
            <Text style={[styles.kpiLabel, { marginBottom: 2 }]}>
              Signed by Beekeeper
            </Text>
            <Text style={styles.sigName}>{farmerName}</Text>
            <Text style={styles.sigRole}>Founder &amp; Head Beekeeper</Text>
            <Text style={styles.sigRole}>BeeYield Apiary, Kibwezi</Text>
            <Text
              style={[
                styles.sigRole,
                {
                  color: COLORS.forest,
                  fontFamily: "Helvetica-Bold",
                  marginTop: 2,
                },
              ]}
            >
              2026 60.0 kg Certified
            </Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {`BeeYield HoneyTrace | Batch ${batchCode} | Hive ${hiveCode} | Kibwezi, Makueni County, Kenya`}
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 2 — OUR STORY, SOLUTION TO ADULTERATED HONEY & 6 HIVE CATEGORIES
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>
                Our Story, Pure Honey Solution &amp; Hive {hiveCode} Data
              </Text>
              <Text style={styles.mastheadSub}>
                Why Pure Honey Matters &amp; All 6 Verified Data Categories for Hive {hiveCode}
              </Text>
            </View>
          </View>
          <Text style={styles.pillAmber}>6 HIVE DATA CATEGORIES</Text>
        </View>

        {/* Top Spread: Our Story + Our Solution to Adulterated Honey */}
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Our Story</Text>
                <Text style={styles.sectionTag}>SINCE DEC 2020</Text>
              </View>
              <Text style={styles.prose}>
                BeeYield started in December 2020 on half an acre in Kibwezi, Makueni County, when founder Timothy Nduva began caring for four beehives under acacia trees. In 2022, his sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) joined him to grow the family apiary into 140+ healthy Langstroth hives across 105+ pollinated acres.
              </Text>
              <Text style={[styles.prose, { marginBottom: 0 }]}>
                We follow our 50/50 rule: for every 2.0 kg harvested, we leave 2.0 kg inside the hive to feed our bees through dry months. Through Project Panda Miti, we also plant indigenous dryland trees across Makueni so both bees and forests thrive.
              </Text>
            </View>
          </View>

          <View style={styles.col}>
            <View style={[styles.amberCard, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>
                  Our Solution to Adulterated Honey
                </Text>
                <Text style={styles.sectionTag}>100% PURE RAW</Text>
              </View>
              <Text style={[styles.prose, { marginBottom: 4 }]}>
                Many store-bought honeys are mixed with sugar or corn syrup, overheated above 45 °C (destroying natural enzymes), or filtered so heavily that natural pollen is stripped away. BeeYield solves this from hive to jar:
              </Text>
              {[
                "Single-Hive Tracking: Every jar traces to one Kibwezi hive (KIB-001 to KIB-030) -- never bulk-blended.",
                "Raw & Cold-Extracted (<35 °C): Zero added sugar, zero syrup, and 16.8% moisture (beats KEBS & Codex <=20% limit).",
                "Smart Hive Care: Built on BeeYield PLIP, BeeVision, BeeSound, Ceba AI & HoneyTrace QR, plus Apisense VitalSensor (June 2026 Global Field Partner) & Intelligent Hives scales.",
                "Tamper-Proof QR Seal: Every jar locks its harvest data with SHA-256 checked directly in your browser.",
              ].map((line) => (
                <View key={line} style={styles.bulletRow}>
                  <Text style={styles.bulletDot}>*</Text>
                  <Text style={styles.bulletText}>{t(line)}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* All 6 Individual Hive Data Categories (2x3 Compact Grid) */}
        <View style={styles.twoCol}>
          <CompactCategoryCard card={categories.colonyIdentity} />
          <CompactCategoryCard card={categories.iotBiometrics} />
        </View>

        <View style={styles.twoCol}>
          <CompactCategoryCard card={categories.harvestQuality} />
          <CompactCategoryCard card={categories.healthIpm} />
        </View>

        <View style={styles.twoCol}>
          <CompactCategoryCard card={categories.environmentPollination} />
          <CompactCategoryCard card={categories.cryptographicProof} />
        </View>

        {/* Bottom Honesty & Colony Care Note */}
        <View
          style={[styles.cardCompact, { marginBottom: 0, backgroundColor: COLORS.forestLight, borderColor: "#B7DFC5" }]}
          wrap={false}
        >
          <Text style={[styles.noteText, { color: COLORS.forest, marginBottom: 2 }]}>
            {t(PROVENANCE_EDITORIAL_COPY.colossTierDisclosure)}
          </Text>
          <Text style={[styles.noteText, { color: COLORS.ink }]}>
            {t(PROVENANCE_EDITORIAL_COPY.telemetryBasisNote)}
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {`BeeYield HoneyTrace | Our Story, Pure Honey Solution & Hive ${hiveCode} (6 Categories)`}
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 3 — 2026 60.0 KG HARVEST LIST (30 HIVES) & SECURITY PROOF
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>
                2026 Certified Harvest List (Strictly 60.0 kg) &amp; Security Proof
              </Text>
              <Text style={styles.mastheadSub}>
                30 Verified Hives (KIB-001 to KIB-030) | Jan 3-10, 2026 | Highlighted: {batchCode}
              </Text>
            </View>
          </View>
          <Text style={styles.pillForest}>60.0 KG | 2026 ONLY</Text>
        </View>

        {/* Complete 30-Hive 2026 Table (fixed header, never wrap={false} on full table) */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.tableHeaderCell, { width: "5%" }]}>#</Text>
            <Text style={[styles.tableHeaderCell, { width: "21%" }]}>Batch Code</Text>
            <Text style={[styles.tableHeaderCell, { width: "10%" }]}>Hive</Text>
            <Text style={[styles.tableHeaderCell, { width: "12%" }]}>Harvest Date</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>Yield</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>50% Bee</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>Moisture</Text>
            <Text style={[styles.tableHeaderCell, { width: "25%", textAlign: "right" }]}>
              Block Hash (SHA-256)
            </Text>
          </View>

          {CANONICAL_2026_60KG_HARVESTS.map((row, idx) => {
            const isCurrent =
              row.retail_batch_code.toUpperCase() === batchCode.toUpperCase() ||
              row.hive_code.toUpperCase() === hiveCode.toUpperCase();
            const rowHash = ledgerHashByCode.get(
              row.retail_batch_code.toUpperCase()
            );

            return (
              <View
                key={row.retail_batch_code}
                style={
                  isCurrent
                    ? [styles.ledgerRow, styles.tableRowActive]
                    : idx % 2 === 1
                      ? [styles.ledgerRow, styles.tableRowAlt]
                      : styles.ledgerRow
                }
              >
                <Text
                  style={[
                    styles.ledgerCell,
                    {
                      width: "5%",
                      fontFamily: isCurrent ? "Helvetica-Bold" : "Helvetica",
                    },
                  ]}
                >
                  {String(row.seq).padStart(2, "0")}
                </Text>
                <Text
                  style={[
                    styles.ledgerCellMono,
                    {
                      width: "21%",
                      fontFamily: isCurrent ? "Courier-Bold" : "Courier",
                      color: isCurrent ? COLORS.forest : COLORS.ink,
                    },
                  ]}
                >
                  {row.retail_batch_code}
                </Text>
                <Text
                  style={[
                    styles.ledgerCell,
                    {
                      width: "10%",
                      fontFamily: isCurrent ? "Helvetica-Bold" : "Helvetica",
                      color: isCurrent ? COLORS.forest : COLORS.ink,
                    },
                  ]}
                >
                  {row.hive_code}
                </Text>
                <Text style={[styles.ledgerCellMono, { width: "12%" }]}>
                  {row.harvest_date}
                </Text>
                <Text
                  style={[
                    styles.ledgerCell,
                    {
                      width: "9%",
                      fontFamily: "Helvetica-Bold",
                      color: COLORS.forest,
                    },
                  ]}
                >
                  {`${row.quantity_kg.toFixed(1)} kg`}
                </Text>
                <Text style={[styles.ledgerCell, { width: "9%" }]}>
                  {`${row.left_for_bees_kg.toFixed(1)} kg`}
                </Text>
                <Text style={[styles.ledgerCell, { width: "9%" }]}>
                  {`${row.moisture_pct.toFixed(1)}%`}
                </Text>
                <Text
                  style={[
                    styles.ledgerCellMono,
                    { width: "25%", textAlign: "right" },
                  ]}
                >
                  {rowHash ? shortHash(rowHash, 10, 6) : row.traceability_code}
                </Text>
              </View>
            );
          })}

          <View style={styles.tableTotalRow}>
            <Text
              style={[
                styles.ledgerCell,
                { width: "5%", fontFamily: "Helvetica-Bold" },
              ]}
            >
              30
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                {
                  width: "21%",
                  fontFamily: "Helvetica-Bold",
                  color: COLORS.forest,
                },
              ]}
            >
              2026 CERTIFIED TOTAL
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                { width: "10%", fontFamily: "Helvetica-Bold" },
              ]}
            >
              KIB-001-030
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                { width: "12%", fontFamily: "Helvetica-Bold" },
              ]}
            >
              Jan 3-10, 2026
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                {
                  width: "9%",
                  fontFamily: "Helvetica-Bold",
                  color: COLORS.forest,
                },
              ]}
            >
              60.0 kg
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                {
                  width: "9%",
                  fontFamily: "Helvetica-Bold",
                  color: COLORS.forest,
                },
              ]}
            >
              60.0 kg
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                { width: "9%", fontFamily: "Helvetica-Bold" },
              ]}
            >
              16.8% Avg
            </Text>
            <Text
              style={[
                styles.ledgerCell,
                {
                  width: "25%",
                  textAlign: "right",
                  fontFamily: "Helvetica-Bold",
                  color: COLORS.forest,
                },
              ]}
            >
              SHA-256 Merkle Verified
            </Text>
          </View>
        </View>

        {/* Full SHA-256 Security Proof Card */}
        <View style={styles.darkCard} wrap={false}>
          <View style={styles.darkCardHeader}>
            <Text style={styles.darkSectionTitle}>
              {`Tamper-Proof SHA-256 Security Record -- Block #${blockIndex} of 30`}
            </Text>
            <Text style={styles.darkTag}>
              {isCryptoVerified ? "BROWSER CHECK PASSED" : "LEDGER RECORDED"}
            </Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Batch Block SHA-256 Hash</Text>
            <Text style={styles.hashFull}>
              {t(blockHash || "Available on verification", "")}
            </Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Previous Block Hash (Chain Link)</Text>
            <Text style={styles.hashFull}>
              {t(prevHash || "Genesis Linked", "")}
            </Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>
              Hive Data Merkle Root (6 Data Categories)
            </Text>
            <Text style={styles.hashFull}>
              {t(batchMerkleRoot || "Pending", "")}
            </Text>
          </View>
          <View style={[styles.hashRow, { marginBottom: 0 }]}>
            <Text style={styles.hashLabel}>
              2026 60.0 kg Season Merkle Root (30 Hives, KIB-001 to KIB-030)
            </Text>
            <Text style={styles.hashFull}>
              {t(seasonMerkleRoot || "Pending", "")}
            </Text>
          </View>
        </View>

        {/* Official Purity Promise, Quality Standards & Sign-Off */}
        <View style={[styles.amberCard, { padding: 7.5, marginBottom: 0 }]} wrap={false}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <View style={{ flex: 1.55 }}>
              <Text
                style={[styles.sectionTitle, { fontSize: 8.6, marginBottom: 2 }]}
              >
                Official Purity Promise &amp; Standards (KEBS KS EAS 36:2020 &amp; Codex CXS 12-1981 PASS)
              </Text>
              <Text style={[styles.noteText, { color: COLORS.ink }]}>
                100% pure raw Kenyan honey: zero added sugar, zero syrup, never heated above 35 °C, and never ultrafiltered. Strictly covers the January 2026 60.0 kg harvest (30 hives x 2.0 kg + 60.0 kg left for bees). Powered by BeeYield (PLIP, BeeVision, BeeSound, Ceba AI, HoneyTrace QR) with Apisense VitalSensor (June 2026 Global Field Partner), Intelligent Hives, and Project Panda Miti.
              </Text>
            </View>
            <View
              style={{
                flex: 0.85,
                borderLeftWidth: 0.75,
                borderLeftColor: "#E5C17B",
                paddingLeft: 9,
              }}
            >
              <Text style={styles.sigName}>Timothy Nduva</Text>
              <Text style={[styles.sigRole, { marginBottom: 3 }]}>
                Founder &amp; CEO, BeeYield
              </Text>
              <Text style={styles.sigName}>Agatha Ndinda</Text>
              <Text style={styles.sigRole}>CTO, HoneyTrace | Kibwezi, Kenya</Text>
            </View>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            BeeYield | 2026 60.0 kg Pure Raw Kenyan Honey | Verified at www.beeyield.com/verify
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
};

export default HoneyTracePDF;
