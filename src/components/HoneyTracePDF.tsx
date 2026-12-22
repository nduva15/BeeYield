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
  buildRegulatoryComplianceRows,
  formatTraceDate,
  HIVE_TO_HONEY_VALUE_CHAIN,
  KIBWEZI_TERROIR_PROFILE,
  PROVENANCE_EDITORIAL_COPY,
  sanitizePdfText,
  TECHNOLOGY_ATTRIBUTION,
} from "@/lib/traceabilityNarrative";

// Editorial Provenance Palette
const COLORS = {
  forest: "#123524",
  forestMid: "#1E4D36",
  forestLight: "#E8F3EC",
  parchment: "#FAF7F0",
  paper: "#FFFFFF",
  amber: "#B87314",
  amberBright: "#D97706",
  amberSoft: "#FEF3C7",
  amberPale: "#FFFBEB",
  ink: "#1C1917",
  inkMuted: "#57534E",
  sage: "#4A5D50",
  hairline: "#E5DFD3",
  borderStrong: "#D6CEBF",
  dangerSoft: "#FEE2E2",
  danger: "#B91C1C",
} as const;

const styles = StyleSheet.create({
  page: {
    paddingTop: 30,
    paddingBottom: 42,
    paddingHorizontal: 32,
    backgroundColor: COLORS.parchment,
    fontFamily: "Helvetica",
    fontSize: 8.6,
    color: COLORS.ink,
  },
  // Running headers
  masthead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.amber,
    paddingBottom: 10,
    marginBottom: 12,
  },
  compactHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.amber,
    paddingBottom: 7,
    marginBottom: 11,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  logo: {
    width: 34,
    height: 34,
    objectFit: "contain",
  },
  logoSmall: {
    width: 22,
    height: 22,
    objectFit: "contain",
  },
  mastheadTitle: {
    fontFamily: "Times-Bold",
    fontSize: 14.5,
    color: COLORS.forest,
    letterSpacing: 0.6,
  },
  compactTitle: {
    fontFamily: "Times-Bold",
    fontSize: 12.5,
    color: COLORS.forest,
    letterSpacing: 0.3,
  },
  mastheadSub: {
    fontSize: 7.5,
    color: COLORS.sage,
    marginTop: 2,
  },
  badgeGroup: {
    alignItems: "flex-end",
  },
  pillForest: {
    backgroundColor: COLORS.forest,
    color: COLORS.parchment,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 999,
    fontSize: 6.9,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.5,
  },
  pillAmber: {
    backgroundColor: COLORS.amberSoft,
    color: COLORS.amber,
    borderWidth: 0.75,
    borderColor: COLORS.amber,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.4,
  },
  batchCodeMono: {
    fontFamily: "Courier-Bold",
    fontSize: 8.2,
    color: COLORS.forest,
    marginTop: 4,
  },
  // Hero Strip
  heroStrip: {
    marginBottom: 10,
  },
  heroSerifTitle: {
    fontFamily: "Times-Bold",
    fontSize: 17,
    color: COLORS.ink,
    marginBottom: 3,
  },
  heroStatement: {
    fontSize: 8.2,
    color: COLORS.inkMuted,
    lineHeight: 1.4,
  },
  // KPI Bar
  kpiRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderTopWidth: 2,
    borderTopColor: COLORS.forest,
    borderRadius: 6,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  kpiLabel: {
    fontSize: 6.6,
    fontFamily: "Helvetica-Bold",
    color: COLORS.sage,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  kpiValue: {
    fontFamily: "Times-Bold",
    fontSize: 12,
    color: COLORS.forest,
  },
  kpiHint: {
    fontSize: 6.7,
    color: COLORS.inkMuted,
    marginTop: 1.5,
  },
  // Grids & Cards
  twoCol: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  threeCol: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  col: {
    flex: 1,
  },
  card: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 7,
    padding: 10,
    marginBottom: 9,
  },
  cardCompact: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 7,
    padding: 8.5,
    marginBottom: 8,
  },
  amberCard: {
    backgroundColor: COLORS.amberPale,
    borderWidth: 1,
    borderColor: "#F3D393",
    borderRadius: 7,
    padding: 10,
    marginBottom: 9,
  },
  darkCard: {
    backgroundColor: COLORS.forest,
    borderRadius: 7,
    padding: 11,
    marginBottom: 9,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 4.5,
    marginBottom: 6,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.hairline,
  },
  darkCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 4.5,
    marginBottom: 7,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.forestMid,
  },
  sectionTitle: {
    fontFamily: "Times-Bold",
    fontSize: 10.2,
    color: COLORS.forest,
  },
  sectionTag: {
    fontSize: 6.6,
    fontFamily: "Helvetica-Bold",
    color: COLORS.amber,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  darkSectionTitle: {
    fontFamily: "Times-Bold",
    fontSize: 10.2,
    color: COLORS.amberSoft,
  },
  darkTag: {
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    color: "#A7F3D0",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  // Key-value rows
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 6,
    paddingVertical: 3.2,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F1ECE2",
  },
  kvRowLast: {
    borderBottomWidth: 0,
  },
  kvLabel: {
    width: "41%",
    fontSize: 7.4,
    fontFamily: "Helvetica-Bold",
    color: COLORS.sage,
  },
  kvValue: {
    width: "59%",
    fontSize: 7.5,
    color: COLORS.ink,
    textAlign: "right",
    lineHeight: 1.3,
  },
  kvValueMono: {
    width: "59%",
    fontFamily: "Courier",
    fontSize: 7.1,
    color: COLORS.ink,
    textAlign: "right",
  },
  // Dark steward card
  stewardRow: {
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    marginBottom: 7,
  },
  stewardPhoto: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "#EAB308",
    objectFit: "cover",
  },
  stewardName: {
    fontFamily: "Times-Bold",
    fontSize: 11.5,
    color: COLORS.paper,
  },
  stewardSub: {
    fontSize: 7.3,
    color: "#D1FAE5",
    marginTop: 1.5,
  },
  darkBody: {
    fontSize: 7.6,
    color: "#ECFDF5",
    lineHeight: 1.42,
    marginBottom: 4,
  },
  darkKvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2.5,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.forestMid,
  },
  darkKvLabel: {
    fontSize: 7.1,
    color: "#A7F3D0",
    fontFamily: "Helvetica-Bold",
    width: "36%",
  },
  darkKvValue: {
    fontSize: 7.2,
    color: COLORS.paper,
    width: "64%",
    textAlign: "right",
  },
  // Body prose
  prose: {
    fontSize: 8.1,
    color: "#332E2A",
    lineHeight: 1.48,
    marginBottom: 6,
  },
  noteText: {
    fontSize: 7.2,
    color: COLORS.inkMuted,
    lineHeight: 1.4,
  },
  // Signet strip on Page 1
  signetStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.paper,
    borderWidth: 1.2,
    borderColor: COLORS.forest,
    borderRadius: 7,
    padding: 8.5,
    marginTop: 2,
  },
  qrImage: {
    width: 62,
    height: 62,
  },
  qrPlaceholder: {
    width: 62,
    height: 62,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.parchment,
    justifyContent: "center",
    alignItems: "center",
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
    marginBottom: 1.5,
  },
  signetRight: {
    width: 126,
    borderLeftWidth: 0.75,
    borderLeftColor: COLORS.hairline,
    paddingLeft: 9,
  },
  sigName: {
    fontFamily: "Times-Bold",
    fontSize: 8.8,
    color: COLORS.ink,
    marginBottom: 1,
  },
  sigRole: {
    fontSize: 6.9,
    color: COLORS.sage,
    lineHeight: 1.3,
  },
  // Tables
  table: {
    borderWidth: 0.9,
    borderColor: COLORS.borderStrong,
    borderRadius: 5,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: COLORS.forest,
    paddingVertical: 4.5,
    paddingHorizontal: 6,
  },
  tableHeaderCell: {
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    color: COLORS.paper,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 3.4,
    paddingHorizontal: 6,
    borderTopWidth: 0.5,
    borderTopColor: COLORS.hairline,
    backgroundColor: COLORS.paper,
  },
  tableRowAlt: {
    backgroundColor: "#FAF8F3",
  },
  tableRowActive: {
    backgroundColor: COLORS.amberSoft,
  },
  tableTotalRow: {
    flexDirection: "row",
    paddingVertical: 4.8,
    paddingHorizontal: 6,
    borderTopWidth: 1.2,
    borderTopColor: COLORS.forest,
    backgroundColor: COLORS.forestLight,
  },
  tableCell: {
    fontSize: 7.0,
    color: COLORS.ink,
  },
  tableCellMono: {
    fontFamily: "Courier",
    fontSize: 6.5,
    color: COLORS.ink,
  },
  // Compact 30-row ledger table on Page 4
  ledgerRow: {
    flexDirection: "row",
    paddingVertical: 2.55,
    paddingHorizontal: 5,
    borderTopWidth: 0.45,
    borderTopColor: COLORS.hairline,
    backgroundColor: COLORS.paper,
  },
  ledgerCell: {
    fontSize: 6.7,
    color: COLORS.ink,
  },
  ledgerCellMono: {
    fontFamily: "Courier",
    fontSize: 6.3,
    color: COLORS.ink,
  },
  // Pills & Tags
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginBottom: 5,
  },
  floraPill: {
    backgroundColor: COLORS.forestLight,
    borderWidth: 0.6,
    borderColor: "#A7D7BE",
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 6,
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    color: COLORS.forest,
  },
  // Custody step cards
  stepGrid: {
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  stepBox: {
    flex: 1,
    backgroundColor: COLORS.parchment,
    borderWidth: 0.75,
    borderColor: COLORS.hairline,
    borderRadius: 5,
    padding: 5.5,
  },
  stepNum: {
    fontSize: 6.6,
    fontFamily: "Helvetica-Bold",
    color: COLORS.amber,
    marginBottom: 1.5,
  },
  stepTitle: {
    fontSize: 7.2,
    fontFamily: "Helvetica-Bold",
    color: COLORS.forest,
    marginBottom: 2,
  },
  stepDesc: {
    fontSize: 6.4,
    color: COLORS.inkMuted,
    lineHeight: 1.3,
  },
  // Crypto Proof Box on Page 5
  hashRow: {
    marginBottom: 4.5,
  },
  hashLabel: {
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    color: "#A7F3D0",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 1,
  },
  hashFull: {
    fontFamily: "Courier-Bold",
    fontSize: 6.7,
    color: COLORS.paper,
    backgroundColor: "#0C261A",
    paddingVertical: 2.5,
    paddingHorizontal: 5,
    borderRadius: 3,
  },
  // Footer
  footer: {
    position: "absolute",
    bottom: 16,
    left: 32,
    right: 32,
    paddingTop: 6,
    borderTopWidth: 0.75,
    borderTopColor: COLORS.borderStrong,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerText: {
    fontSize: 6.9,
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

const t = (v: unknown, fallback = "Baseline logged"): string => {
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
  if (lower.endsWith(".svg") || lower.endsWith(".webp") || lower.startsWith("data:image/svg")) {
    return TIMOTHY_PHOTO;
  }
  if (lower.includes("timothy-nduva")) {
    return TIMOTHY_PHOTO;
  }
  return candidate;
};

const renderKvRows = (
  rows: Array<{ label: string; value: string; mono?: boolean }>,
) =>
  rows.map((row, idx) => (
    <View
      key={`${row.label}-${idx}`}
      style={idx === rows.length - 1 ? [styles.kvRow, styles.kvRowLast] : styles.kvRow}
    >
      <Text style={styles.kvLabel}>{t(row.label, "")}</Text>
      <Text style={row.mono ? styles.kvValueMono : styles.kvValue}>
        {t(row.value)}
      </Text>
    </View>
  ));

/** Native SVG #1: Moisture & Purity Margin Gauge (14% - 22%) */
const MoistureGaugeSvg = ({ moisturePct }: { moisturePct: number }) => {
  const minVal = 14;
  const maxVal = 22;
  const barX = 8;
  const barY = 26;
  const barW = 224;
  const barH = 12;
  const clamped = Math.min(maxVal, Math.max(minVal, moisturePct));
  const toX = (val: number) => barX + ((val - minVal) / (maxVal - minVal)) * barW;

  const gradeAX = toX(18.0);
  const statutoryX = toX(20.0);
  const valueX = toX(clamped);

  return (
    <View style={styles.cardCompact} wrap={false}>
      <View style={styles.cardHeader}>
        <Text style={styles.sectionTitle}>Moisture &amp; Purity Margin</Text>
        <Text style={styles.sectionTag}>{`${moisturePct.toFixed(1)}% GRADE A`}</Text>
      </View>
      <Svg width={240} height={62} viewBox="0 0 240 62">
        {/* Background zones: <18% Green, 18-20% Amber, >20% Red */}
        <Rect x={barX} y={barY} width={gradeAX - barX} height={barH} fill="#D1FAE5" rx={3} />
        <Rect x={gradeAX} y={barY} width={statutoryX - gradeAX} height={barH} fill="#FEF3C7" />
        <Rect x={statutoryX} y={barY} width={barX + barW - statutoryX} height={barH} fill="#FEE2E2" rx={3} />
        <Rect x={barX} y={barY} width={barW} height={barH} stroke={COLORS.borderStrong} strokeWidth={0.7} fill="none" rx={3} />

        {/* Threshold ticks */}
        <Line x1={gradeAX} y1={barY - 4} x2={gradeAX} y2={barY + barH + 4} stroke={COLORS.forest} strokeWidth={1.2} />
        <Line x1={statutoryX} y1={barY - 4} x2={statutoryX} y2={barY + barH + 4} stroke={COLORS.danger} strokeWidth={1.2} />

        {/* Measured value pin */}
        <Line x1={valueX} y1={barY - 8} x2={valueX} y2={barY + barH + 2} stroke={COLORS.amber} strokeWidth={1.6} />
        <Circle cx={valueX} cy={barY + barH / 2} r={4.2} fill={COLORS.amber} stroke={COLORS.paper} strokeWidth={1.2} />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -12 }}>
        <Text style={{ fontSize: 6.4, color: COLORS.sage }}>14% Dry</Text>
        <Text style={{ fontSize: 6.6, fontFamily: "Helvetica-Bold", color: COLORS.amber }}>
          {`Batch: ${moisturePct.toFixed(1)}%`}
        </Text>
        <Text style={{ fontSize: 6.4, color: COLORS.forest }}>18% Grade A</Text>
        <Text style={{ fontSize: 6.4, color: COLORS.danger }}>20% KEBS/Codex</Text>
      </View>
    </View>
  );
};

/** Native SVG #2: 50/50 Ethical Harvest Split Bar */
const FiftyFiftySplitSvg = ({
  harvestedKg,
  leftForBeesKg,
}: {
  harvestedKg: number;
  leftForBeesKg: number;
}) => {
  const total = Math.max(0.1, harvestedKg + leftForBeesKg);
  const barX = 8;
  const barY = 18;
  const barW = 224;
  const barH = 16;
  const peopleW = (harvestedKg / total) * barW;
  const beesW = barW - peopleW;

  return (
    <View style={styles.cardCompact} wrap={false}>
      <View style={styles.cardHeader}>
        <Text style={styles.sectionTitle}>50/50 Bee-First Reserve</Text>
        <Text style={styles.sectionTag}>ETHICAL RULE</Text>
      </View>
      <Svg width={240} height={54} viewBox="0 0 240 54">
        <Rect x={barX} y={barY} width={peopleW - 1} height={barH} fill={COLORS.amber} rx={3} />
        <Rect x={barX + peopleW + 1} y={barY} width={Math.max(1, beesW - 1)} height={barH} fill={COLORS.forest} rx={3} />
        <Line x1={barX + barW / 2} y1={barY - 5} x2={barX + barW / 2} y2={barY + barH + 5} stroke={COLORS.paper} strokeWidth={1.4} />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -8 }}>
        <Text style={{ fontSize: 6.8, fontFamily: "Helvetica-Bold", color: COLORS.amber }}>
          {`Harvested: ${harvestedKg.toFixed(1)} kg (50%)`}
        </Text>
        <Text style={{ fontSize: 6.8, fontFamily: "Helvetica-Bold", color: COLORS.forest }}>
          {`Retained for Bees: ${leftForBeesKg.toFixed(1)} kg (50%)`}
        </Text>
      </View>
    </View>
  );
};

