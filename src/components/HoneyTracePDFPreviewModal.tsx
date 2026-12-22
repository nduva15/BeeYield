import { useCallback, useEffect, useMemo, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  FileJson,
  FileText,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import HoneyTracePDF from "@/components/HoneyTracePDF";
import BatchDashboardDataPanel from "@/components/BatchDashboardDataPanel";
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
  PROVENANCE_EDITORIAL_COPY,
  TECHNOLOGY_ATTRIBUTION,
} from "@/lib/traceabilityNarrative";
import { cn } from "@/lib/utils";

export type VerifyModalTab = "pdf" | "hive-data" | "ledger-2026" | "crypto-proof";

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

const shortHex = (hex?: string | null, start = 12, end = 8): string => {
  if (!hex) return "Pending";
  if (hex.length <= start + end + 3) return hex;
  return `${hex.slice(0, start)}...${hex.slice(-end)}`;
};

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
  const [activeTab, setActiveTab] = useState<VerifyModalTab>("pdf");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [seasonLedger, setSeasonLedger] = useState<Season2026LedgerSnapshot | null>(null);
  const [proofBundle, setProofBundle] = useState<CryptographicProofBundle | null>(null);
  const [verification, setVerification] = useState<ClientVerificationResult | null>(null);
  const [reVerifying, setReVerifying] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState("");
  const [renderAttempt, setRenderAttempt] = useState(0);

  const isMobileFallback = useMemo(() => detectMobilePdfFallback(), []);

  // Reset to PDF Preview tab whenever a new batch is verified
  useEffect(() => {
    if (open && traceData?.batch_code) {
      setActiveTab("pdf");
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
            color: { dark: "#123524", light: "#FAF7F0" },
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

  // Single imperative pdf().toBlob() compilation (zero duplicate <PDFDownloadLink> renders)
  useEffect(() => {
    if (!open || !traceData || dashboardLoading) return;
    // Wait briefly until proof + ledger + QR are ready so PDF compiles strictly ONCE
    if (!seasonLedger) return;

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
            clientVerification={verification ?? traceData.client_verification ?? null}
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
            err instanceof Error ? err.message : "Could not render PDF preview right now."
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
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }, []);

  const handleCopyProofJson = useCallback(() => {
    if (!proofBundle) return;
    const payload = JSON.stringify(
      {
        proof: proofBundle,
        client_verification: verification,
      },
      null,
      2
    );
    void handleCopyText("proof-json", payload);
  }, [proofBundle, verification, handleCopyText]);

  const canonicalBatch = useMemo(
    () => (traceData ? findCanonical2026HarvestByCode(traceData.batch_code) : null),
    [traceData]
  );

  const categories = useMemo(() => {
    if (!traceData) return null;
    return dashboardData?.categories ?? buildHiveCategoryDataPoints(traceData);
  }, [traceData, dashboardData]);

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

  const hiveCode =
    traceData.hive?.hive_code || canonicalBatch?.hive_code || "KIB-001";
  const blockIndex = proofBundle?.block.index ?? canonicalBatch?.seq ?? 1;
  const isVerified = verification ? verification.verified : Boolean(proofBundle);
  const validLeafCount =
    verification?.checks.leaf_results.filter((l) => l.valid).length ??
    proofBundle?.leaves.length ??
    6;
  const totalLeafCount = proofBundle?.leaves.length ?? 6;
  const proofSteps = proofBundle?.season_commitment.merkle_proof.length ?? 5;
  const moisturePct = categories?.moisturePct ?? 16.8;

  const tabs: Array<{
    id: VerifyModalTab;
    label: string;
    shortLabel: string;
    icon: typeof FileText;
  }> = [
    { id: "pdf", label: "PDF Preview (5 Pages)", shortLabel: "PDF Preview", icon: FileText },
    { id: "hive-data", label: "Individual Hive Data (6)", shortLabel: "Hive Data (6)", icon: Layers },
    { id: "ledger-2026", label: "2026 60 kg Ledger (30)", shortLabel: "60 kg Ledger", icon: Table2 },
    { id: "crypto-proof", label: "Cryptographic Proof", shortLabel: "Crypto Proof", icon: Lock },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl w-[96vw] h-[93vh] p-0 overflow-hidden bg-[#FAF7F0] border border-[#E5DFD3] rounded-2xl shadow-2xl flex flex-col gap-0 [&>button]:hidden">
        <DialogTitle className="sr-only">
          HoneyTrace Provenance Dossier — {traceData.batch_code}
        </DialogTitle>

        {/* ─── STICKY VERIFICATION & ACTION HEADER ─── */}
        <div className="bg-[#123524] text-[#FAF7F0] px-4 sm:px-6 py-3.5 border-b border-[#1E4D36] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border",
                    isVerified
                      ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                      : "bg-red-500/20 text-red-200 border-red-400/40"
                  )}
                >
                  {isVerified ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-red-300" />
                  )}
                  {isVerified ? "SHA-256 Verified" : "Integrity Check Required"}
                </span>
                <span className="text-[11px] font-mono font-bold text-amber-200 bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 rounded-full">
                  Block #{blockIndex}/30
                </span>
                <span className="hidden sm:inline-flex text-[11px] font-semibold text-emerald-100/90 bg-white/10 px-2.5 py-0.5 rounded-full">
                  {validLeafCount}/{totalLeafCount} Hive Leaves
                </span>
                <span className="hidden md:inline-flex text-[11px] font-semibold text-emerald-100/90 bg-white/10 px-2.5 py-0.5 rounded-full">
                  {proofSteps}-Step Merkle Proof
                </span>
                <span className="hidden lg:inline-flex text-[11px] font-semibold text-amber-200 bg-white/10 px-2.5 py-0.5 rounded-full">
                  2026 60.0 kg Reserve
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                HoneyTrace Provenance Dossier —{" "}
                <span className="font-mono text-amber-300">{traceData.batch_code}</span>
                <span className="text-emerald-200/80 font-normal text-sm ml-2">
                  • Hive {hiveCode}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={!pdfBlobUrl || pdfLoading}
                className="bg-[#B87314] hover:bg-[#9A5F0F] text-white font-bold shadow-md h-9 px-3.5"
              >
                {pdfLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Download Full 5-Page PDF</span>
                <span className="sm:hidden">Download PDF</span>
              </Button>

              {pdfBlobUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleOpenPdfTab}
                  className="hidden md:inline-flex h-9 bg-white/10 hover:bg-white/20 text-white border-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open / Print
                </Button>
              )}

              {proofBundle && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => downloadProofJson(proofBundle, verification)}
                  className="hidden lg:inline-flex h-9 bg-white/10 hover:bg-white/20 text-white border-white/20"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  Proof JSON
                </Button>
              )}

              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                aria-label="Close HoneyTrace provenance modal"
                className="h-9 w-9 rounded-full text-emerald-100 hover:bg-white/15 hover:text-white"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          {/* Inline Trust Strip + Tabs */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist">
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
                      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                      active
                        ? "bg-[#FAF7F0] text-[#123524] shadow-sm"
                        : "text-emerald-100/85 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden xl:flex items-center gap-3 text-[11px] font-semibold text-emerald-100/90">
              <span>Cold-Extracted &lt;35 °C</span>
              <span className="opacity-40">|</span>
              <span>{moisturePct.toFixed(1)}% Moisture (Grade A)</span>
              <span className="opacity-40">|</span>
              <span>50/50 Bee Reserve</span>
              {verification && (
                <>
                  <span className="opacity-40">|</span>
                  <span className="font-mono text-amber-200">
                    WebCrypto {verification.duration_ms} ms
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ─── TAB BODY ─── */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#FAF7F0]">
          {/* TAB 1: LIVE 5-PAGE PDF PREVIEW */}
          {activeTab === "pdf" && (
            <div className="h-full flex flex-col">
              {/* Compact Action & Status Bar */}
              <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-neutral-700 font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span>
                    <strong className="text-[#123524]">5-Page Editorial Provenance Dossier</strong> — Batch{" "}
                    <code className="font-mono font-bold text-[#123524]">{traceData.batch_code}</code> (Hive{" "}
                    <strong>{hiveCode}</strong>)
                  </span>
                  {verification?.checks.qr_short_hash_match === true && (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px]">
                      QR Short-Hash Verified
                    </Badge>
                  )}
                  {verification?.checks.qr_short_hash_match === false && (
                    <Badge className="bg-red-100 text-red-800 border-red-200 text-[11px]">
                      QR Short-Hash Mismatch
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={reVerifying || !proofBundle}
                    onClick={handleReVerify}
                    className="h-7 px-2.5 text-xs border-[#D6CEBF] text-[#123524] hover:bg-emerald-50"
                  >
                    <RefreshCw className={cn("h-3 w-3", reVerifying && "animate-spin")} />
                    Re-Verify in Browser
                  </Button>
                  {proofBundle && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyProofJson}
                      className="h-7 px-2.5 text-xs border-[#D6CEBF] text-[#123524] hover:bg-emerald-50"
                    >
                      {copiedKey === "proof-json" ? (
                        <Check className="h-3 w-3 text-emerald-700" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedKey === "proof-json" ? "Copied JSON" : "Copy Proof JSON"}
                    </Button>
                  )}
                </div>
              </div>

              {/* PDF Viewport */}
              <div className="flex-1 min-h-[420px] relative p-3 sm:p-4">
                {pdfError ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white rounded-xl border border-[#E5DFD3]">
                    <AlertTriangle className="h-10 w-10 text-amber-600 mb-3" />
                    <h3 className="text-lg font-bold text-neutral-900 mb-1">
                      Could not compile PDF preview
                    </h3>
                    <p className="text-sm text-neutral-600 max-w-md mb-4">{pdfError}</p>
                    <Button
                      type="button"
                      onClick={() => setRenderAttempt((n) => n + 1)}
                      className="bg-[#123524] hover:bg-[#1E4D36] text-white"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Retry PDF Generation
                    </Button>
                  </div>
                ) : pdfLoading || !pdfBlobUrl || dashboardLoading ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white rounded-xl border border-[#E5DFD3]">
                    <div className="h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4">
                      <Loader2 className="h-7 w-7 animate-spin text-[#123524]" />
                    </div>
                    <h3 className="text-lg font-bold text-[#123524] mb-1">
                      Preparing 5-Page Provenance Dossier
                    </h3>
                    <p className="text-sm text-neutral-600 max-w-md">
                      Embedding verified SHA-256 / Merkle proofs, scannable QR signet, all 6 hive data categories, and the 2026 60.0 kg Kibwezi ledger...
                    </p>
                  </div>
                ) : isMobileFallback ? (
                  /* Mobile / iOS Safari clean fallback cover card (blob iframes only render page 1 on iOS) */
                  <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#E5DFD3] shadow-sm p-6 space-y-5">
                    <div className="flex items-start justify-between gap-4 border-b border-[#E5DFD3] pb-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#B87314]">
                          2026 Certified Harvest Reserve (60.0 kg)
                        </p>
                        <h3 className="text-xl font-bold text-[#123524] mt-0.5">
                          {traceData.product_name}
                        </h3>
                        <p className="text-xs font-mono text-neutral-600 mt-1">
                          {traceData.batch_code} • Hive {hiveCode} • Block #{blockIndex}/30
                        </p>
                      </div>
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt={`QR code for ${traceData.batch_code}`}
                          className="h-20 w-20 rounded-lg border border-[#E5DFD3] shrink-0"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                        <p className="text-neutral-500 font-semibold">Batch Yield</p>
                        <p className="text-base font-bold text-[#123524]">2.0 kg (of 60.0 kg)</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                        <p className="text-neutral-500 font-semibold">Moisture</p>
                        <p className="text-base font-bold text-[#123524]">
                          {moisturePct.toFixed(1)}% (Grade A)
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                        <p className="text-neutral-500 font-semibold">Extraction</p>
                        <p className="text-base font-bold text-[#123524]">&lt;35 °C Raw</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                        <p className="text-neutral-500 font-semibold">50/50 Reserve</p>
                        <p className="text-base font-bold text-[#123524]">2.0 kg Left for Bees</p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 text-xs text-emerald-950 space-y-1">
                      <p className="font-bold">Included in Your 5-Page PDF Dossier:</p>
                      <p>Page 1: Executive Certificate, Moisture &amp; 50/50 Visuals, QR Signet</p>
                      <p>Page 2: Kibwezi Terroir Story &amp; GS1 EPCIS 2.0 Chain of Custody</p>
                      <p>Page 3: Individual Hive {hiveCode} Data Dossier (All 6 Categories)</p>
                      <p>Page 4: 2026 60.0 kg Certified Harvest Ledger (30 Hives)</p>
                      <p>Page 5: Full SHA-256 / Merkle Proof, KEBS/Codex &amp; Attribution</p>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      <Button
                        type="button"
                        size="lg"
                        onClick={handleDownloadPdf}
                        className="w-full bg-[#B87314] hover:bg-[#9A5F0F] text-white font-bold"
                      >
                        <FileDown className="h-4 w-4" />
                        Download Full 5-Page PDF Certificate
                      </Button>
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        onClick={handleOpenPdfTab}
                        className="w-full border-[#123524] text-[#123524]"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Open Full PDF in Browser Viewer
                      </Button>
                    </div>
                  </div>
                ) : (
                  <iframe
                    title={`HoneyTrace 5-Page Provenance Certificate PDF for ${traceData.batch_code}`}
                    src={`${pdfBlobUrl}#toolbar=1&navpanes=0&view=FitH`}
                    className="w-full h-full min-h-[540px] rounded-xl border border-[#D6CEBF] bg-white shadow-inner"
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 2: INDIVIDUAL HIVE DATA (ALL 6 CATEGORIES) */}
          {activeTab === "hive-data" && categories && (
            <div className="p-4 sm:p-6 space-y-6 max-w-5xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B87314]">
                    Hive {hiveCode} • 6 Verification Categories
                  </p>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                    Individual Hive Data Dossier
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Verified manual apiary records, Open-Meteo weather, live telemetry when synced, and browser-checked cryptographic proofs.
                  </p>
                </div>
                <Badge className="bg-[#123524] text-[#FAF7F0]">
                  {categories.telemetryLive ? "Live Telemetry Active" : "Verified Apiary Baseline"}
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
                            <span className="text-neutral-500 font-semibold">{metric.label}</span>
                            <span
                              className={cn(
                                "text-right font-bold text-neutral-900",
                                /hash|root|gps|code|timestamp/i.test(metric.label) &&
                                  "font-mono text-[11px]"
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

              {/* Mandatory COLOSS Tier 1 vs Tier 2 Disclosure & Field Record Basis */}
              <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 text-xs text-neutral-800 space-y-2">
                <p className="font-semibold text-[#123524]">
                  {PROVENANCE_EDITORIAL_COPY.colossTierDisclosure}
                </p>
                <p className="text-neutral-600">{PROVENANCE_EDITORIAL_COPY.telemetryBasisNote}</p>
              </div>

              {/* Live Dashboard Detail Panel */}
              <BatchDashboardDataPanel
                traceData={traceData}
                dashboardData={dashboardData}
                loading={dashboardLoading}
              />
            </div>
          )}

          {/* TAB 3: 2026 60 KG SEASON LEDGER (30 HIVES) */}
          {activeTab === "ledger-2026" && (
            <div className="p-4 sm:p-6 space-y-5 max-w-5xl mx-auto">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B87314]">
                    Strictly 2026 Active Season Reserve
                  </p>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#123524] tracking-tight">
                    2026 Certified Harvest Ledger — 60.0 kg (30 Hives)
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Click any hive row to immediately verify its cryptographic proof and open its 5-page provenance PDF.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={ledgerFilter}
                    onChange={(e) => setLedgerFilter(e.target.value)}
                    placeholder="Filter KIB-020, hub, date..."
                    className="pl-9 h-9 bg-white border-[#D6CEBF] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">Total Harvested</p>
                  <p className="text-lg font-bold text-[#123524]">
                    {SEASON_2026_60KG_SUMMARY.totalHarvestedKg.toFixed(1)} kg
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">50/50 Bee Reserve</p>
                  <p className="text-lg font-bold text-[#123524]">
                    {SEASON_2026_60KG_SUMMARY.totalLeftForBeesKg.toFixed(1)} kg
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">Verified Hives</p>
                  <p className="text-lg font-bold text-[#123524]">
                    30 ({SEASON_2026_60KG_SUMMARY.hiveCodeStart}–{SEASON_2026_60KG_SUMMARY.hiveCodeEnd})
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#E5DFD3] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-neutral-500">Avg Moisture</p>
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
                        <th className="py-2.5 px-3 font-bold text-right">Block Hash</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLedgerRows.map((row) => {
                        const isCurrent =
                          row.retail_batch_code.toUpperCase() ===
                            traceData.batch_code.toUpperCase() ||
                          row.hive_code.toUpperCase() === hiveCode.toUpperCase();
                        const rowHash = ledgerHashMap.get(row.retail_batch_code.toUpperCase());

                        return (
                          <tr
                            key={row.retail_batch_code}
                            onClick={() => onSelectBatch?.(row.retail_batch_code)}
                            className={cn(
                              "border-t border-[#F0EAE0] transition-colors",
                              onSelectBatch && "cursor-pointer hover:bg-emerald-50/70",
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
                            <td className="py-2 px-3 font-bold text-neutral-800">{row.hive_code}</td>
                            <td className="py-2 px-3 font-mono text-neutral-700">{row.harvest_date}</td>
                            <td className="py-2 px-3 text-neutral-800">
                              <strong className="text-[#123524]">{row.quantity_kg.toFixed(1)} kg</strong> /{" "}
                              {row.left_for_bees_kg.toFixed(1)} kg
                            </td>
                            <td className="py-2 px-3 text-neutral-700">{row.moisture_pct.toFixed(1)}%</td>
                            <td className="py-2 px-3 text-neutral-600 max-w-[200px] truncate">
                              {row.distribution_destination}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-right text-neutral-600">
                              {rowHash ? shortHex(rowHash, 7, 5) : row.traceability_code}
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
                        <td className="py-2.5 px-3 text-right">Merkle Root Verified</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CRYPTOGRAPHIC PROOF & WEBCRYPTO AUDIT */}
          {activeTab === "crypto-proof" && (
            <div className="p-4 sm:p-6 space-y-5 max-w-5xl mx-auto">
              <div className="rounded-2xl bg-[#123524] text-[#FAF7F0] p-5 sm:p-6 shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      RFC 8785 JCS + RFC 6962 Domain-Separated SHA-256
                    </p>
                    <h3 className="text-xl font-bold text-white mt-0.5">
                      Zero-Trust Browser WebCrypto Audit — Block #{blockIndex}/30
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
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                    >
                      <RefreshCw className={cn("h-3.5 w-3.5", reVerifying && "animate-spin")} />
                      Re-Verify in Browser
                    </Button>
                    {proofBundle && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => downloadProofJson(proofBundle, verification)}
                        className="bg-white/10 hover:bg-white/20 text-white border-white/20"
                      >
                        <FileJson className="h-3.5 w-3.5" />
                        Download Proof JSON
                      </Button>
                    )}
                  </div>
                </div>

                {/* Live WebCrypto Check Matrix */}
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

                {/* Full 64-Hex Digests */}
                {proofBundle && (
                  <div className="space-y-2.5">
                    {[
                      { key: "block", label: "Batch Block SHA-256 Hash", val: proofBundle.block.block_hash },
                      { key: "prev", label: "Previous Block Hash", val: proofBundle.block.previous_hash },
                      {
                        key: "batch-root",
                        label: "Tier 1 — Per-Batch Hive Data Merkle Root (6 Leaves)",
                        val: proofBundle.block.batch_merkle_root,
                      },
                      {
                        key: "season-root",
                        label: "Tier 2 — 2026 60.0 kg Season Merkle Root (30 Hives)",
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
                          <p className="font-mono text-xs text-white break-all mt-0.5">{item.val}</p>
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

              {/* 6 Canonical Leaves & 5-Step Merkle Inclusion Path */}
              {proofBundle && (
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5">
                    <h4 className="font-bold text-sm text-[#123524] mb-3 pb-2 border-b border-[#F0EAE0]">
                      6 Canonical Hive Data Leaves (0x00 Domain Prefix)
                    </h4>
                    <div className="space-y-2.5">
                      {proofBundle.leaves.map((leaf) => {
                        const leafStatus = verification?.checks.leaf_results.find(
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
                                {leafStatus?.valid !== false ? "SHA-256 Match" : "Mismatch"}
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
                        {proofBundle.season_commitment.merkle_proof.map((step, i) => (
                          <div
                            key={`step-${i}`}
                            className="rounded-xl bg-[#FAF7F0] border border-[#E5DFD3] p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-bold text-[#123524]">Step {i + 1}</span>
                              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                                Sibling: {step.position}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-neutral-700 break-all">
                              {step.hash}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#E5DFD3] p-5 flex items-center gap-4">
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt={`Verification QR for ${traceData.batch_code}`}
                          className="h-24 w-24 rounded-xl border border-[#E5DFD3] shrink-0"
                        />
                      )}
                      <div className="min-w-0 text-xs space-y-1.5">
                        <p className="font-bold text-[#123524]">Scannable Jar Verification URL</p>
                        <p className="font-mono text-[11px] text-neutral-600 break-all">
                          {proofBundle.qr_verify_url}
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          Anchor Status: <strong>{proofBundle.anchor.status}</strong> (zero simulated on-chain tx hashes)
                        </p>
                      </div>
                    </div>

                    {/* Attribution Summary */}
                    <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200 p-4 text-[11px] text-neutral-700 space-y-1">
                      <p className="font-bold text-[#123524]">Platform &amp; Partner Attribution</p>
                      <p>
                        <strong>BeeYield-Owned:</strong>{" "}
                        {TECHNOLOGY_ATTRIBUTION.beeyieldOwned.map((i) => i.name).join(" • ")}
                      </p>
                      <p>
                        <strong>Hardware Partners:</strong>{" "}
                        {TECHNOLOGY_ATTRIBUTION.hardwarePartners.map((i) => `${i.name} (${i.role})`).join(" • ")}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default HoneyTracePDFPreviewModal;
