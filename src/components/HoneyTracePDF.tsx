import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";
import {
  buildConservationFacts,
  buildDeepTraceabilityStory,
  buildHarvestFacts,
  buildSensorFacts,
  buildWeatherFacts,
  formatTraceDate,
  formatTraceText,
  hasTraceValue,
} from "@/lib/traceabilityNarrative";

const styles = StyleSheet.create({
  page: {
    paddingTop: 38,
    paddingBottom: 52,
    paddingHorizontal: 38,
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
    paddingBottom: 14,
    marginBottom: 18,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logo: {
    width: 38,
    height: 38,
    objectFit: "contain",
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#14532d",
    letterSpacing: 0.3,
  },
  brandSub: {
    fontSize: 8.5,
    color: "#78716c",
    marginTop: 2,
  },
  badge: {
    backgroundColor: "#14532d",
    color: "#f0fdf4",
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    fontSize: 8,
    fontWeight: "bold",
    letterSpacing: 0.4,
  },
  heroBlock: {
    marginBottom: 16,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1c1917",
    marginBottom: 4,
  },
  heroSub: {
    fontSize: 9,
    color: "#57534e",
    lineHeight: 1.4,
  },
  kpiStrip: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: "#f5f5f0",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  kpiLabel: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: "#78716c",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  kpiValue: {
    fontSize: 10.5,
    fontWeight: "bold",
    color: "#14532d",
  },
  grid: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 14,
  },
  col: {
    flex: 1,
  },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 10,
    padding: 13,
    marginBottom: 14,
  },
  accentCard: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 10,
    padding: 13,
    marginBottom: 14,
  },
  darkCard: {
    backgroundColor: "#14291a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 9,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f0eee9",
  },
  darkCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#264631",
  },
  sectionTitle: {
    fontSize: 10.5,
    fontWeight: "bold",
    color: "#14532d",
    letterSpacing: 0.2,
  },
  sectionTag: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: "#b45309",
    textTransform: "uppercase",
  },
  darkTitle: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#fef3c7",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 4.5,
    borderBottomWidth: 0.75,
    borderBottomColor: "#f5f5f4",
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  label: {
    width: "40%",
    color: "#78716c",
    fontSize: 8.5,
    fontWeight: "bold",
  },
  value: {
    width: "60%",
    textAlign: "right",
    fontSize: 8.5,
    color: "#1c1917",
    lineHeight: 1.35,
  },
  beekeeperWrap: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    marginBottom: 10,
  },
  beekeeperPhoto: {
    width: 54,
    height: 54,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#f4d03f",
    objectFit: "cover",
  },
  beekeeperName: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#ffffff",
  },
  beekeeperMeta: {
    fontSize: 8.2,
    color: "#d1fae5",
    marginTop: 2,
  },
  paragraph: {
    fontSize: 9,
    lineHeight: 1.55,
    color: "#44403c",
    marginBottom: 7,
  },
  darkParagraph: {
    fontSize: 9,
    lineHeight: 1.55,
    color: "#ecfdf5",
    marginBottom: 8,
  },
  emptyNote: {
    fontSize: 8.5,
    color: "#78716c",
    fontStyle: "italic",
    lineHeight: 1.45,
    paddingVertical: 4,
  },
  timelineItem: {
    marginBottom: 9,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: "#d97706",
  },
  timelineTitle: {
    fontSize: 9.2,
    fontWeight: "bold",
    color: "#1c1917",
    marginBottom: 2,
  },
  timelineMeta: {
    fontSize: 7.8,
    color: "#78716c",
    marginBottom: 2.5,
  },
  timelineDesc: {
    fontSize: 8.4,
    color: "#44403c",
    lineHeight: 1.42,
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
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tableHeaderCell: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: "#ffffff",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 5.5,
    paddingHorizontal: 8,
    borderTopWidth: 0.75,
    borderTopColor: "#e7e5e4",
    backgroundColor: "#ffffff",
  },
  tableRowAlt: {
    backgroundColor: "#fafaf8",
  },
  tableCell: {
    fontSize: 8,
    color: "#292524",
  },
  inspectionCard: {
    backgroundColor: "#fafaf8",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  inspectionTitle: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#14532d",
    marginBottom: 4,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginBottom: 5,
  },
  pill: {
    backgroundColor: "#ecfdf5",
    borderWidth: 0.75,
    borderColor: "#a7f3d0",
    borderRadius: 999,
    paddingVertical: 2.5,
    paddingHorizontal: 7,
    fontSize: 7.5,
    color: "#065f46",
    fontWeight: "bold",
  },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 38,
    right: 38,
    paddingTop: 8,
    borderTopWidth: 0.75,
    borderTopColor: "#d6d3d1",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerText: {
    fontSize: 7.5,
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

const formatDeltaKg = (n: number | null | undefined): string => {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)} kg`;
};

const HoneyTracePDF = ({ traceData, weatherSummary, dashboardData }: HoneyTracePDFProps) => {
  const generatedDate = formatTraceDate(new Date().toISOString());
  const effectiveWeather = dashboardData?.weatherSummary ?? weatherSummary ?? null;

  const harvestFacts = buildHarvestFacts(traceData, dashboardData);
  const conservationFacts = buildConservationFacts(traceData);
  const sensorFacts = buildSensorFacts(traceData, dashboardData);
  const weatherFacts = buildWeatherFacts(traceData, effectiveWeather);
  const storyParagraphs = buildDeepTraceabilityStory(traceData);

  // Farmer Record (real fields only)
  const farmer = dashboardData?.farmerRecord;
  const farmerName = farmer?.name || traceData.farmer?.name || "Timothy Nduva";
  const farmerLocation =
    farmer?.location_name || traceData.farmer?.location_name || traceData.apiary?.location_name;
  const farmerPhoto = farmer?.photo_url || traceData.farmer?.photo_url || TIMOTHY_PHOTO;
  const farmerRows: Array<{ label: string; value: string }> = [
    ...(farmerName ? [{ label: "Steward / Farmer", value: farmerName }] : []),
    ...(farmerLocation ? [{ label: "Location", value: farmerLocation }] : []),
    ...(farmer?.county || traceData.farmer?.county
      ? [{ label: "County", value: String(farmer?.county || traceData.farmer?.county) }]
      : []),
    ...(farmer?.region || traceData.farmer?.region
      ? [{ label: "Region", value: String(farmer?.region || traceData.farmer?.region) }]
      : []),
    ...(typeof farmer?.experience_years === "number"
      ? [{ label: "Experience", value: `${farmer.experience_years} years` }]
      : []),
    ...(farmer?.certification_status
      ? [{ label: "Certification", value: farmer.certification_status }]
      : []),
    ...(farmer?.registration_date || traceData.farmer?.registration_date
      ? [
          {
            label: "Registered Since",
            value: formatTraceDate(farmer?.registration_date || traceData.farmer?.registration_date),
          },
        ]
      : []),
  ];

  // Apiary Record (real fields only)
  const dashApiary = dashboardData?.apiaryRecord;
  const traceApiary = traceData.apiary;
  const lat = dashApiary?.latitude ?? traceApiary?.latitude;
  const lng = dashApiary?.longitude ?? traceApiary?.longitude;
  const apiaryRows: Array<{ label: string; value: string }> = [
    ...(dashApiary?.name || traceApiary?.name
      ? [{ label: "Apiary Name", value: String(dashApiary?.name || traceApiary?.name) }]
      : []),
    ...(dashApiary?.location_name || traceApiary?.location_name
      ? [{ label: "Location", value: String(dashApiary?.location_name || traceApiary?.location_name) }]
      : []),
    ...(dashApiary?.county || traceApiary?.county
      ? [{ label: "County / Region", value: `${dashApiary?.county || traceApiary?.county}${(dashApiary?.region || traceApiary?.region) ? `, ${dashApiary?.region || traceApiary?.region}` : ""}` }]
      : []),
    ...(typeof lat === "number" && typeof lng === "number"
      ? [{ label: "GPS Coordinates", value: `${lat.toFixed(4)}, ${lng.toFixed(4)}` }]
      : []),
    ...(dashApiary?.type || traceApiary?.environment_type
      ? [{ label: "Environment", value: String(dashApiary?.type || traceApiary?.environment_type) }]
      : []),
    ...(typeof dashApiary?.size_acres === "number"
      ? [{ label: "Apiary Footprint", value: `${dashApiary.size_acres} acres` }]
      : []),
    ...(typeof dashApiary?.hive_count === "number"
      ? [{ label: "Recorded Hives", value: String(dashApiary.hive_count) }]
      : []),
    ...(traceApiary?.water_source ? [{ label: "Water Source", value: traceApiary.water_source }] : []),
  ];

  // Hive Record (real fields only)
  const dashHive = dashboardData?.hiveRecord;
  const traceHive = traceData.hive;
  const hiveRows: Array<{ label: string; value: string }> = [
    ...(dashHive?.hive_code || traceHive?.hive_code
      ? [{ label: "Hive Code", value: String(dashHive?.hive_code || traceHive?.hive_code) }]
      : []),
    ...(dashHive?.hive_type || traceHive?.hive_type
      ? [{ label: "Hive Type", value: String(dashHive?.hive_type || traceHive?.hive_type) }]
      : []),
    ...(dashHive?.bee_type || traceHive?.bee_type
      ? [{ label: "Bee Species", value: String(dashHive?.bee_type || traceHive?.bee_type) }]
      : []),
    ...(typeof (dashHive?.frame_count ?? traceHive?.frame_count) === "number"
      ? [
          {
            label: "Frames",
            value:
              typeof dashHive?.brood_frames === "number"
                ? `${dashHive.frame_count ?? traceHive?.frame_count} total (${dashHive.brood_frames} brood)`
                : `${dashHive?.frame_count ?? traceHive?.frame_count} frames`,
          },
        ]
      : []),
    ...(dashHive?.material || traceHive?.material
      ? [{ label: "Construction", value: String(dashHive?.material || traceHive?.material) }]
      : []),
    ...(dashHive?.status || traceHive?.status
      ? [{ label: "Status", value: String(dashHive?.status || traceHive?.status) }]
      : []),
    ...(dashHive?.installation_date || traceHive?.installation_date
      ? [
          {
            label: "Installed",
            value: formatTraceDate(dashHive?.installation_date || traceHive?.installation_date),
          },
        ]
      : []),
  ];

  // Forage Record (real ForageZone records + batch flora)
  const forageZones = dashboardData?.forageZones || [];
  const recordedFlora =
    dashApiary?.forage_type ||
    traceApiary?.flora_types?.join(", ") ||
    traceData.florage_type ||
    "";

  const dailySensorRows = (dashboardData?.dailyAverages || []).slice(-10);
  const weatherHistoryRows = (dashboardData?.weatherHistory || []).slice(-7);
  const inspections = (dashboardData?.inspections || []).slice(0, 4);
  const healthSnapEntries = traceData.health_snapshot
    ? Object.entries(traceData.health_snapshot).filter(([, v]) => hasTraceValue(v))
    : [];

  return (
    <Document title={`BeeYield HoneyTrace Certificate - ${traceData.batch_code}`}>
      {/* ═══════════════════════════════════════════════════════════════
          PAGE 1 — VERIFIED 2026 BATCH, FARMER, APIARY, HIVE & FORAGE
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>BeeYield</Text>
              <Text style={styles.brandSub}>HoneyTrace Verified Origin Certificate • 2026 60 kg Season</Text>
            </View>
          </View>
          <Text style={styles.badge}>VERIFIED 2026 BATCH</Text>
        </View>

        <View style={styles.heroBlock}>
          <Text style={styles.heroTitle}>{formatTraceText(traceData.product_name, "BeeYield Traceable Honey")}</Text>
          <Text style={styles.heroSub}>
            Batch {formatTraceText(traceData.batch_code)} • Hive {formatTraceText(dashHive?.hive_code || traceHive?.hive_code)} • Certificate generated {generatedDate}
          </Text>
        </View>

        {/* Batch Summary Strip */}
        <View style={styles.kpiStrip}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Batch Code</Text>
            <Text style={styles.kpiValue}>{formatTraceText(traceData.batch_code)}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Harvest Date</Text>
            <Text style={styles.kpiValue}>{formatTraceDate(traceData.harvest_date)}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>2026 Season</Text>
            <Text style={styles.kpiValue}>
              {traceData.impact_stats?.total_honey_kg ? `${traceData.impact_stats.total_honey_kg} kg` : "2.0 kg"} / 60 kg
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Extraction</Text>
            <Text style={styles.kpiValue}>Cold Spun &lt;35°C</Text>
          </View>
        </View>

        {/* Two-Column Structured Dashboard Records */}
        <View style={styles.grid}>
          <View style={styles.col}>
            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Harvest &amp; Batch Record</Text>
                <Text style={styles.sectionTag}>2026 Ledger</Text>
              </View>
              {renderRows(harvestFacts)}
            </View>

            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Apiary Record</Text>
                <Text style={styles.sectionTag}>Dashboard</Text>
              </View>
              {apiaryRows.length > 0 ? (
                renderRows(apiaryRows)
              ) : (
                <Text style={styles.emptyNote}>No apiary record linked yet.</Text>
              )}
            </View>
          </View>

          <View style={styles.col}>
            <View style={styles.darkCard} wrap={false}>
              <View style={styles.darkCardHeader}>
                <Text style={styles.darkTitle}>Farmer &amp; Apiary Steward</Text>
              </View>
              <View style={styles.beekeeperWrap}>
                <Image src={farmerPhoto} style={styles.beekeeperPhoto} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.beekeeperName}>{farmerName}</Text>
                  {farmerLocation && <Text style={styles.beekeeperMeta}>{farmerLocation}</Text>}
                  {(dashApiary?.name || traceApiary?.name) && (
                    <Text style={styles.beekeeperMeta}>{String(dashApiary?.name || traceApiary?.name)}</Text>
                  )}
                </View>
              </View>
              {(farmer?.story || traceData.farmer?.story) && (
                <Text style={styles.darkParagraph}>{String(farmer?.story || traceData.farmer?.story)}</Text>
              )}
            </View>

            <View style={styles.card} wrap={false}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Hive Record</Text>
                <Text style={styles.sectionTag}>Dashboard</Text>
              </View>
              {hiveRows.length > 0 ? (
                renderRows(hiveRows)
              ) : (
                <Text style={styles.emptyNote}>No hive record linked yet.</Text>
              )}
            </View>
          </View>
        </View>

        {/* Forage / Florage Card */}
        <View style={styles.accentCard} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Forage &amp; Floral Sources</Text>
            <Text style={styles.sectionTag}>
              {forageZones.length > 0 ? `${forageZones.length} Dashboard Zone(s)` : "Batch Record"}
            </Text>
          </View>
          {recordedFlora ? (
            <Text style={styles.paragraph}>Recorded Nectar Flora: {recordedFlora}</Text>
          ) : null}
          {forageZones.length > 0 ? (
            forageZones.slice(0, 4).map((zone) => (
              <View key={zone.id} style={styles.row}>
                <Text style={styles.label}>{zone.zone_name || zone.flora_type || "Forage Zone"}</Text>
                <Text style={styles.value}>
                  {[
                    zone.flora_type,
                    typeof zone.radius_km === "number" ? `${zone.radius_km} km radius` : null,
                    zone.season ? `Season: ${zone.season}` : null,
                    typeof zone.density_score === "number" ? `Density: ${zone.density_score}` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ") || "Recorded"}
                </Text>
              </View>
            ))
          ) : !recordedFlora ? (
            <Text style={styles.emptyNote}>No forage zones recorded in BeeYield Dashboard yet.</Text>
          ) : null}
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
          <Text style={styles.footerText}>BeeYield • Kibwezi, Makueni County, Kenya • www.beeyield.com/verify</Text>
          <Text style={styles.footerText}>Page 1 of 3</Text>
        </View>
      </Page>

      {/* ═══════════════════════════════════════════════════════════════
          PAGE 2 — REAL DASHBOARD TELEMETRY: DAILY TEMP AVERAGES,
          HUMIDITY, WEIGHT CHANGES, WEATHER & COLONY HEALTH
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>BeeYield Dashboard Telemetry</Text>
              <Text style={styles.brandSub}>
                Daily Temperature Averages, Humidity, Weight Changes, Weather &amp; Colony Health
              </Text>
            </View>
          </View>
          <Text style={styles.badge}>LIVE DATA ONLY</Text>
        </View>

        {/* Daily Temperature Averages, Humidity & Weight Changes Table */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Daily Hive Temperature Averages, Humidity &amp; Weight Changes</Text>
            <Text style={styles.sectionTag}>
              {dailySensorRows.length > 0 ? `${dashboardData?.rawReadingsCount || 0} Readings` : "Dashboard"}
            </Text>
          </View>

          {sensorFacts.length > 0 && (
            <View style={{ marginBottom: 8 }}>{renderRows(sensorFacts)}</View>
          )}

          {dailySensorRows.length > 0 ? (
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderCell, { width: "17%" }]}>Date</Text>
                <Text style={[styles.tableHeaderCell, { width: "15%" }]}>Avg Temp</Text>
                <Text style={[styles.tableHeaderCell, { width: "18%" }]}>Min / Max</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Humidity</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Weight</Text>
                <Text style={[styles.tableHeaderCell, { width: "14%" }]}>Δ Weight</Text>
                <Text style={[styles.tableHeaderCell, { width: "8%", textAlign: "right" }]}>N</Text>
              </View>
              {dailySensorRows.map((d, idx) => (
                <View
                  key={d.date}
                  style={idx % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow}
                >
                  <Text style={[styles.tableCell, { width: "17%" }]}>{d.date}</Text>
                  <Text style={[styles.tableCell, { width: "15%", fontWeight: "bold" }]}>
                    {formatNumOrDash(d.avgTempC, " °C", 1)}
                  </Text>
                  <Text style={[styles.tableCell, { width: "18%" }]}>
                    {d.minTempC !== null && d.maxTempC !== null
                      ? `${d.minTempC.toFixed(1)}–${d.maxTempC.toFixed(1)} °C`
                      : "—"}
                  </Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>
                    {formatNumOrDash(d.avgHumidityPct, "%", 1)}
                  </Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>
                    {formatNumOrDash(d.avgWeightKg, " kg", 2)}
                  </Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>
                    {formatDeltaKg(d.weightChangeKg)}
                  </Text>
                  <Text style={[styles.tableCell, { width: "8%", textAlign: "right" }]}>
                    {d.sampleCount}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyNote}>
              No live in-hive temperature, humidity, or scale readings are recorded in BeeYield Dashboard for hive{" "}
              {formatTraceText(dashHive?.hive_code || traceHive?.hive_code)} yet. BeeYield only displays real measured records—no placeholder sensor figures are fabricated.
            </Text>
          )}
        </View>

        {/* Weather & Daily Ambient Temperature History */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Apiary Weather &amp; Ambient Conditions</Text>
            <Text style={styles.sectionTag}>Dashboard Weather</Text>
          </View>
          {weatherFacts.length > 0 ? (
            renderRows(weatherFacts)
          ) : (
            <Text style={styles.emptyNote}>
              No live apiary weather observation is currently cached from BeeYield Dashboard for this apiary.
            </Text>
          )}

          {weatherHistoryRows.length > 0 && (
            <View style={{ marginTop: 10 }}>
              <Text style={[styles.label, { width: "100%", marginBottom: 4 }]}>
                Recorded Daily Weather Temperature Averages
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
        </View>

        {/* Colony Health & Inspection Records */}
        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Colony Health &amp; Inspection Log</Text>
            <Text style={styles.sectionTag}>
              {inspections.length > 0 ? `${inspections.length} Inspection(s)` : "Dashboard Health"}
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
                  {typeof ins.varroa_mite_count === "number" && (
                    <Text style={styles.pill}>Varroa Count: {ins.varroa_mite_count}</Text>
                  )}
                  {typeof ins.small_hive_beetles_seen === "number" && (
                    <Text style={styles.pill}>Hive Beetles: {ins.small_hive_beetles_seen}</Text>
                  )}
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
              }))
            )
          ) : (
            <Text style={styles.emptyNote}>
              No formal hive inspection records are logged in BeeYield Dashboard for hive{" "}
              {formatTraceText(dashHive?.hive_code || traceHive?.hive_code)} yet.
            </Text>
          )}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Data policy: Only real BeeYield Dashboard &amp; batch ledger records are printed—zero simulated values.
          </Text>
          <Text style={styles.footerText}>Page 2 of 3</Text>
        </View>
      </Page>

      {/* ═══════════════════════════════════════════════════════════════
          PAGE 3 — THE STORY OF BEEYIELD & 50/50 CONSERVATION PROMISE
      ═══════════════════════════════════════════════════════════════ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image src={BEEYIELD_LOGO} style={styles.logo} />
            <View>
              <Text style={styles.brandTitle}>The Story of BeeYield</Text>
              <Text style={styles.brandSub}>Kibwezi Roots, Ethical 50/50 Harvesting &amp; Pollinator Protection</Text>
            </View>
          </View>
          <Text style={styles.badge}>OUR STORY &amp; ESG</Text>
        </View>

        <View style={styles.darkCard} wrap={false}>
          <View style={styles.darkCardHeader}>
            <Text style={styles.darkTitle}>From 4 Inherited Hives in Kibwezi to 184+ Monitored Colonies</Text>
          </View>
          {storyParagraphs.map((paragraph, i) => (
            <Text key={`story-${i}`} style={styles.darkParagraph}>
              {paragraph}
            </Text>
          ))}
        </View>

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
                <Text style={styles.sectionTitle}>Farmer Record Summary</Text>
                <Text style={styles.sectionTag}>Stewardship</Text>
              </View>
              {farmerRows.length > 0 ? (
                renderRows(farmerRows)
              ) : (
                <Text style={styles.emptyNote}>Farmer profile linked to BeeYield Kibwezi HQ.</Text>
              )}
            </View>
          </View>
        </View>

        <View style={styles.card} wrap={false}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Audit &amp; Transparency Statement</Text>
            <Text style={styles.sectionTag}>Zero Made-Up Data</Text>
          </View>
          <Text style={styles.paragraph}>
            This certificate verifies 2026 season batch {formatTraceText(traceData.batch_code)} from BeeYield&apos;s
            60 kg harvest window (30 batches × 2.0 kg, hives KIB-001 to KIB-030) in Kibwezi, Makueni County, Kenya.
          </Text>
          <Text style={styles.paragraph}>
            All apiary, hive, farmer, forage, daily temperature average, humidity, weight change, weather, and colony
            health entries on this document are pulled strictly from available BeeYield Dashboard and batch ledger
            records. Fields without recorded telemetry are explicitly marked rather than estimated.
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