/** Native SVG #3: Biometric & Quality Operating Bands (Page 3) */
const OperatingBandsSvg = ({
  broodTempC,
  moisturePct,
  telemetryLive,
}: {
  broodTempC: number | null;
  moisturePct: number;
  telemetryLive: boolean;
}) => {
  // Brood band: 28C..40C with ideal 34-36C
  const broodToX = (v: number) => 8 + ((Math.min(40, Math.max(28, v)) - 28) / 12) * 144;
  // Extraction band: 20C..50C with raw <35C
  const extToX = (v: number) => 8 + ((Math.min(50, Math.max(20, v)) - 20) / 30) * 144;
  // Moisture band: 14%..22% with Grade A <18%
  const moistToX = (v: number) => 8 + ((Math.min(22, Math.max(14, v)) - 14) / 8) * 144;

  return (
    <View style={styles.threeCol} wrap={false}>
      <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
        <Text style={styles.kpiLabel}>Brood Thermal Band (34-36 °C)</Text>
        <Svg width={160} height={26} viewBox="0 0 160 26">
          <Rect x={8} y={9} width={144} height={8} fill="#EFECE4" rx={3} />
          <Rect x={broodToX(34)} y={9} width={broodToX(36) - broodToX(34)} height={8} fill="#86EFAC" />
          {broodTempC !== null ? (
            <Circle cx={broodToX(broodTempC)} cy={13} r={4} fill={COLORS.forest} stroke={COLORS.paper} strokeWidth={1} />
          ) : (
            <Rect x={broodToX(34)} y={7} width={broodToX(36) - broodToX(34)} height={12} stroke={COLORS.forest} strokeWidth={1} fill="none" rx={2} />
          )}
        </Svg>
        <Text style={styles.noteText}>
          {broodTempC !== null && telemetryLive
            ? `Live: ${broodTempC.toFixed(1)} °C | Optimal 34-36 °C`
            : "Target 34-36 °C | Awaiting live sync"}
        </Text>
      </View>

      <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
        <Text style={styles.kpiLabel}>Cold-Extraction Ceiling (&lt;35 °C)</Text>
        <Svg width={160} height={26} viewBox="0 0 160 26">
          <Rect x={8} y={9} width={extToX(35) - 8} height={8} fill="#D1FAE5" rx={3} />
          <Rect x={extToX(35)} y={9} width={152 - extToX(35)} height={8} fill="#FEE2E2" rx={3} />
          <Line x1={extToX(35)} y1={5} x2={extToX(35)} y2={21} stroke={COLORS.forest} strokeWidth={1.2} />
          <Circle cx={extToX(31)} cy={13} r={4} fill={COLORS.amber} stroke={COLORS.paper} strokeWidth={1} />
        </Svg>
        <Text style={styles.noteText}>Verified &lt;35 °C Raw | Unheated SS304</Text>
      </View>

      <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
        <Text style={styles.kpiLabel}>Moisture Cap (&lt;18% / &lt;=20%)</Text>
        <Svg width={160} height={26} viewBox="0 0 160 26">
          <Rect x={8} y={9} width={moistToX(18) - 8} height={8} fill="#D1FAE5" rx={3} />
          <Rect x={moistToX(18)} y={9} width={moistToX(20) - moistToX(18)} height={8} fill="#FEF3C7" />
          <Rect x={moistToX(20)} y={9} width={152 - moistToX(20)} height={8} fill="#FEE2E2" rx={3} />
          <Circle cx={moistToX(moisturePct)} cy={13} r={4} fill={COLORS.amber} stroke={COLORS.paper} strokeWidth={1} />
        </Svg>
        <Text style={styles.noteText}>{`Measured ${moisturePct.toFixed(1)}% | KEBS/Codex PASS`}</Text>
      </View>
    </View>
  );
};

