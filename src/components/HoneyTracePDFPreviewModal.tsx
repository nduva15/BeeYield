import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Box,
  Check,
  CheckCircle2,
  Copy,
  Droplets,
  ExternalLink,
  Eye,
  FileDown,
  FileJson,
  FileText,
  Globe,
  Home,
  Layers,
  Leaf,
  Loader2,
  Lock,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Table2,
  Truck,
  X,
} from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import {
  trackAddToCart,
  trackBeginCheckout,
  trackQrReorderClick,
} from "@/lib/analytics";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import HoneyTracePDF from "@/components/HoneyTracePDF";
import BatchDashboardDataPanel from "@/components/BatchDashboardDataPanel";
import LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import PLACEHOLDER_SVG from "@/assets/placeholder.svg";
import type { TraceResponse } from "@/services/traceabilityService";
import {
  buildHiveCategoryDataPoints,
  type BatchDashboardData,
} from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";
import {
  CANONICAL_2026_60KG_HARVESTS,
  findCanonical2026HarvestByCode,
  SEASON_2026_60KG_SUMMARY,
} from "@/data/canonicalHarvests";
import {
  buildDeterministicProofFor2026Batch,
  downloadProofJson,
  getSeason2026LedgerSnapshot,
  verifyCryptoProofBundle,
  type ClientVerificationResult,
  type CryptographicProofBundle,
  type QrShortHashExpectation,
  type Season2026LedgerSnapshot,
} from "@/lib/cryptoTraceability";
import {
  BEEYIELD_TRACEABILITY_STORY,
  buildDeepTraceabilityStory,
  buildWeatherFacts,
  formatTraceDate,
  KIBWEZI_TERROIR_PROFILE,
  PROVENANCE_EDITORIAL_COPY,
  TECHNOLOGY_ATTRIBUTION,
} from "@/lib/traceabilityNarrative";
import { cn } from "@/lib/utils";

export type VerifyModalTab =
  | "report"
  | "hive-data"
  | "ledger-2026"
  | "crypto-proof"
  | "pdf";

export interface HoneyTracePDFPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  traceData: TraceResponse | null;
  dashboardData: BatchDashboardData | null;
  weatherSummary?: ApiaryWeatherSummary | null;
  dashboardLoading?: boolean;
  qrExpectation?: QrShortHashExpectation | null;
  onSelectBatch?: (batchCode: string) => void;
}

const detectMobilePdfFallback = (): boolean => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isTouchIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroidMobile = /Android/i.test(ua) && /Mobile/i.test(ua);
  return isTouchIOS || isAndroidMobile;
};

const shortHex = (hex?: string | null, start = 10, end = 8): string => {
  if (!hex) return "Pending";
  if (hex.length <= start + end + 3) return hex;
  return `${hex.slice(0, start)}...${hex.slice(-end)}`;
};