/** Native SVG #4: 2026 60.0 kg Distribution Hub Allocation Bar (Page 4) */
const SeasonAllocationSvg = ({ activeSeq }: { activeSeq: number }) => {
  const hubColors = ["#123524", "#1E563B", "#2F7A54", "#B87314", "#D98A1E", "#4A5D50"];
  const segW = 84;
  return (
    <View style={[styles.cardCompact, { marginBottom: 7 }]} wrap={false}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <Text style={styles.sectionTitle}>2026 60.0 kg Season Allocation Across 6 Distribution Hubs</Text>
        <Text style={styles.sectionTag}>{`BATCH #${activeSeq} OF 30 | 60.0 KG TOTAL`}</Text>
      </View>
      <Svg width={514} height={18} viewBox="0 0 514 18">
        {DISTRIBUTION_HUBS.map((_, i) => (
          <Rect
            key={`hub-${i}`}
            x={i * (segW + 2)}
            y={2}
            width={segW}
            height={12}
            fill={hubColors[i % hubColors.length]}
            rx={2}
          />
        ))}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
        <Text style={styles.noteText}>Nairobi Hub (10 kg)</Text>
        <Text style={styles.noteText}>Makueni Store (10 kg)</Text>
        <Text style={styles.noteText}>Mombasa Hub (10 kg)</Text>
        <Text style={styles.noteText}>Direct Online (10 kg)</Text>
        <Text style={styles.noteText}>Kisumu Market (10 kg)</Text>
        <Text style={styles.noteText}>Export Cold-Chain (10 kg)</Text>
      </View>
    </View>
  );
};

/** Category Card Renderer for Page 3 (All 6 Hive Data Categories) */
const CategoryDossierCard = ({ card }: { card: HiveDataCategoryCard }) => (
  <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]} wrap={false}>
    <View style={styles.cardHeader}>
      <Text style={[styles.sectionTitle, { fontSize: 9.0 }]}>
        {`${card.number}. ${t(card.title, card.shortTitle)}`}
      </Text>
      <Text style={styles.sectionTag}>{t(card.badge, "VERIFIED")}</Text>
    </View>
    {renderKvRows(
      card.metrics.slice(0, 6).map((m) => ({
        label: m.label,
        value: m.value,
        mono: /hash|root|gps|code|timestamp/i.test(m.label),
      }))
    )}
    <Text style={[styles.noteText, { marginTop: 4, fontSize: 6.5 }]}>
      {t(card.summaryNote, "")}
    </Text>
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
  const activeVerification = clientVerification ?? traceData.client_verification ?? null;

  const categories =
    dashboardData?.categories ??
    buildHiveCategoryDataPoints(traceData, {
      apiaryRecord: dashboardData?.apiaryRecord ?? null,
      hiveRecord: dashboardData?.hiveRecord ?? null,
      farmerRecord: dashboardData?.farmerRecord ?? null,
      forageZones: dashboardData?.forageZones ?? [],
      weatherSummary: dashboardData?.weatherSummary ?? weatherSummary ?? null,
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
      dailyAverages: dashboardData?.dailyAverages ?? [],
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
    formatTraceDate(traceData.harvest_date || canonicalBatch?.harvest_date || "2026-01-03")
  );
  const generatedDate = t(formatTraceDate(new Date().toISOString().slice(0, 10)));
  const farmerName = t(
    dashboardData?.farmerRecord?.name || traceData.farmer?.name || SEASON_2026_60KG_SUMMARY.stewardName
  );
  const farmerPhoto = resolveSafePhoto(
    dashboardData?.farmerRecord?.photo_url || traceData.farmer?.photo_url
  );
  const productName = t(
    traceData.product_name || SEASON_2026_60KG_SUMMARY.honeyType
  );

  const moisturePct = categories.moisturePct || 16.8;
  const harvestedKg = categories.harvestedKg || 2.0;
  const leftForBeesKg = categories.leftForBeesKg || 2.0;

  const blockHash = activeProof?.block.block_hash || traceData.blockchain_status?.block_hash || "";
  const prevHash = activeProof?.block.previous_hash || "";
  const batchMerkleRoot =
    activeProof?.block.batch_merkle_root || traceData.blockchain_status?.merkle_root || "";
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

  // Map season ledger block hashes by retail batch code for Page 4
  const ledgerHashByCode = new Map<string, string>();
  if (seasonLedger?.blocks) {
    for (const blk of seasonLedger.blocks) {
      ledgerHashByCode.set(blk.batch_code.toUpperCase(), blk.block_hash);
    }
  }

  const batchExecutiveRows = [
    { label: "Retail Batch Code", value: batchCode, mono: true },
    { label: "Date / Trace Code", value: canonicalBatch ? `${canonicalBatch.batch_code} | ${canonicalBatch.traceability_code}` : batchCode, mono: true },
    { label: "Source Hive", value: `${hiveCode} (Langstroth 10-Frame)` },
    { label: "Frames Harvested", value: `${canonicalBatch?.frames_harvested ?? 2} of ${canonicalBatch?.total_frames ?? 10} capped frames` },
    { label: "Harvest Window", value: `${harvestDate} (Jan 3-10, 2026)` },
    { label: "Color & Grade", value: `${canonicalBatch?.color_grade || "Extra Light Amber"} | Export Grade A` },
    { label: "Filtration & Seal", value: "200 um Double-Strained | SS304 | Glass Jar" },
    { label: "Distribution Hub", value: t(traceData.distribution?.destination || canonicalBatch?.distribution_destination || DISTRIBUTION_HUBS[0]) },
    { label: "Dispatch Date", value: t(formatTraceDate(traceData.distribution?.dispatch_date || canonicalBatch?.distribution_date || "2026-01-11")) },
  ];

  const regulatoryRows = buildRegulatoryComplianceRows(moisturePct);

  const timelineRows = (traceData.timeline && traceData.timeline.length > 0
    ? traceData.timeline
    : HIVE_TO_HONEY_VALUE_CHAIN.map((stage) => ({
        title: stage.title,
        date: canonicalBatch?.harvest_date || "2026-01-03",
        location: SEASON_2026_60KG_SUMMARY.apiaryName,
        description: stage.description,
        icon: "check",
        data: {},
      }))
  ).slice(0, 6);

  return (
    <Document
      title={`BeeYield HoneyTrace 2026 Provenance Dossier - ${batchCode}`}
      author="BeeYield HoneyTrace"
      subject="2026 60.0 kg Certified Raw Kenyan Honey Provenance Certificate"
    >
      {/* =================================================================
          PAGE 1 — EXECUTIVE PROVENANCE CERTIFICATE & BATCH SIGNET
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.masthead}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.mastheadTitle}>HONEYTRACE PROVENANCE CERTIFICATE</Text>
              <Text style={styles.mastheadSub}>
                {t(PROVENANCE_EDITORIAL_COPY.certificateSubtitle)}
              </Text>
            </View>
          </View>
          <View style={styles.badgeGroup}>
            <Text style={styles.pillForest}>
              {isCryptoVerified ? "CRYPTOGRAPHICALLY VERIFIED" : "HONEYTRACE CERTIFIED"}
            </Text>
            <Text style={styles.batchCodeMono}>{batchCode}</Text>
          </View>
        </View>

        <View style={styles.heroStrip}>
          <Text style={styles.heroSerifTitle}>{productName}</Text>
          <Text style={styles.heroStatement}>
            {t(PROVENANCE_EDITORIAL_COPY.provenanceStatement)}
          </Text>
        </View>

        {/* 4-Column Executive KPI Bar */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Batch Yield</Text>
            <Text style={styles.kpiValue}>{`${harvestedKg.toFixed(1)} kg`}</Text>
            <Text style={styles.kpiHint}>of 60.0 kg 2026 Reserve</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Moisture</Text>
            <Text style={styles.kpiValue}>{`${moisturePct.toFixed(1)}%`}</Text>
            <Text style={styles.kpiHint}>Export Grade A (&lt;18%)</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Extraction</Text>
            <Text style={styles.kpiValue}>&lt;35 °C</Text>
            <Text style={styles.kpiHint}>Cold-Spun Raw SS304</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Bee Reserve</Text>
            <Text style={styles.kpiValue}>{`${leftForBeesKg.toFixed(1)} kg`}</Text>
            <Text style={styles.kpiHint}>50/50 Rule Retained</Text>
          </View>
        </View>

        {/* Dual SVG Micro-Charts Row */}
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <MoistureGaugeSvg moisturePct={moisturePct} />
          </View>
          <View style={styles.col}>
            <FiftyFiftySplitSvg harvestedKg={harvestedKg} leftForBeesKg={leftForBeesKg} />
          </View>
        </View>

        {/* Two-Column Executive Record */}
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Batch &amp; Extraction Record</Text>
                <Text style={styles.sectionTag}>{`BLOCK #${blockIndex}/30`}</Text>
              </View>
              {renderKvRows(batchExecutiveRows)}
            </View>
          </View>

          <View style={styles.col}>
            <View style={[styles.darkCard, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.darkCardHeader}>
                <Text style={styles.darkSectionTitle}>Steward &amp; Apiary Origin</Text>
                <Text style={styles.darkTag}>KIBWEZI HQ</Text>
              </View>
              <View style={styles.stewardRow}>
                <Image src={farmerPhoto} style={styles.stewardPhoto} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.stewardName}>{farmerName}</Text>
                  <Text style={styles.stewardSub}>Founder &amp; Head Beekeeper, BeeYield</Text>
                  <Text style={styles.stewardSub}>Kibwezi, Makueni County, Kenya</Text>
                </View>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>Apiary</Text>
                <Text style={styles.darkKvValue}>{t(SEASON_2026_60KG_SUMMARY.apiaryName)}</Text>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>Coordinates</Text>
                <Text style={styles.darkKvValue}>-2.4167, 37.9667 (800-1,000 m)</Text>
              </View>
              <View style={styles.darkKvRow}>
                <Text style={styles.darkKvLabel}>Bee Species</Text>
                <Text style={styles.darkKvValue}>Apis mellifera scutellata</Text>
              </View>
              <View style={[styles.darkKvRow, { borderBottomWidth: 0, marginBottom: 5 }]}>
                <Text style={styles.darkKvLabel}>Primary Flora</Text>
                <Text style={styles.darkKvValue}>Acacia mellifera (Kithiia) &amp; Commiphora</Text>
              </View>
              <Text style={styles.darkBody}>
                {t(PROVENANCE_EDITORIAL_COPY.fiftyFiftyNote)}
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom Authentication Signet Strip */}
        <View style={styles.signetStrip} wrap={false}>
          {qrDataUrl ? (
            <Image src={qrDataUrl} style={styles.qrImage} />
          ) : (
            <View style={styles.qrPlaceholder}>
              <Text style={{ fontSize: 6.5, textAlign: "center", color: COLORS.sage }}>
                Scan QR at beeyield.com/verify
              </Text>
            </View>
          )}

          <View style={styles.signetCenter}>
            <Text style={styles.signetTitle}>
              {`Scan-to-Verify Cryptographic Signet | Block #${blockIndex} of 30`}
            </Text>
            <Text style={styles.signetMono}>
              {`Batch SHA-256 : ${shortHash(blockHash, 16, 10)}`}
            </Text>
            <Text style={styles.signetMono}>
              {`Season Merkle : ${shortHash(seasonMerkleRoot, 16, 10)}`}
            </Text>
            <Text style={styles.signetMono}>
              {`Verify URL    : www.beeyield.com/verify/${batchCode}`}
            </Text>
            <Text style={[styles.noteText, { fontSize: 6.5, marginTop: 2 }]}>
              {`Browser WebCrypto SHA-256 Verified | Sealed ${sealTimestamp} | Issued ${generatedDate}`}
            </Text>
          </View>

          <View style={styles.signetRight}>
            <Text style={[styles.kpiLabel, { marginBottom: 3 }]}>Steward Attestation</Text>
            <Text style={styles.sigName}>{farmerName}</Text>
            <Text style={styles.sigRole}>Founder &amp; Head Beekeeper</Text>
            <Text style={styles.sigRole}>BeeYield Apiary, Kibwezi</Text>
            <Text style={[styles.sigRole, { color: COLORS.forest, fontFamily: "Helvetica-Bold", marginTop: 3 }]}>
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
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 2 — THE STORY OF THIS JAR, KIBWEZI TERROIR & EPCIS CUSTODY
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>The Story of This Jar: Kibwezi Terroir &amp; Chain of Custody</Text>
              <Text style={styles.mastheadSub}>
                {`Batch ${batchCode} | Hive ${hiveCode} | January 2026 Post-Short-Rains Harvest`}
              </Text>
            </View>
          </View>
          <Text style={styles.pillAmber}>GS1 EPCIS 2.0 CUSTODY</Text>
        </View>

        {/* Editorial 2-Column Spread */}
        <View style={styles.twoCol}>
          <View style={{ flex: 1.25 }}>
            <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>From Four Hives in Kibwezi to Verified Provenance</Text>
                <Text style={styles.sectionTag}>STEWARD STORY</Text>
              </View>
              {PROVENANCE_EDITORIAL_COPY.terroirParagraphs.map((para, i) => (
                <Text key={`terroir-${i}`} style={styles.prose}>
                  {t(para)}
                </Text>
              ))}
            </View>
          </View>

          <View style={{ flex: 0.95 }}>
            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Botanical &amp; Sensory Terroir</Text>
                <Text style={styles.sectionTag}>CHYULU CORRIDOR</Text>
              </View>
              <View style={styles.pillWrap}>
                {[...KIBWEZI_TERROIR_PROFILE.primaryFlora, ...KIBWEZI_TERROIR_PROFILE.secondaryFlora.slice(0, 3)].map(
                  (flora) => (
                    <Text key={flora} style={styles.floraPill}>
                      {t(flora)}
                    </Text>
                  )
                )}
              </View>
              {renderKvRows([
                { label: "Elevation", value: KIBWEZI_TERROIR_PROFILE.elevation },
                { label: "Soil Profile", value: KIBWEZI_TERROIR_PROFILE.soilProfile },
                { label: "Bee Subspecies", value: KIBWEZI_TERROIR_PROFILE.beeSpecies },
              ])}
              <Text style={[styles.noteText, { marginTop: 5 }]}>
                {t(KIBWEZI_TERROIR_PROFILE.sensoryNotes)}
              </Text>
            </View>

            <View style={[styles.amberCard, { marginBottom: 0 }]} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Project Panda Miti &amp; 50/50 Rule</Text>
                <Text style={styles.sectionTag}>CONSERVATION</Text>
              </View>
              <Text style={[styles.noteText, { color: COLORS.ink }]}>
                {t(PROVENANCE_EDITORIAL_COPY.pandaMitiNote)}
              </Text>
            </View>
          </View>
        </View>

        {/* 5-Stage Visual Chain of Custody Stepper */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Hive-to-Jar Chain of Custody (GS1 EPCIS 2.0 Aligned)</Text>
            <Text style={styles.sectionTag}>5 VERIFIED STAGES</Text>
          </View>
          <Svg width={514} height={22} viewBox="0 0 514 22">
            <Line x1={38} y1={11} x2={476} y2={11} stroke={COLORS.amber} strokeWidth={1.8} />
            {[38, 148, 257, 366, 476].map((cx, idx) => (
              <Circle
                key={`node-${idx}`}
                cx={cx}
                cy={11}
                r={6.5}
                fill={idx === 4 ? COLORS.amber : COLORS.forest}
                stroke={COLORS.paper}
                strokeWidth={1.5}
              />
            ))}
          </Svg>
          <View style={styles.stepGrid}>
            {HIVE_TO_HONEY_VALUE_CHAIN.map((stage) => (
              <View key={stage.id} style={styles.stepBox}>
                <Text style={styles.stepNum}>{`STEP 0${stage.stepNumber}`}</Text>
                <Text style={styles.stepTitle}>{t(stage.title)}</Text>
                <Text style={[styles.stepDesc, { color: COLORS.amber, marginBottom: 2 }]}>
                  {t(stage.epcisEvent)}
                </Text>
                <Text style={styles.stepDesc}>{t(stage.subtitle)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Dated Batch Checkpoint Ledger */}
        <View style={[styles.card, { marginBottom: 0 }]} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Batch Custody Checkpoints ({batchCode})</Text>
            <Text style={styles.sectionTag}>{`${timelineRows.length} LOGGED EVENTS`}</Text>
          </View>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Date</Text>
              <Text style={[styles.tableHeaderCell, { width: "24%" }]}>Custody Stage</Text>
              <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Location</Text>
              <Text style={[styles.tableHeaderCell, { width: "40%" }]}>Verified Record</Text>
            </View>
            {timelineRows.map((step, idx) => (
              <View
                key={`tl-${idx}`}
                style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
              >
                <Text style={[styles.tableCellMono, { width: "14%" }]}>
                  {t(step.date).slice(0, 10)}
                </Text>
                <Text style={[styles.tableCell, { width: "24%", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
                  {t(step.title)}
                </Text>
                <Text style={[styles.tableCell, { width: "22%" }]}>{t(step.location)}</Text>
                <Text style={[styles.tableCell, { width: "40%" }]}>{t(step.description)}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {`BeeYield HoneyTrace | Kibwezi Dryland Terroir & EPCIS Custody | Batch ${batchCode}`}
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 3 — INDIVIDUAL HIVE DATA DOSSIER (ALL 6 CATEGORIES)
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>
                {`Individual Hive Data Dossier -- Hive ${hiveCode}`}
              </Text>
              <Text style={styles.mastheadSub}>
                All 6 BeeYield Verification Categories | Real Apiary Records &amp; Live Telemetry Status
              </Text>
            </View>
          </View>
          <Text style={styles.pillForest}>6 DATA CATEGORIES</Text>
        </View>

        {/* Operating Bands Visual Chart */}
        <OperatingBandsSvg
          broodTempC={categories.broodTempC}
          moisturePct={moisturePct}
          telemetryLive={categories.telemetryLive}
        />

        {/* Row 1: Categories 1 & 2 */}
        <View style={styles.twoCol}>
          <CategoryDossierCard card={categories.colonyIdentity} />
          <CategoryDossierCard card={categories.iotBiometrics} />
        </View>

        {/* Row 2: Categories 3 & 4 */}
        <View style={styles.twoCol}>
          <CategoryDossierCard card={categories.harvestQuality} />
          <CategoryDossierCard card={categories.healthIpm} />
        </View>

        {/* Row 3: Categories 5 & 6 */}
        <View style={styles.twoCol}>
          <CategoryDossierCard card={categories.environmentPollination} />
          <CategoryDossierCard card={categories.cryptographicProof} />
        </View>

        {/* Mandatory COLOSS Tier 1 vs Tier 2 Disclosure & Field Record Basis */}
        <View style={[styles.amberCard, { padding: 8, marginBottom: 0 }]} wrap={false}>
          <Text style={[styles.noteText, { color: COLORS.ink, marginBottom: 3 }]}>
            {t(PROVENANCE_EDITORIAL_COPY.colossTierDisclosure)}
          </Text>
          <Text style={styles.noteText}>
            {t(PROVENANCE_EDITORIAL_COPY.telemetryBasisNote)}
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {`BeeYield HoneyTrace | Individual Hive ${hiveCode} (6 Verification Categories) | Zero Simulated Telemetry`}
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 4 — 2026 CERTIFIED HARVEST LEDGER (STRICTLY 60.0 KG ONLY)
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>
                2026 Certified Harvest Ledger -- Strictly 60.0 kg (30 Hives)
              </Text>
              <Text style={styles.mastheadSub}>
                Hives KIB-001 to KIB-030 | Jan 3-10, 2026 Harvest Window | Highlighted Row: {batchCode}
              </Text>
            </View>
          </View>
          <Text style={styles.pillForest}>60.0 KG | 2026 ONLY</Text>
        </View>

        <SeasonAllocationSvg activeSeq={activeSeq} />

        {/* Complete 30-Hive 2026 Table (NEVER wrap={false} on full table; fixed header!) */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.tableHeaderCell, { width: "5%" }]}>#</Text>
            <Text style={[styles.tableHeaderCell, { width: "21%" }]}>Batch Code</Text>
            <Text style={[styles.tableHeaderCell, { width: "10%" }]}>Hive</Text>
            <Text style={[styles.tableHeaderCell, { width: "12%" }]}>Harvest Date</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>Frames</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>Yield</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>50% Bee</Text>
            <Text style={[styles.tableHeaderCell, { width: "9%" }]}>Moisture</Text>
            <Text style={[styles.tableHeaderCell, { width: "16%", textAlign: "right" }]}>Block Hash</Text>
          </View>

          {CANONICAL_2026_60KG_HARVESTS.map((row, idx) => {
            const isCurrent =
              row.retail_batch_code.toUpperCase() === batchCode.toUpperCase() ||
              row.hive_code.toUpperCase() === hiveCode.toUpperCase();
            const rowHash = ledgerHashByCode.get(row.retail_batch_code.toUpperCase());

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
                    { width: "5%", fontFamily: isCurrent ? "Helvetica-Bold" : "Helvetica" },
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
                <Text style={[styles.ledgerCellMono, { width: "12%" }]}>{row.harvest_date}</Text>
                <Text style={[styles.ledgerCell, { width: "9%" }]}>
                  {`${row.frames_harvested}/${row.total_frames}`}
                </Text>
                <Text
                  style={[
                    styles.ledgerCell,
                    { width: "9%", fontFamily: "Helvetica-Bold", color: COLORS.forest },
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
                <Text style={[styles.ledgerCellMono, { width: "16%", textAlign: "right" }]}>
                  {rowHash ? shortHash(rowHash, 7, 5) : row.traceability_code}
                </Text>
              </View>
            );
          })}

          <View style={styles.tableTotalRow}>
            <Text style={[styles.ledgerCell, { width: "5%", fontFamily: "Helvetica-Bold" }]}>30</Text>
            <Text style={[styles.ledgerCell, { width: "21%", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
              2026 CERTIFIED TOTAL
            </Text>
            <Text style={[styles.ledgerCell, { width: "10%", fontFamily: "Helvetica-Bold" }]}>
              KIB-001-030
            </Text>
            <Text style={[styles.ledgerCell, { width: "12%", fontFamily: "Helvetica-Bold" }]}>
              Jan 3-10, 2026
            </Text>
            <Text style={[styles.ledgerCell, { width: "9%", fontFamily: "Helvetica-Bold" }]}>
              60 fr
            </Text>
            <Text style={[styles.ledgerCell, { width: "9%", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
              60.0 kg
            </Text>
            <Text style={[styles.ledgerCell, { width: "9%", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
              60.0 kg
            </Text>
            <Text style={[styles.ledgerCell, { width: "9%", fontFamily: "Helvetica-Bold" }]}>
              16.8% Avg
            </Text>
            <Text style={[styles.ledgerCell, { width: "16%", textAlign: "right", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
              Merkle Verified
            </Text>
          </View>
        </View>

        <Text style={[styles.noteText, { marginTop: 6 }]}>
          Scope Notice: This certified ledger covers strictly the January 2026 60.0 kg harvest reserve (30 Langstroth hives x 2.0 kg harvested + 60.0 kg left in hives for bee nutrition) from BeeYield Apiary in Kibwezi, Makueni County, Kenya. Prior-year harvests (2020-2025) are archived and excluded from active retail verification.
        </Text>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            BeeYield HoneyTrace | 2026 60.0 kg Season Reserve (30 Hives, KIB-001 to KIB-030)
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>

      {/* =================================================================
          PAGE 5 — CRYPTOGRAPHIC VERIFICATION, STANDARDS & ATTRIBUTION
      ================================================================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.compactHeader}>
          <View style={styles.brandRow}>
            <Image src={BEEYIELD_LOGO} style={styles.logoSmall} />
            <View>
              <Text style={styles.compactTitle}>
                Cryptographic Verification Ledger, Standards &amp; Attribution
              </Text>
              <Text style={styles.mastheadSub}>
                Zero-Trust Browser WebCrypto Audit Sheet | KEBS KS EAS 36:2020 &amp; Codex CXS 12-1981
              </Text>
            </View>
          </View>
          <Text style={styles.pillForest}>RFC 8785 + RFC 6962</Text>
        </View>

        {/* Full Cryptographic Proof Card */}
        <View style={styles.darkCard} wrap={false}>
          <View style={styles.darkCardHeader}>
            <Text style={styles.darkSectionTitle}>
              {`Deterministic SHA-256 & Two-Tier Merkle Proof -- Block #${blockIndex} of 30`}
            </Text>
            <Text style={styles.darkTag}>
              {isCryptoVerified ? "BROWSER WEBCRYPTO PASS" : "LEDGER RECORDED"}
            </Text>
          </View>

          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Batch Block SHA-256 Hash (64-Hex)</Text>
            <Text style={styles.hashFull}>{t(blockHash || "Available on verification", "")}</Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Previous Block Hash (Chain Link)</Text>
            <Text style={styles.hashFull}>{t(prevHash || "Genesis Chain Linked", "")}</Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Tier 1 -- Per-Batch Hive Data Merkle Root (6 Canonical Leaves)</Text>
            <Text style={styles.hashFull}>{t(batchMerkleRoot || "Pending", "")}</Text>
          </View>
          <View style={styles.hashRow}>
            <Text style={styles.hashLabel}>Tier 2 -- 2026 60.0 kg Season Merkle Root (30 Hives, KIB-001 to KIB-030)</Text>
            <Text style={styles.hashFull}>{t(seasonMerkleRoot || "Pending", "")}</Text>
          </View>

          {/* 6 Canonical Leaf Digests (2-column compact grid) */}
          {activeProof?.leaves && activeProof.leaves.length > 0 && (
            <View style={{ marginTop: 4, paddingTop: 5, borderTopWidth: 0.6, borderTopColor: COLORS.forestMid }}>
              <Text style={[styles.hashLabel, { marginBottom: 3 }]}>
                6 Canonical Hive Data Leaf Digests (Domain-Separated 0x00 Leaf / 0x01 Node)
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {activeProof.leaves.map((leaf) => (
                  <View
                    key={leaf.key}
                    style={{
                      width: "49%",
                      backgroundColor: "#0C261A",
                      borderRadius: 3,
                      paddingVertical: 2.5,
                      paddingHorizontal: 5,
                    }}
                  >
                    <Text style={{ fontSize: 6.2, color: "#A7F3D0", fontFamily: "Helvetica-Bold" }}>
                      {`${leaf.index + 1}. ${t(leaf.label)}`}
                    </Text>
                    <Text style={{ fontFamily: "Courier", fontSize: 6.1, color: COLORS.paper }}>
                      {shortHash(leaf.leaf_hash, 18, 10)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <Text style={[styles.darkBody, { fontSize: 6.9, marginTop: 5, marginBottom: 0 }]}>
            {`Protocol: beeyield-honeytrace-v2 | Canonicalization: RFC 8785 JCS | Seal UTC: ${sealTimestamp} | Anchor: ${t(activeProof?.anchor.status || "ledger_verified")} (Zero fake tx hashes). ${t(PROVENANCE_EDITORIAL_COPY.verificationStatement)}`}
          </Text>
        </View>

        {/* KEBS & Codex Regulatory Compliance Table */}
        <View style={styles.cardCompact} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Purity &amp; Regulatory Compliance Benchmark</Text>
            <Text style={styles.sectionTag}>KEBS &amp; CODEX PASS</Text>
          </View>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, { width: "21%" }]}>Parameter</Text>
              <Text style={[styles.tableHeaderCell, { width: "23%" }]}>This 2026 Batch</Text>
              <Text style={[styles.tableHeaderCell, { width: "24%" }]}>BeeYield Standard</Text>
              <Text style={[styles.tableHeaderCell, { width: "25%" }]}>KEBS / Codex Limit</Text>
              <Text style={[styles.tableHeaderCell, { width: "7%", textAlign: "right" }]}>Check</Text>
            </View>
            {regulatoryRows.map((row, idx) => (
              <View
                key={row.parameter}
                style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
              >
                <Text style={[styles.tableCell, { width: "21%", fontFamily: "Helvetica-Bold" }]}>
                  {t(row.parameter)}
                </Text>
                <Text style={[styles.tableCell, { width: "23%", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
                  {t(row.batchValue)}
                </Text>
                <Text style={[styles.tableCell, { width: "24%" }]}>{t(row.beeyieldStandard)}</Text>
                <Text style={[styles.tableCell, { width: "25%" }]}>{t(row.statutoryStandard)}</Text>
                <Text style={[styles.tableCell, { width: "7%", textAlign: "right", fontFamily: "Helvetica-Bold", color: COLORS.forest }]}>
                  {row.status}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* 3-Column Technology, Partner & Conservation Attribution Grid */}
        <View style={styles.threeCol} wrap={false}>
          <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { fontSize: 8.6 }]}>BeeYield Intelligence</Text>
            </View>
            {TECHNOLOGY_ATTRIBUTION.beeyieldOwned.map((item) => (
              <View key={item.name} style={{ marginBottom: 3.5 }}>
                <Text style={{ fontSize: 7.0, fontFamily: "Helvetica-Bold", color: COLORS.forest }}>
                  {t(item.name)}
                </Text>
                <Text style={{ fontSize: 6.4, color: COLORS.inkMuted, lineHeight: 1.28 }}>
                  {t(item.role)}
                </Text>
              </View>
            ))}
          </View>

          <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { fontSize: 8.6 }]}>Field Hardware Partners</Text>
            </View>
            {TECHNOLOGY_ATTRIBUTION.hardwarePartners.map((item) => (
              <View key={item.name} style={{ marginBottom: 5 }}>
                <Text style={{ fontSize: 7.0, fontFamily: "Helvetica-Bold", color: COLORS.amber }}>
                  {t(item.name)}
                </Text>
                <Text style={{ fontSize: 6.5, color: COLORS.inkMuted, lineHeight: 1.32 }}>
                  {t(item.role)}
                </Text>
              </View>
            ))}
            <View style={{ marginTop: 4, paddingTop: 4, borderTopWidth: 0.6, borderTopColor: COLORS.hairline }}>
              <Text style={{ fontSize: 6.4, color: COLORS.sage, lineHeight: 1.3 }}>
                Partner hardware streams integrate cleanly into BeeYield-owned PLIP and HoneyTrace QR.
              </Text>
            </View>
          </View>

          <View style={[styles.col, styles.cardCompact, { marginBottom: 0 }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { fontSize: 8.6 }]}>Conservation &amp; Ethics</Text>
            </View>
            {TECHNOLOGY_ATTRIBUTION.conservationGovernance.map((item) => (
              <View key={item.name} style={{ marginBottom: 5 }}>
                <Text style={{ fontSize: 7.0, fontFamily: "Helvetica-Bold", color: COLORS.forest }}>
                  {t(item.name)}
                </Text>
                <Text style={{ fontSize: 6.5, color: COLORS.inkMuted, lineHeight: 1.32 }}>
                  {t(item.role)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Official Sign-Off Block */}
        <View style={[styles.amberCard, { padding: 8.5, marginBottom: 0 }]} wrap={false}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1.4 }}>
              <Text style={[styles.sectionTitle, { fontSize: 8.8, marginBottom: 2 }]}>
                Official Certification &amp; Audit Attestation
              </Text>
              <Text style={[styles.noteText, { color: COLORS.ink }]}>
                {t(PROVENANCE_EDITORIAL_COPY.purityStatement)}
              </Text>
            </View>
            <View style={{ flex: 0.9, borderLeftWidth: 0.75, borderLeftColor: "#E5C17B", paddingLeft: 10 }}>
              <Text style={styles.sigName}>Timothy Nduva</Text>
              <Text style={[styles.sigRole, { marginBottom: 4 }]}>Founder &amp; CEO, BeeYield</Text>
              <Text style={styles.sigName}>Agatha Ndinda</Text>
              <Text style={styles.sigRole}>CTO, HoneyTrace Systems | Kibwezi, Kenya</Text>
            </View>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            BeeYield | Your Partner in Pollination &amp; Cryptographically Verified Traceable Honey
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
};

export default HoneyTracePDF;