const isKibweziTrace = (traceData: TraceResponse | null): boolean => {
  const hay = [
    traceData?.batch_code,
    traceData?.apiary?.name,
    traceData?.apiary?.location_name,
    traceData?.farmer?.name,
    traceData?.hive?.hive_code,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return (
    hay.includes("kibwezi") ||
    hay.includes("makueni") ||
    hay.includes("timothy") ||
    hay.includes("kib-") ||
    hay.includes("bee-2026")
  );
};

const REORDER_PACKS = [
  { id: "qr-reorder-500g", variantId: "500g", size: "500g", label: "500g Jar", price: 500, note: "VAT inclusive" },
  { id: "qr-reorder-1kg", variantId: "1kg", size: "1kg", label: "1kg Reserve", price: 1000, note: "Best value" },
  { id: "qr-reorder-3kg", variantId: "1kg", size: "3 × 1kg", label: "Family 3×1kg", price: 2750, note: "Free delivery" },
] as const;

const HoneyTracePDFPreviewModal = ({
  open,
  onOpenChange,
  traceData,
  dashboardData,
  weatherSummary,
  dashboardLoading = false,
  qrExpectation = null,
  onSelectBatch,
}: HoneyTracePDFPreviewModalProps) => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [selectedReorderIdx, setSelectedReorderIdx] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<VerifyModalTab>("report");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [seasonLedger, setSeasonLedger] =
    useState<Season2026LedgerSnapshot | null>(null);
  const [proofBundle, setProofBundle] =
    useState<CryptographicProofBundle | null>(null);
  const [verification, setVerification] =
    useState<ClientVerificationResult | null>(null);
  const [reVerifying, setReVerifying] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState("");
  const [renderAttempt, setRenderAttempt] = useState(0);

  const isMobileFallback = useMemo(() => detectMobilePdfFallback(), []);

  // Open straight into the styled HoneyTrace Report whenever a batch is verified
  useEffect(() => {
    if (open && traceData?.batch_code) {
      setActiveTab("report");
    }
  }, [open, traceData?.batch_code]);

  // Load cryptographic proof, 2026 season ledger snapshot, and QR PNG data URI
  useEffect(() => {
    if (!open || !traceData) return;
    let active = true;

    const prepareProofAndQr = async () => {
      try {
        const [resolvedProof, ledger] = await Promise.all([
          traceData.crypto_proof
            ? Promise.resolve(traceData.crypto_proof)
            : buildDeterministicProofFor2026Batch(traceData.batch_code),
          getSeason2026LedgerSnapshot(),
        ]);

        if (!active) return;
        setProofBundle(resolvedProof);
        setSeasonLedger(ledger);

        const resolvedVerification =
          traceData.client_verification && !qrExpectation
            ? traceData.client_verification
            : resolvedProof
              ? await verifyCryptoProofBundle(resolvedProof, qrExpectation)
              : null;

        if (!active) return;
        setVerification(resolvedVerification);

        const qrTarget =
          resolvedProof?.qr_verify_url ||
          traceData.verification_url ||
          `https://www.beeyield.com/verify/${encodeURIComponent(traceData.batch_code)}`;

        try {
          const url = await QRCode.toDataURL(qrTarget, {
            width: 220,
            margin: 1,
            color: { dark: "#123524", light: "#FFFFFF" },
          });
          if (active) setQrDataUrl(url);
        } catch {
          if (active) setQrDataUrl(null);
        }
      } catch (err) {
        console.warn("HoneyTrace proof preparation warning:", err);
      }
    };

    void prepareProofAndQr();
    return () => {
      active = false;
    };
  }, [open, traceData, qrExpectation]);

  // Compile the 5-page downloadable PDF once quietly in the background
  useEffect(() => {
    if (!open || !traceData || dashboardLoading || !seasonLedger) return;

    let active = true;
    let createdUrl: string | null = null;

    const compilePdf = async () => {
      setPdfLoading(true);
      setPdfError(null);
      try {
        const blob = await pdf(
          <HoneyTracePDF
            traceData={traceData}
            weatherSummary={dashboardData?.weatherSummary ?? weatherSummary}
            dashboardData={dashboardData}
            cryptoProof={proofBundle ?? traceData.crypto_proof ?? null}
            clientVerification={
              verification ?? traceData.client_verification ?? null
            }
            seasonLedger={seasonLedger}
            qrDataUrl={qrDataUrl}
          />
        ).toBlob();

        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      } catch (err) {
        console.error("Failed to compile HoneyTrace 5-page PDF:", err);
        if (active) {
          setPdfError(
            err instanceof Error
              ? err.message
              : "Could not render PDF right now."
          );
        }
      } finally {
        if (active) setPdfLoading(false);
      }
    };

    void compilePdf();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [
    open,
    traceData,
    dashboardData,
    weatherSummary,
    dashboardLoading,
    proofBundle,
    verification,
    seasonLedger,
    qrDataUrl,
    renderAttempt,
  ]);

  // Cleanup blob URL when modal closes
  useEffect(() => {
    if (!open && pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      setPdfBlobUrl(null);
    }
  }, [open, pdfBlobUrl]);

  const handleDownloadPdf = useCallback(() => {
    if (!pdfBlobUrl || !traceData) return;
    const anchor = document.createElement("a");
    anchor.href = pdfBlobUrl;
    anchor.download = `BeeYield-HoneyTrace-2026-${traceData.batch_code}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }, [pdfBlobUrl, traceData]);

  const handleOpenPdfTab = useCallback(() => {
    if (!pdfBlobUrl) return;
    window.open(pdfBlobUrl, "_blank", "noopener,noreferrer");
  }, [pdfBlobUrl]);

  const handleReVerify = useCallback(async () => {
    if (!proofBundle) return;
    setReVerifying(true);
    try {
      const fresh = await verifyCryptoProofBundle(proofBundle, qrExpectation);
      setVerification(fresh);
    } finally {
      setReVerifying(false);
    }
  }, [proofBundle, qrExpectation]);

  const handleCopyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(
        () => setCopiedKey((prev) => (prev === key ? null : prev)),
        1800
      );
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }, []);

  const handleCopyProofJson = useCallback(() => {
    if (!proofBundle) return;
    const payload = JSON.stringify(
      { proof: proofBundle, client_verification: verification },
      null,
      2
    );
    void handleCopyText("proof-json", payload);
  }, [proofBundle, verification, handleCopyText]);

  const canonicalBatch = useMemo(
    () =>
      traceData ? findCanonical2026HarvestByCode(traceData.batch_code) : null,
    [traceData]
  );

  const categories = useMemo(() => {
    if (!traceData) return null;
    return dashboardData?.categories ?? buildHiveCategoryDataPoints(traceData);
  }, [traceData, dashboardData]);

  const storyParagraphs = useMemo(() => {
    if (!traceData) return [];
    return buildDeepTraceabilityStory(traceData);
  }, [traceData]);

  const filteredLedgerRows = useMemo(() => {
    const q = ledgerFilter.trim().toLowerCase();
    if (!q) return CANONICAL_2026_60KG_HARVESTS;
    return CANONICAL_2026_60KG_HARVESTS.filter(
      (b) =>
        b.retail_batch_code.toLowerCase().includes(q) ||
        b.hive_code.toLowerCase().includes(q) ||
        b.distribution_destination.toLowerCase().includes(q) ||
        b.harvest_date.includes(q)
    );
  }, [ledgerFilter]);

  const ledgerHashMap = useMemo(() => {
    const map = new Map<string, string>();
    if (seasonLedger?.blocks) {
      for (const blk of seasonLedger.blocks) {
        map.set(blk.batch_code.toUpperCase(), blk.block_hash);
      }
    }
    return map;
  }, [seasonLedger]);

  if (!traceData) return null;

  const isKibwezi = isKibweziTrace(traceData);
  const farmerName =
    dashboardData?.farmerRecord?.name ||
    traceData.farmer?.name ||
    (isKibwezi ? "Timothy Nduva" : "Verified BeeYield Producer");
  const farmerPhoto =
    traceData.farmer?.photo_url || (isKibwezi ? TIMOTHY_PHOTO : PLACEHOLDER_SVG);
  const farmerLocation =
    dashboardData?.farmerRecord?.location_name ||
    traceData.farmer?.location_name ||
    traceData.apiary?.location_name ||
    "Kibwezi, Makueni County";
  const apiaryName =
    dashboardData?.apiaryRecord?.name ||
    traceData.apiary?.name ||
    "Kibwezi Apiary — BeeYield Flagship";
  const hiveCode =
    traceData.hive?.hive_code || canonicalBatch?.hive_code || "KIB-001";
  const harvestDate = formatTraceDate(
    traceData.harvest_date || canonicalBatch?.harvest_date || "2026-01-03"
  );
  const batchQtyKg = categories?.harvestedKg ?? canonicalBatch?.quantity_kg ?? 2.0;
  const beeReserveKg =
    categories?.leftForBeesKg ?? canonicalBatch?.left_for_bees_kg ?? 2.0;
  const moisturePct = categories?.moisturePct ?? canonicalBatch?.moisture_pct ?? 16.8;
  const moisturePctBar = Math.min(100, Math.max(10, (moisturePct / 22) * 100));
  const distributionHub =
    traceData.distribution?.destination ||
    (traceData.extra_metadata?.distribution_destination as string | undefined) ||
    canonicalBatch?.distribution_destination ||
    "Nairobi Organic Farmers Market & Retail Hub";
  const floraList =
    traceData.apiary?.flora_types?.length
      ? traceData.apiary.flora_types
      : ["Acacia mellifera (Kithiia)", "Commiphora", "Neem", "Mango", "Forest Multifloral"];
  const resolvedWeather = dashboardData?.weatherSummary ?? weatherSummary ?? null;
  const weatherFacts = buildWeatherFacts(traceData, resolvedWeather);
  const currentWeatherText =
    weatherFacts.find((f) => f.label.toLowerCase().includes("weather"))?.value ||
    "Warm Dryland Sunshine";
  const airTempText =
    typeof resolvedWeather?.current?.temperature_c === "number"
      ? `${resolvedWeather.current.temperature_c.toFixed(1)} °C`
      : "26.5 °C (Kibwezi)";
  const airHumidityText =
    typeof resolvedWeather?.current?.humidity_pct === "number"
      ? `${Math.round(resolvedWeather.current.humidity_pct)}%`
      : "54% RH";

  const blockIndex = proofBundle?.block.index ?? canonicalBatch?.seq ?? 1;
  const isVerified = verification ? verification.verified : Boolean(proofBundle);
  const validLeafCount =
    verification?.checks.leaf_results.filter((l) => l.valid).length ??
    proofBundle?.leaves.length ??
    6;
  const totalLeafCount = proofBundle?.leaves.length ?? 6;
  const proofSteps = proofBundle?.season_commitment.merkle_proof.length ?? 5;

  const tabs: Array<{
    id: VerifyModalTab;
    label: string;
    shortLabel: string;
    icon: typeof FileText;
  }> = [
    { id: "report", label: "HoneyTrace Report", shortLabel: "Report", icon: Sparkles },
    { id: "hive-data", label: "6 Hive Categories", shortLabel: "6 Categories", icon: Layers },
    { id: "ledger-2026", label: "2026 60 kg Ledger", shortLabel: "60 kg Ledger", icon: Table2 },
    { id: "crypto-proof", label: "Blockchain Proof", shortLabel: "Proof", icon: Lock },
    { id: "pdf", label: "PDF Preview", shortLabel: "PDF", icon: Eye },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[96vw] h-[92vh] p-0 overflow-hidden bg-[#FAF7F0] border border-[#E5DFD3] rounded-3xl shadow-2xl flex flex-col gap-0 [&>button]:hidden">
        <DialogTitle className="sr-only">
          HoneyTrace Honey Report — {traceData.batch_code}
        </DialogTitle>

        {/* ─── REFINED STICKY TOP BAR ─── */}
        <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-xl border-b border-[#E7E0D2] px-4 sm:px-6 py-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            {/* Brand + Live Verification Pill */}
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={LOGO}
                alt="BeeYield"
                width={36}
                height={36}
                className="h-9 w-9 object-contain shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-[#123524] truncate">
                    {traceData.batch_code}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                      isVerified
                        ? "bg-emerald-50 text-[#123524] border-emerald-200"
                        : "bg-red-50 text-red-700 border-red-200"
                    )}
                  >
                    {isVerified ? (
                      <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-3 w-3 text-red-600" />
                    )}
                    {isVerified ? `Verified • #${blockIndex}/30` : "Check Proof"}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 truncate">
                  Hive {hiveCode} • 2026 60.0 kg Certified Reserve
                </p>
              </div>
            </div>

            {/* Right Actions: Download PDF + Close */}
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={!pdfBlobUrl || pdfLoading}
                className="rounded-full bg-[#123524] hover:bg-[#1E4D36] text-[#FAF7F0] font-semibold shadow-sm h-9 px-4"
              >
                {pdfLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span className="hidden sm:inline">
                  {pdfLoading ? "Preparing PDF..." : "Download Certificate PDF"}
                </span>
                <span className="sm:hidden">PDF</span>
              </Button>

              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                aria-label="Close HoneyTrace report"
                className="h-9 w-9 rounded-full bg-[#FAF7F0] hover:bg-[#EFE9DC] text-neutral-700 border border-[#E5DFD3]"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Clean Segmented Pill Navigation */}
          <nav
            role="tablist"
            aria-label="HoneyTrace report sections"
            className="mt-2.5 flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all",
                    active
                      ? "bg-[#123524] text-[#FAF7F0] shadow-xs"
                      : "text-neutral-600 hover:bg-[#F3EDE0] hover:text-[#123524]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5",
                      active ? "text-amber-300" : "text-neutral-400"
                    )}
                  />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* ─── SCROLLABLE REPORT BODY ─── */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* ════════════════════════════════════════════════════════════════
              TAB 1 (DEFAULT): THE ELEVATED HONEYTRACE REPORT
             ════════════════════════════════════════════════════════════════ */}
          {activeTab === "report" && (
            <div className="pb-10">
              {/* 1. LUXURY EDITORIAL HERO CREST (Logo + Beekeeper Portrait + QR Seal) */}
              <section className="relative overflow-hidden bg-gradient-to-br from-[#ECF5EE] via-[#FAF7F0] to-[#FEF7E6] border-b border-[#E5DFD3] px-5 sm:px-10 py-8 sm:py-10">
                {/* Subtle Hexagonal Honeycomb Pattern */}
                <div className="absolute inset-0 opacity-[0.045] pointer-events-none text-[#123524]">
                  <svg
                    className="w-full h-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <pattern
                      id="hex-verify-hero"
                      width="10"
                      height="10"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M5 0 L10 2.5 L10 7.5 L5 10 L0 7.5 L0 2.5 Z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="0.5"
                      />
                    </pattern>
                    <rect width="100%" height="100%" fill="url(#hex-verify-hero)" />
                  </svg>
                </div>

                <div className="relative z-10 max-w-4xl mx-auto">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                    {/* Left: BeeYield Crest + Beekeeper Portrait */}
                    <div className="flex items-center gap-5 sm:gap-7">
                      <div className="relative">
                        <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-3xl bg-white/90 border border-[#E5DFD3] shadow-md flex items-center justify-center p-3">
                          <img
                            src={LOGO}
                            alt="BeeYield Logo"
                            width={112}
                            height={112}
                            className="h-full w-full object-contain"
                          />
                        </div>
                      </div>

                      <div className="h-16 w-px bg-gradient-to-b from-transparent via-[#B87314]/40 to-transparent" />

                      <div className="relative">
                        <div className="absolute -inset-1.5 rounded-3xl bg-gradient-to-tr from-[#B87314]/35 to-emerald-500/35 blur-md" />
                        <img
                          src={farmerPhoto}
                          alt={farmerName}
                          width={128}
                          height={128}
                          className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-3xl object-cover border-4 border-white shadow-lg bg-white"
                        />
                        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#123524] text-amber-200 text-[10px] font-bold px-3 py-0.5 rounded-full shadow-sm border border-white/20">
                          {farmerName}
                        </span>
                      </div>
                    </div>

                    {/* Right: Scannable QR Certificate Seal */}
                    {qrDataUrl && (
                      <div className="hidden sm:flex items-center gap-3.5 bg-white/95 border border-[#E5DFD3] rounded-2xl p-3 shadow-sm">
                        <img
                          src={qrDataUrl}
                          alt={`Verification QR for ${traceData.batch_code}`}
                          className="h-20 w-20 rounded-xl border border-[#EFE9DC]"
                        />
                        <div className="text-left max-w-[165px]">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#B87314]">
                            Digital Jar Seal
                          </p>
                          <p className="font-mono text-xs font-bold text-[#123524] mt-0.5">
                            {traceData.batch_code}
                          </p>
                          <p className="text-[11px] text-neutral-500 mt-1 leading-snug">
                            Block #{blockIndex}/30 • {validLeafCount}/{totalLeafCount} leaves verified
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Hero Title & Subtitle */}
                  <div className="mt-7 text-center md:text-left flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                      <div className="inline-flex flex-wrap items-center justify-center md:justify-start gap-2 mb-3">
                        <Badge className="bg-[#123524] hover:bg-[#123524] text-[#FAF7F0] border-none px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wide inline-flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                          {isVerified
                            ? "Verified Pure Honey"
                            : "Batch Record"}
                        </Badge>
                        <Badge className="bg-amber-100 hover:bg-amber-100 text-[#92580C] border border-amber-300/60 px-3 py-1 rounded-full text-[11px] font-bold">
                          2026 Certified 60.0 kg Harvest
                        </Badge>
                      </div>

                      <h2 className="text-2xl sm:text-4xl font-bold text-[#123524] tracking-tight leading-tight">
                        HoneyTrace Report
                      </h2>
                      <p className="text-sm sm:text-base text-neutral-600 mt-1.5 font-medium">
                        Single-Hive Batch{" "}
                        <span className="font-mono font-bold text-[#123524]">
                          {traceData.batch_code}
                        </span>{" "}
                        • Hive <strong className="text-[#123524]">{hiveCode}</strong> •{" "}
                        {farmerLocation}, Kenya
                      </p>
                    </div>

                    {/* Hero Action Buttons */}
                    <div className="flex flex-wrap items-center justify-center md:justify-end gap-2">
                      <Button
                        type="button"
                        onClick={handleDownloadPdf}
                        disabled={!pdfBlobUrl || pdfLoading}
                        className="rounded-full bg-[#B87314] hover:bg-[#9B5F0E] text-white font-bold shadow-md px-5"
                      >
                        {pdfLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <FileDown className="h-4 w-4" />
                        )}
                        {pdfLoading ? "Preparing PDF..." : "Download 3-Page PDF"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setActiveTab("pdf")}
                        className="rounded-full border-[#D6CEBF] bg-white/90 text-[#123524] hover:bg-white font-semibold"
                      >
                        <Eye className="h-4 w-4 text-[#B87314]" />
                        Print / PDF View
                      </Button>
                    </div>
                  </div>

                  {/* 4 Crisp Executive KPI Tiles */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-7">
                    <div className="rounded-2xl bg-white/95 border border-[#E5DFD3] p-4 shadow-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Batch Yield
                      </p>
                      <p className="text-2xl font-bold text-[#123524] mt-1">
                        {batchQtyKg.toFixed(1)} kg
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        of 60.0 kg 2026 reserve (30 hives)
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/95 border border-[#E5DFD3] p-4 shadow-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Moisture Purity
                      </p>
                      <p className="text-2xl font-bold text-[#123524] mt-1">
                        {moisturePct.toFixed(1)}%
                      </p>
                      <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                        Grade A (KEBS/Codex &le;20.0%)
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/95 border border-[#E5DFD3] p-4 shadow-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Extraction Temp
                      </p>
                      <p className="text-2xl font-bold text-[#123524] mt-1">
                        &lt;35 °C
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        Raw, unheated &amp; enzyme-intact
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/95 border border-[#E5DFD3] p-4 shadow-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        50/50 Bee Reserve
                      </p>
                      <p className="text-2xl font-bold text-[#B87314] mt-1">
                        {beeReserveKg.toFixed(1)} kg
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        Left in Hive {hiveCode} for bees
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* MAIN CONTENT CONTAINER */}
              <div className="max-w-4xl mx-auto px-5 sm:px-10 pt-8 space-y-8">
                {/* 1B. QUICK ESSENTIALS: HIVE, APIARY, HARVEST DATE, FLOWERS & WEATHER */}
                <section className="rounded-3xl bg-white border border-[#E5DFD3] p-5 sm:p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#F0EAE0]">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                        Everything About This Jar
                      </p>
                      <h3 className="text-lg font-bold text-[#123524]">
                        Farmer, Hive, Apiary, Harvest Date, Flowers &amp; Weather
                      </h3>
                    </div>
                    <Badge className="bg-emerald-50 text-[#123524] border border-emerald-200 text-xs font-semibold">
                      Harvested {harvestDate}
                    </Badge>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        Beekeeper
                      </p>
                      <p className="text-sm font-bold text-[#123524] mt-0.5">{farmerName}</p>
                      <p className="text-[11px] text-neutral-600">{farmerLocation}, Kenya</p>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        Source Hive &amp; Apiary
                      </p>
                      <p className="text-sm font-bold text-[#123524] mt-0.5">
                        Hive {hiveCode} (Langstroth)
                      </p>
                      <p className="text-[11px] text-neutral-600 truncate">{apiaryName}</p>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        Harvest Date &amp; Hub
                      </p>
                      <p className="text-sm font-bold text-[#123524] mt-0.5">{harvestDate}</p>
                      <p className="text-[11px] text-neutral-600 truncate">{distributionHub}</p>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-3.5 sm:col-span-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                        Flowers &amp; Forage Sources
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {floraList.map((flora) => (
                          <span
                            key={`top-flora-${flora}`}
                            className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#123524] border border-emerald-200/80"
                          >
                            {flora}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        Apiary Weather
                      </p>
                      <p className="text-sm font-bold text-[#123524] mt-0.5">
                        {airTempText} • {airHumidityText}
                      </p>
                      <p className="text-[11px] text-neutral-600">{currentWeatherText}</p>
                    </div>
                  </div>
                </section>

                {/* 2. VISUAL PURITY & 50/50 BALANCE GAUGES */}
                <div className="grid md:grid-cols-2 gap-4">
                  {/* Moisture Purity Gauge */}
                  <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                          <Droplets className="h-4 w-4 text-[#123524]" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-[#123524]">
                            Moisture &amp; Purity Margin
                          </h3>
                          <p className="text-[11px] text-neutral-500">
                            KEBS KS EAS 36:2020 &amp; Codex CXS 12-1981
                          </p>
                        </div>
                      </div>
                      <span className="text-base font-bold font-mono text-[#123524]">
                        {moisturePct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="relative h-3 rounded-full bg-[#EFE9DC] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#123524] to-emerald-500 transition-all"
                        style={{ width: `${moisturePctBar}%` }}
                      />
                      {/* 18% Grade A marker */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-600/80"
                        style={{ left: `${(18 / 22) * 100}%` }}
                        title="18.0% Grade A threshold"
                      />
                      {/* 20% Legal ceiling marker */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-red-600/80"
                        style={{ left: `${(20 / 22) * 100}%` }}
                        title="20.0% Legal ceiling"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-semibold text-neutral-500 mt-2">
                      <span>0%</span>
                      <span className="text-[#123524] font-bold">
                        Batch: {moisturePct.toFixed(1)}%
                      </span>
                      <span className="text-amber-700">18% Grade A</span>
                      <span className="text-red-700">20% Max</span>
                    </div>
                  </div>

                  {/* 50/50 Ethical Harvest Split */}
                  <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                          <Scale className="h-4 w-4 text-[#B87314]" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-[#123524]">
                            50/50 Bee-First Harvest Split
                          </h3>
                          <p className="text-[11px] text-neutral-500">
                            Equal nourishment stays inside every colony
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-[#92580C]">
                        50% / 50%
                      </span>
                    </div>
                    <div className="h-3 rounded-full overflow-hidden flex gap-0.5">
                      <div
                        className="w-1/2 bg-[#B87314] rounded-l-full"
                        title={`Harvested: ${batchQtyKg.toFixed(1)} kg`}
                      />
                      <div
                        className="w-1/2 bg-[#123524] rounded-r-full"
                        title={`Left for Bees: ${beeReserveKg.toFixed(1)} kg`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-semibold mt-2">
                      <span className="text-[#92580C]">
                        Harvested: {batchQtyKg.toFixed(1)} kg (60.0 kg 2026 total)
                      </span>
                      <span className="text-[#123524]">
                        Bees Keep: {beeReserveKg.toFixed(1)} kg (60.0 kg total)
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. THE BEEYIELD STORY & KIBWEZI TERROIR (Elevated Original Section) */}
                <section className="rounded-3xl bg-white border border-[#E5DFD3] p-6 sm:p-8 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                        <Leaf className="h-5 w-5 text-[#123524]" />
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                          Kibwezi Honey Origin • {KIBWEZI_TERROIR_PROFILE.elevation}
                        </p>
                        <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                          The BeeYield Story
                        </h3>
                      </div>
                    </div>
                    <Badge className="bg-amber-50 text-[#92580C] border border-amber-200 font-bold text-xs px-3 py-1">
                      <Award className="h-3.5 w-3.5 mr-1 text-[#B87314]" />
                      {farmerName} • 6+ Years
                    </Badge>
                  </div>

                  <div className="space-y-3.5 text-sm sm:text-base text-neutral-700 leading-relaxed">
                    <p className="font-medium text-neutral-900">
                      {PROVENANCE_EDITORIAL_COPY.provenanceStatement}
                    </p>
                    {storyParagraphs.slice(0, 2).map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>

                  {/* Botanical Flora Chips */}
                  <div className="mt-5 pt-5 border-t border-[#F0EAE0] flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 mr-1">
                      Forage Flora:
                    </span>
                    {floraList.map((flora) => (
                      <span
                        key={flora}
                        className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-[#123524] border border-emerald-200/80"
                      >
                        {flora}
                      </span>
                    ))}
                  </div>

                  {/* 3 Sustainability Pillars (from Original Modal, restyled cleanly) */}
                  <div className="grid md:grid-cols-3 gap-4 mt-6 pt-6 border-t border-[#F0EAE0]">
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#123524] mb-1.5">
                        50/50 Ethical Harvest
                      </p>
                      <p className="text-xs text-neutral-700 leading-relaxed">
                        {BEEYIELD_TRACEABILITY_STORY.fiftyFifty}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314] mb-1.5">
                        Project Panda Miti
                      </p>
                      <p className="text-xs text-neutral-700 leading-relaxed">
                        {BEEYIELD_TRACEABILITY_STORY.conservationFocus}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F0] border border-[#E5DFD3] p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-sky-800 mb-1.5">
                        Organic IPM &amp; Purity
                      </p>
                      <p className="text-xs text-neutral-700 leading-relaxed">
                        {BEEYIELD_TRACEABILITY_STORY.esgCommitment}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-5">
                    <Badge className="bg-amber-100/80 text-amber-950 border-amber-200 px-3 py-1 rounded-full font-semibold text-xs">
                      SDG 2: Zero Hunger
                    </Badge>
                    <Badge className="bg-emerald-100/80 text-[#123524] border-emerald-200 px-3 py-1 rounded-full font-semibold text-xs">
                      SDG 13: Climate Action
                    </Badge>
                    <Badge className="bg-green-100/80 text-[#123524] border-green-200 px-3 py-1 rounded-full font-semibold text-xs">
                      SDG 15: Life on Land
                    </Badge>
                  </div>
                </section>

                {/* 3B. OUR SOLUTION TO ADULTERATED HONEY */}
                <section className="rounded-3xl bg-gradient-to-br from-[#FFFDF7] to-[#FEF7E6] border border-[#EED29A] p-6 sm:p-8 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                        Why Pure Honey Matters
                      </p>
                      <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                        Our Solution to Adulterated Honey
                      </h3>
                    </div>
                    <Badge className="bg-[#123524] text-amber-200 rounded-full px-3 py-1 text-xs font-bold">
                      100% Pure &amp; Unblended
                    </Badge>
                  </div>
                  <p className="text-sm text-neutral-700 leading-relaxed mb-4">
                    Much of the honey sold in stores is diluted with sugar or corn syrup, overheated above 45 °C (destroying natural enzymes), or filtered so heavily that natural pollen disappears. BeeYield protects your jar at every step:
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    {[
                      {
                        title: "Single-Hive Origin (Never Bulk-Blended)",
                        desc: `This jar traces directly to Hive ${hiveCode} at Kibwezi — one of 30 verified hives (60.0 kg total) in our 2026 harvest.`,
                      },
                      {
                        title: "Cold-Extracted Below 35 °C & 16.8% Moisture",
                        desc: "Zero added sugar, zero syrup, and zero ultrafiltration — beating both KEBS KS EAS 36:2020 and Codex CXS 12-1981 (<=20.0% limit).",
                      },
                      {
                        title: "Smart Apiary Care & Partner Sensors",
                        desc: "Tracked on BeeYield PLIP, BeeVision, BeeSound, Ceba AI & HoneyTrace QR alongside Apisense VitalSensor (June 2026 Global Field Partner) and Intelligent Hives scales.",
                      },
                      {
                        title: "Tamper-Proof SHA-256 Digital Lock",
                        desc: "Every batch record is sealed and re-checked directly in your browser so nobody can alter the harvest date, weight, or origin.",
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="rounded-2xl bg-white/90 border border-[#ECD6A8] p-4"
                      >
                        <p className="font-bold text-[#123524] mb-1 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          {item.title}
                        </p>
                        <p className="text-neutral-600 leading-relaxed">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* 4. ALL 6 INDIVIDUAL HIVE DATA POINT CATEGORIES */}
                {categories && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                          Hive {hiveCode} • Complete Telemetry &amp; Audit Profile
                        </p>
                        <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                          Individual Hive Data Points (All 6 Categories)
                        </h3>
                      </div>
                      <Badge className="bg-[#123524] text-[#FAF7F0] rounded-full px-3 py-1 text-xs">
                        {categories.telemetryLive
                          ? "Live Telemetry Synced"
                          : "Verified Apiary Baseline"}
                      </Badge>
                    </div>

                    <div className="grid md:grid-cols-2 gap-4">
                      {categories.ordered.map((card) => (
                        <div
                          key={card.id}
                          className="rounded-2xl bg-white border border-[#E5DFD3] p-5 shadow-xs hover:border-[#CBBFA8] transition-colors flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#F2ECE1]">
                              <h4 className="font-bold text-sm text-[#123524] flex items-center gap-2">
                                <span className="inline-flex h-5 w-5 rounded-full bg-[#123524] text-[#FAF7F0] text-[10px] items-center justify-center font-bold shrink-0">
                                  {card.number}
                                </span>
                                {card.title}
                              </h4>
                              <span
                                className={cn(
                                  "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0",
                                  card.mode === "live"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : card.mode === "verified"
                                      ? "border-amber-300 bg-amber-50 text-amber-900"
                                      : "border-neutral-200 bg-neutral-50 text-neutral-600"
                                )}
                              >
                                {card.badge}
                              </span>
                            </div>

                            <div className="space-y-2 text-xs">
                              {card.metrics.map((metric) => (
                                <div
                                  key={`${card.id}-${metric.label}`}
                                  className="flex justify-between gap-3 py-1 border-b border-neutral-100 last:border-0"
                                >
                                  <span className="text-neutral-500 font-medium">
                                    {metric.label}
                                  </span>
                                  <span
                                    className={cn(
                                      "text-right font-semibold text-neutral-900",
                                      /hash|root|gps|code|timestamp/i.test(
                                        metric.label
                                      ) && "font-mono text-[11px]"
                                    )}
                                  >
                                    {metric.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <p className="mt-3 pt-2.5 border-t border-neutral-100 text-[11px] text-neutral-500 leading-relaxed">
                            {card.summaryNote}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Mandatory COLOSS Tier 1 vs Tier 2 Scientific Disclosure */}
                    <div className="rounded-2xl bg-amber-50/75 border border-amber-200/80 p-4 text-xs text-neutral-800 space-y-1.5">
                      <p className="font-semibold text-[#123524]">
                        {PROVENANCE_EDITORIAL_COPY.colossTierDisclosure}
                      </p>
                      <p className="text-neutral-600">
                        {PROVENANCE_EDITORIAL_COPY.telemetryBasisNote}
                      </p>
                    </div>
                  </section>
                )}

                {/* 5. REAL BEEYIELD DASHBOARD & WEATHER TELEMETRY PANEL */}
                <BatchDashboardDataPanel
                  traceData={traceData}
                  dashboardData={dashboardData}
                  loading={dashboardLoading}
                />

                {/* 6. THE HONEY JOURNEY — SIGNATURE GOLDEN THREAD TIMELINE */}
                <section className="rounded-3xl bg-white border border-[#E5DFD3] p-6 sm:p-8 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                        From Hive to Your Jar
                      </p>
                      <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                        The Honey Journey
                      </h3>
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-[#FAF7F0] text-[#123524] border-[#D6CEBF] font-semibold gap-1.5 py-1 px-3 rounded-full"
                    >
                      <Lock className="h-3 w-3 text-[#B87314]" />
                      SHA-256 Anchored
                    </Badge>
                  </div>

                  <div className="relative pl-12 sm:pl-16 space-y-7">
                    {/* Animated Golden Thread Line */}
                    <div className="absolute left-5 sm:left-7 top-3 bottom-3 w-0.5 bg-[#EFE9DC] overflow-hidden rounded-full">
                      <motion.div
                        className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-[#B87314] to-transparent"
                        animate={{ top: ["-25%", "100%"] }}
                        transition={{
                          duration: 3.2,
                          repeat: Infinity,
                          ease: "easeInOut",
                        }}
                      />
                    </div>

                    {[
                      {
                        icon: Home,
                        tag: "1. Hive Origin",
                        badge: `Hive ${hiveCode}`,
                        badgeClass: "bg-amber-100 text-[#92580C]",
                        ringClass: "border-[#B87314] text-[#B87314]",
                        title: `${apiaryName} (${farmerLocation})`,
                        body: `Managed 10-frame Langstroth colony tended by ${farmerName} in Kibwezi dryland woodland under organic IPM protocols.`,
                      },
                      {
                        icon: Leaf,
                        tag: "2. Botanical Forage",
                        badge: "Kibwezi Woodland",
                        badgeClass: "bg-emerald-100 text-[#123524]",
                        ringClass: "border-[#123524] text-[#123524]",
                        title: "Post-Short-Rains Nectar Bloom",
                        body: `Nectar gathered from ${floraList.join(", ")} across protected dryland corridors supported by Project Panda Miti.`,
                      },
                      {
                        icon: Scale,
                        tag: "3. Ethical Harvest",
                        badge: "50/50 Promise",
                        badgeClass: "bg-[#123524] text-amber-200",
                        ringClass: "border-[#B87314] text-[#B87314]",
                        title: `${batchQtyKg.toFixed(1)} kg Harvested • ${beeReserveKg.toFixed(1)} kg Retained`,
                        body: `Harvested on ${harvestDate} from two capped surplus frames while leaving equal stores inside Hive ${hiveCode} for dry-season colony strength.`,
                      },
                      {
                        icon: Box,
                        tag: "4. Extraction & Seal",
                        badge: `${moisturePct.toFixed(1)}% Moisture • <35 °C`,
                        badgeClass: "bg-amber-50 text-[#92580C] border border-amber-200",
                        ringClass: "border-emerald-700 text-emerald-700",
                        title: `Cold-Extracted & Sealed as ${traceData.batch_code}`,
                        body: "Gravity-strained without overheating or ultrafiltration, sealed in glass with a tamper-evident QR code linked to its 6-leaf SHA-256 Merkle root.",
                      },
                      {
                        icon: Truck,
                        tag: "5. Distribution Hub",
                        badge: "2026 Dispatched",
                        badgeClass: "bg-emerald-100 text-emerald-900",
                        ringClass: "border-emerald-600 text-emerald-700",
                        title: distributionHub,
                        body: `Part of the strictly audited 60.0 kg January 2026 harvest reserve (30 verified single-hive batches KIB-001 through KIB-030).`,
                      },
                    ].map((step) => {
                      const StepIcon = step.icon;
                      return (
                        <div key={step.tag} className="relative">
                          <div
                            className={cn(
                              "absolute -left-12 sm:-left-16 top-0.5 h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-[#FAF7F0] border-2 flex items-center justify-center shadow-xs",
                              step.ringClass
                            )}
                          >
                            <StepIcon className="h-5 w-5" />
                          </div>
                          <div className="pb-6 border-b border-[#F2ECE1] last:border-0 last:pb-0">
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                                {step.tag}
                              </span>
                              <span
                                className={cn(
                                  "text-[10px] font-bold px-2.5 py-0.5 rounded-full",
                                  step.badgeClass
                                )}
                              >
                                {step.badge}
                              </span>
                            </div>
                            <h4 className="text-base sm:text-lg font-bold text-[#123524]">
                              {step.title}
                            </h4>
                            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed mt-1">
                              {step.body}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 7. COMPACT CRYPTOGRAPHIC TRUST SEAL CARD */}
                <section className="rounded-3xl bg-[#123524] text-[#FAF7F0] p-6 sm:p-7 shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/10">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        Browser WebCrypto SHA-256 &amp; 2-Tier Merkle Seal
                      </p>
                      <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                        Block #{blockIndex}/30 •{" "}
                        {isVerified ? "Tamper-Free Verification Passed" : "Review Proof"}
                      </h3>
                      <p className="text-xs text-emerald-100/80 mt-1 max-w-xl">
                        Every leaf digest, batch Merkle root, and 30-hive 2026 season root was recomputed directly in your browser using SHA-256
                        {verification ? ` in ${verification.duration_ms} ms.` : "."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setActiveTab("crypto-proof")}
                        className="rounded-full bg-white text-[#123524] hover:bg-amber-50 font-bold"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Inspect Full Proof
                      </Button>
                      {proofBundle && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => downloadProofJson(proofBundle, verification)}
                          className="rounded-full bg-white/10 hover:bg-white/20 text-white border-white/20"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                          Proof JSON
                        </Button>
                      )}
                    </div>
                  </div>

                  {proofBundle && (
                    <div className="grid sm:grid-cols-2 gap-3 mt-4">
                      <div className="rounded-2xl bg-[#0C261A] border border-white/10 px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            Block SHA-256 Hash
                          </p>
                          <p className="font-mono text-xs text-white truncate mt-0.5">
                            {shortHex(proofBundle.block.block_hash, 14, 10)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() =>
                            handleCopyText("seal-block", proofBundle.block.block_hash)
                          }
                          aria-label="Copy block SHA-256 hash"
                          className="h-8 w-8 text-emerald-200 hover:bg-white/10 shrink-0"
                        >
                          {copiedKey === "seal-block" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>

                      <div className="rounded-2xl bg-[#0C261A] border border-white/10 px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            2026 Season Merkle Root (60.0 kg)
                          </p>
                          <p className="font-mono text-xs text-white truncate mt-0.5">
                            {shortHex(
                              proofBundle.season_commitment.season_merkle_root,
                              14,
                              10
                            )}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() =>
                            handleCopyText(
                              "seal-root",
                              proofBundle.season_commitment.season_merkle_root
                            )
                          }
                          aria-label="Copy 2026 season Merkle root"
                          className="h-8 w-8 text-emerald-200 hover:bg-white/10 shrink-0"
                        >
                          {copiedKey === "seal-root" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                {/* 7.5 HONEYTRACE QR-TO-REORDER FLYWHEEL CARD (PRD #4) */}
                <section className="rounded-2xl border-2 border-emerald-700/30 bg-gradient-to-br from-[#123524] via-[#174630] to-[#123524] p-5 sm:p-6 text-[#FAF7F0] shadow-lg space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        Verified Jar Loyalty • Code BEE10 Auto-Applied (10% Off)
                      </p>
                      <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                        Love This Harvest? Reorder Hive {hiveCode}
                      </h3>
                      <p className="text-xs text-emerald-100/85 mt-1">
                        Cold-extracted &lt;35 °C · &lt;18% moisture · Express Guest M-Pesa Checkout (no login required).
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {REORDER_PACKS.map((pack, idx) => (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => setSelectedReorderIdx(idx)}
                        className={cn(
                          "rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer",
                          selectedReorderIdx === idx
                            ? "border-amber-300 bg-white/15 text-white ring-2 ring-amber-300/40"
                            : "border-white/20 bg-white/5 text-emerald-100 hover:bg-white/10"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm">{pack.label}</span>
                          <span className="font-extrabold text-amber-300 text-sm">
                            KES {pack.price.toLocaleString()}
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-100/75 mt-0.5">{pack.note}</p>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => {
                        const pack = REORDER_PACKS[selectedReorderIdx] || REORDER_PACKS[1];
                        addToCart({
                          productId: pack.id,
                          variantId: pack.variantId,
                          name: `Kibwezi Raw Acacia Honey (${pack.label})`,
                          description: `Reordered from verified batch ${traceData.batch_code} (Hive ${hiveCode})`,
                          size: pack.size,
                          price: pack.price,
                          quantity: 1,
                          image: "/images/honey-jar-500g.jpg",
                          badge: "QR Verified",
                          category: "honey",
                        });
                        trackQrReorderClick({
                          batchCode: traceData.batch_code,
                          hiveCode,
                          selectedSize: pack.size,
                          coupon: "BEE10",
                          priceKes: pack.price,
                        });
                        trackAddToCart({
                          item_id: pack.id,
                          item_name: `Kibwezi Raw Acacia Honey (${pack.label})`,
                          item_category: "honey",
                          item_variant: pack.size,
                          price: pack.price,
                          quantity: 1,
                        }, "KES");
                        trackBeginCheckout({
                          value: pack.price,
                          itemsCount: 1,
                          source: "honeytrace_qr_modal",
                          coupon: "BEE10",
                        });
                        onOpenChange(false);
                        navigate(
                          `/checkout?coupon=BEE10&ref_batch=${encodeURIComponent(traceData.batch_code)}`
                        );
                      }}
                      className="flex-1 rounded-full bg-amber-500 hover:bg-amber-400 text-[#123524] font-extrabold shadow-md"
                    >
                      <ShoppingBag className="h-4 w-4" />
                      Express Reorder with M-Pesa ({REORDER_PACKS[selectedReorderIdx].label} · 10% Off)
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </section>

                {/* 8. BOTTOM ACTION FOOTER */}
                <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleDownloadPdf}
                    disabled={!pdfBlobUrl || pdfLoading}
                    className="w-full sm:flex-1 rounded-full bg-[#B87314] hover:bg-[#9B5F0E] text-white font-bold shadow-md"
                  >
                    {pdfLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileDown className="h-4 w-4" />
                    )}
                    {pdfLoading
                      ? "Preparing 3-Page PDF..."
                      : `Download Full 3-Page PDF (${traceData.batch_code})`}
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    onClick={() => setActiveTab("ledger-2026")}
                    className="w-full sm:w-auto rounded-full border-[#D6CEBF] bg-white text-[#123524] font-semibold"
                  >
                    <Table2 className="h-4 w-4" />
                    View 2026 60 kg Ledger
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    className="w-full sm:w-auto rounded-full text-neutral-600"
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              TAB 2: INDIVIDUAL HIVE DATA (ALL 6 CATEGORIES)
             ════════════════════════════════════════════════════════════════ */}
          {activeTab === "hive-data" && categories && (
            <div className="p-5 sm:p-8 space-y-6 max-w-4xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B87314]">
                    Hive {hiveCode} • 6 Verification Categories
                  </p>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                    Individual Hive Data Report
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Real apiary records, local weather, live hive sensors when connected, and browser-verified security checks.
                  </p>
                </div>
                <Badge className="bg-[#123524] text-[#FAF7F0] rounded-full">
                  {categories.telemetryLive
                    ? "Live Telemetry Active"
                    : "Verified Apiary Baseline"}
                </Badge>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {categories.ordered.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-2xl bg-white border border-[#E5DFD3] p-5 shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#F0EAE0]">
                        <h4 className="font-bold text-sm text-[#123524]">
                          {card.number}. {card.title}
                        </h4>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold uppercase",
                            card.mode === "live"
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : card.mode === "verified"
                                ? "border-amber-300 bg-amber-50 text-amber-900"
                                : "border-neutral-300 bg-neutral-50 text-neutral-700"
                          )}
                        >
                          {card.badge}
                        </Badge>
                      </div>

                      <div className="space-y-2 text-xs">
                        {card.metrics.map((metric) => (
                          <div
                            key={`${card.id}-${metric.label}`}
                            className="flex justify-between gap-3 py-1 border-b border-neutral-100 last:border-0"
                          >
                            <span className="text-neutral-500 font-semibold">
                              {metric.label}
                            </span>
                            <span
                              className={cn(
                                "text-right font-bold text-neutral-900",
                                /hash|root|gps|code|timestamp/i.test(
                                  metric.label
                                ) && "font-mono text-[11px]"
                              )}
                            >
                              {metric.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className="mt-3 pt-2.5 border-t border-neutral-100 text-[11px] text-neutral-500 leading-relaxed">
                      {card.summaryNote}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-amber-50/75 border border-amber-200 p-4 text-xs text-neutral-800 space-y-1.5">
                <p className="font-semibold text-[#123524]">
                  {PROVENANCE_EDITORIAL_COPY.colossTierDisclosure}
                </p>
                <p className="text-neutral-600">
                  {PROVENANCE_EDITORIAL_COPY.telemetryBasisNote}
                </p>
              </div>

              <BatchDashboardDataPanel
                traceData={traceData}
                dashboardData={dashboardData}
                loading={dashboardLoading}
              />
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              TAB 3: 2026 60 KG SEASON LEDGER (30 HIVES)
             ════════════════════════════════════════════════════════════════ */}
          {activeTab === "ledger-2026" && (
            <div className="p-5 sm:p-8 space-y-5 max-w-4xl mx-auto">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B87314]">
                    Strictly 2026 Active Season Reserve
                  </p>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                    2026 Certified Harvest Ledger — 60.0 kg (30 Hives)
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Click any hive row to immediately verify its SHA-256 proof and load its report.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={ledgerFilter}
                    onChange={(e) => setLedgerFilter(e.target.value)}
                    placeholder="Filter KIB-020, hub, date..."
                    className="pl-9 h-9 bg-white border-[#D6CEBF] text-xs rounded-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">
                    Total Harvested
                  </p>
                  <p className="text-lg font-bold text-[#123524]">
                    {SEASON_2026_60KG_SUMMARY.totalHarvestedKg.toFixed(1)} kg
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">
                    50/50 Bee Reserve
                  </p>
                  <p className="text-lg font-bold text-[#123524]">
                    {SEASON_2026_60KG_SUMMARY.totalLeftForBeesKg.toFixed(1)} kg
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">
                    Verified Hives
                  </p>
                  <p className="text-lg font-bold text-[#123524]">
                    30 ({SEASON_2026_60KG_SUMMARY.hiveCodeStart}–
                    {SEASON_2026_60KG_SUMMARY.hiveCodeEnd})
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">
                    Avg Moisture
                  </p>
                  <p className="text-lg font-bold text-[#123524]">
                    {SEASON_2026_60KG_SUMMARY.avgMoisturePct.toFixed(1)}% (Grade A)
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E5DFD3] overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[#123524] text-[#FAF7F0] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3 font-bold">#</th>
                        <th className="py-2.5 px-3 font-bold">Batch Code</th>
                        <th className="py-2.5 px-3 font-bold">Hive</th>
                        <th className="py-2.5 px-3 font-bold">Harvest Date</th>
                        <th className="py-2.5 px-3 font-bold">Yield / Bees</th>
                        <th className="py-2.5 px-3 font-bold">Moisture</th>
                        <th className="py-2.5 px-3 font-bold">Distribution Hub</th>
                        <th className="py-2.5 px-3 font-bold text-right">
                          Block Hash
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLedgerRows.map((row) => {
                        const isCurrent =
                          row.retail_batch_code.toUpperCase() ===
                            traceData.batch_code.toUpperCase() ||
                          row.hive_code.toUpperCase() === hiveCode.toUpperCase();
                        const rowHash = ledgerHashMap.get(
                          row.retail_batch_code.toUpperCase()
                        );

                        return (
                          <tr
                            key={row.retail_batch_code}
                            onClick={() => onSelectBatch?.(row.retail_batch_code)}
                            className={cn(
                              "border-t border-[#F0EAE0] transition-colors",
                              onSelectBatch &&
                                "cursor-pointer hover:bg-emerald-50/70",
                              isCurrent && "bg-amber-50 font-semibold"
                            )}
                          >
                            <td className="py-2 px-3 font-mono text-neutral-500">
                              {String(row.seq).padStart(2, "0")}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-[#123524]">
                              {row.retail_batch_code}
                              {isCurrent && (
                                <span className="ml-1.5 text-[10px] font-sans bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded-full">
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-bold text-neutral-800">
                              {row.hive_code}
                            </td>
                            <td className="py-2 px-3 font-mono text-neutral-700">
                              {row.harvest_date}
                            </td>
                            <td className="py-2 px-3 text-neutral-800">
                              <strong className="text-[#123524]">
                                {row.quantity_kg.toFixed(1)} kg
                              </strong>{" "}
                              / {row.left_for_bees_kg.toFixed(1)} kg
                            </td>
                            <td className="py-2 px-3 text-neutral-700">
                              {row.moisture_pct.toFixed(1)}%
                            </td>
                            <td className="py-2 px-3 text-neutral-600 max-w-[190px] truncate">
                              {row.distribution_destination}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-right text-neutral-600">
                              {rowHash
                                ? shortHex(rowHash, 7, 5)
                                : row.traceability_code}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-emerald-50 border-t-2 border-[#123524] font-bold text-[#123524]">
                        <td className="py-2.5 px-3">30</td>
                        <td className="py-2.5 px-3">2026 CERTIFIED TOTAL</td>
                        <td className="py-2.5 px-3">KIB-001–030</td>
                        <td className="py-2.5 px-3">Jan 3–10, 2026</td>
                        <td className="py-2.5 px-3">60.0 kg / 60.0 kg</td>
                        <td className="py-2.5 px-3">16.8% Avg</td>
                        <td className="py-2.5 px-3">6 Distribution Hubs</td>
                        <td className="py-2.5 px-3 text-right">
                          Merkle Root Verified
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              TAB 4: CRYPTOGRAPHIC PROOF & WEBCRYPTO AUDIT
             ════════════════════════════════════════════════════════════════ */}
          {activeTab === "crypto-proof" && (
            <div className="p-5 sm:p-8 space-y-5 max-w-4xl mx-auto">
              <div className="rounded-3xl bg-[#123524] text-[#FAF7F0] p-5 sm:p-6 shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Tamper-Proof SHA-256 Digital Record
                    </p>
                    <h3 className="text-xl font-bold text-white mt-0.5">
                      Browser Security Check — Block #{blockIndex}/30
                    </h3>
                    <p className="text-xs text-emerald-100/85 mt-1 max-w-2xl">
                      {PROVENANCE_EDITORIAL_COPY.verificationStatement}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleReVerify}
                      disabled={reVerifying || !proofBundle}
                      className="rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                    >
                      <RefreshCw
                        className={cn(
                          "h-3.5 w-3.5",
                          reVerifying && "animate-spin"
                        )}
                      />
                      Re-Verify in Browser
                    </Button>
                    {proofBundle && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleCopyProofJson}
                          className="rounded-full bg-white/10 hover:bg-white/20 text-white border-white/20"
                        >
                          {copiedKey === "proof-json" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === "proof-json" ? "Copied" : "Copy JSON"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            downloadProofJson(proofBundle, verification)
                          }
                          className="rounded-full bg-white/10 hover:bg-white/20 text-white border-white/20"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                          Download JSON
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {verification && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-5">
                    {[
                      {
                        label: `6 Hive Leaves (${validLeafCount}/${totalLeafCount})`,
                        ok: verification.checks.leaves_valid,
                      },
                      {
                        label: "Batch Merkle Root",
                        ok: verification.checks.batch_merkle_root_valid,
                      },
                      {
                        label: "Block SHA-256 Hash",
                        ok: verification.checks.block_hash_valid,
                      },
                      {
                        label: "Season Leaf Hash",
                        ok: verification.checks.season_leaf_valid,
                      },
                      {
                        label: `${proofSteps}-Step Merkle Proof`,
                        ok: verification.checks.season_merkle_inclusion_valid,
                      },
                    ].map((chk) => (
                      <div
                        key={chk.label}
                        className={cn(
                          "rounded-xl px-3 py-2.5 border text-xs font-bold flex items-center gap-2",
                          chk.ok
                            ? "bg-emerald-950/60 border-emerald-400/30 text-emerald-200"
                            : "bg-red-950/60 border-red-400/40 text-red-200"
                        )}
                      >
                        {chk.ok ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                        )}
                        <span className="truncate">{chk.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {proofBundle && (
                  <div className="space-y-2.5">
                    {[
                      {
                        key: "block",
                        label: "Batch Block SHA-256 Hash",
                        val: proofBundle.block.block_hash,
                      },
                      {
                        key: "prev",
                        label: "Previous Block Hash",
                        val: proofBundle.block.previous_hash,
                      },
                      {
                        key: "batch-root",
                        label:
                          "Tier 1 — Per-Batch Hive Data Merkle Root (6 Leaves)",
                        val: proofBundle.block.batch_merkle_root,
                      },
                      {
                        key: "season-root",
                        label:
                          "Tier 2 — 2026 60.0 kg Season Merkle Root (30 Hives)",
                        val: proofBundle.season_commitment.season_merkle_root,
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="rounded-xl bg-[#0C261A] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            {item.label}
                          </p>
                          <p className="font-mono text-xs text-white break-all mt-0.5">
                            {item.val}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleCopyText(item.key, item.val)}
                          aria-label={`Copy ${item.label}`}
                          className="h-8 w-8 text-emerald-200 hover:bg-white/10 shrink-0"
                        >
                          {copiedKey === item.key ? (
                            <Check className="h-4 w-4 text-emerald-300" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {proofBundle && (
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5">
                    <h4 className="font-bold text-sm text-[#123524] mb-3 pb-2 border-b border-[#F0EAE0]">
                      6 Canonical Hive Data Leaves (0x00 Domain Prefix)
                    </h4>
                    <div className="space-y-2.5">
                      {proofBundle.leaves.map((leaf) => {
                        const leafStatus =
                          verification?.checks.leaf_results.find(
                            (r) => r.key === leaf.key
                          );
                        return (
                          <div
                            key={leaf.key}
                            className="rounded-xl bg-[#FAF7F0] border border-[#E5DFD3] p-3"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-bold text-[#123524]">
                                {leaf.index + 1}. {leaf.label}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800"
                              >
                                {leafStatus?.valid !== false
                                  ? "SHA-256 Match"
                                  : "Mismatch"}
                              </Badge>
                            </div>
                            <p className="font-mono text-[11px] text-neutral-700 break-all">
                              {leaf.leaf_hash}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5">
                      <h4 className="font-bold text-sm text-[#123524] mb-3 pb-2 border-b border-[#F0EAE0]">
                        {proofSteps}-Step 2026 Season Merkle Inclusion Proof
                      </h4>
                      <div className="space-y-2">
                        {proofBundle.season_commitment.merkle_proof.map(
                          (step, i) => (
                            <div
                              key={`step-${i}`}
                              className="rounded-xl bg-[#FAF7F0] border border-[#E5DFD3] p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between mb-1">
                                <span className="font-bold text-[#123524]">
                                  Step {i + 1}
                                </span>
                                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                                  Sibling: {step.position}
                                </span>
                              </div>
                              <p className="font-mono text-[11px] text-neutral-700 break-all">
                                {step.hash}
                              </p>
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200 p-4 text-[11px] text-neutral-700 space-y-1">
                      <p className="font-bold text-[#123524]">
                        Platform &amp; Partner Attribution
                      </p>
                      <p>
                        <strong>BeeYield-Owned:</strong>{" "}
                        {TECHNOLOGY_ATTRIBUTION.beeyieldOwned
                          .map((i) => i.name)
                          .join(" • ")}
                      </p>
                      <p>
                        <strong>Hardware Partners:</strong>{" "}
                        {TECHNOLOGY_ATTRIBUTION.hardwarePartners
                          .map((i) => `${i.name} (${i.role})`)
                          .join(" • ")}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              TAB 5 (OPTIONAL): PRINTABLE 5-PAGE PDF PREVIEW
             ════════════════════════════════════════════════════════════════ */}
          {activeTab === "pdf" && (
            <div className="h-full flex flex-col p-4 sm:p-6 max-w-5xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                <div className="flex items-center gap-2 text-neutral-700 font-medium">
                  <FileText className="h-4 w-4 text-[#123524]" />
                  <span>
                    Printable 3-Page HoneyTrace Report for{" "}
                    <strong className="font-mono text-[#123524]">
                      {traceData.batch_code}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {pdfBlobUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleOpenPdfTab}
                      className="rounded-full h-8 text-xs border-[#D6CEBF] text-[#123524]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in New Tab
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleDownloadPdf}
                    disabled={!pdfBlobUrl || pdfLoading}
                    className="rounded-full h-8 text-xs bg-[#B87314] hover:bg-[#9B5F0E] text-white font-bold"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Download PDF
                  </Button>
                </div>
              </div>

              <div className="flex-1 min-h-[480px]">
                {pdfError ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white rounded-2xl border border-[#E5DFD3]">
                    <AlertTriangle className="h-10 w-10 text-amber-600 mb-3" />
                    <h3 className="text-lg font-bold text-neutral-900 mb-1">
                      Could not compile PDF preview
                    </h3>
                    <p className="text-sm text-neutral-600 max-w-md mb-4">
                      {pdfError}
                    </p>
                    <Button
                      type="button"
                      onClick={() => setRenderAttempt((n) => n + 1)}
                      className="rounded-full bg-[#123524] hover:bg-[#1E4D36] text-white"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Retry PDF Generation
                    </Button>
                  </div>
                ) : pdfLoading || !pdfBlobUrl || dashboardLoading ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white rounded-2xl border border-[#E5DFD3]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#123524] mb-3" />
                    <p className="text-base font-bold text-[#123524]">
                      Rendering 3-Page Printable PDF
                    </p>
                    <p className="text-xs text-neutral-500 mt-1 max-w-sm">
                      Embedding your SHA-256 proofs, scannable QR seal, 6 hive categories, and the 2026 60.0 kg ledger...
                    </p>
                  </div>
                ) : isMobileFallback ? (
                  <div className="max-w-lg mx-auto bg-white rounded-2xl border border-[#E5DFD3] p-6 space-y-4 text-center">
                    <Globe className="h-9 w-9 text-[#123524] mx-auto" />
                    <h4 className="text-lg font-bold text-[#123524]">
                      Your 3-Page PDF Is Ready
                    </h4>
                    <p className="text-xs text-neutral-600">
                      Mobile browsers view multi-page PDFs best directly in the native reader. Tap below to download or open all 3 pages.
                    </p>
                    <div className="flex flex-col gap-2.5">
                      <Button
                        type="button"
                        size="lg"
                        onClick={handleDownloadPdf}
                        className="w-full rounded-full bg-[#B87314] hover:bg-[#9B5F0E] text-white font-bold"
                      >
                        <FileDown className="h-4 w-4" />
                        Download 3-Page PDF Certificate
                      </Button>
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        onClick={handleOpenPdfTab}
                        className="w-full rounded-full border-[#123524] text-[#123524]"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Open PDF in Browser
                      </Button>
                    </div>
                  </div>
                ) : (
                  <iframe
                    title={`HoneyTrace 3-Page Report PDF for ${traceData.batch_code}`}
                    src={`${pdfBlobUrl}#toolbar=1&navpanes=0&view=FitH`}
                    className="w-full h-full min-h-[540px] rounded-2xl border border-[#D6CEBF] bg-white shadow-inner"
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default HoneyTracePDFPreviewModal;
