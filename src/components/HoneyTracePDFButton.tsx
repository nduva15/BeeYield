import { useState } from "react";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import HoneyTracePDF from "@/components/HoneyTracePDF";
import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";
import {
  buildDeterministicProofFor2026Batch,
  getSeason2026LedgerSnapshot,
  verifyCryptoProofBundle,
} from "@/lib/cryptoTraceability";

export interface HoneyTracePDFButtonProps {
  traceData: TraceResponse;
  weatherSummary?: ApiaryWeatherSummary | null;
  dashboardData?: BatchDashboardData | null;
  fileName: string;
  variant: "top" | "modal";
  dashboardLoading?: boolean;
}

/**
 * On-demand single-render PDF download button using imperative `pdf().toBlob()`.
 * Eliminates the eager multi-render overhead of `<PDFDownloadLink>` under React 19.
 */
const HoneyTracePDFButton = ({
  traceData,
  weatherSummary,
  dashboardData,
  fileName,
  variant,
  dashboardLoading = false,
}: HoneyTracePDFButtonProps) => {
  const [generating, setGenerating] = useState(false);

  const handleDownload = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      const [proof, seasonLedger] = await Promise.all([
        traceData.crypto_proof
          ? Promise.resolve(traceData.crypto_proof)
          : buildDeterministicProofFor2026Batch(traceData.batch_code),
        getSeason2026LedgerSnapshot(),
      ]);

      const verification =
        traceData.client_verification ??
        (proof ? await verifyCryptoProofBundle(proof) : null);

      const qrUrl =
        proof?.qr_verify_url ||
        traceData.verification_url ||
        `https://www.beeyield.com/verify/${encodeURIComponent(traceData.batch_code)}`;

      let qrDataUrl: string | null = null;
      try {
        qrDataUrl = await QRCode.toDataURL(qrUrl, {
          width: 220,
          margin: 1,
          color: { dark: "#123524", light: "#FAF7F0" },
        });
      } catch {
        qrDataUrl = null;
      }

      const blob = await pdf(
        <HoneyTracePDF
          traceData={traceData}
          weatherSummary={weatherSummary}
          dashboardData={dashboardData}
          cryptoProof={proof}
          clientVerification={verification}
          seasonLedger={seasonLedger}
          qrDataUrl={qrDataUrl}
        />
      ).toBlob();

      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    } catch (err) {
      console.error("Failed to generate HoneyTrace PDF:", err);
    } finally {
      setGenerating(false);
    }
  };

  if (variant === "modal") {
    return (
      <Button
        type="button"
        size="lg"
        disabled={generating || dashboardLoading}
        onClick={handleDownload}
        className="w-full sm:flex-1 bg-amber-600 hover:bg-amber-700 text-white shadow-lg"
      >
        {generating || dashboardLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FileDown className="h-4 w-4" />
        )}
        {generating ? "Generating 5-Page PDF..." : "Download 5-Page PDF Certificate"}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="default"
      disabled={generating || dashboardLoading}
      onClick={handleDownload}
      className="rounded-full shadow-md"
    >
      {generating || dashboardLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <FileDown className="h-4 w-4" />
      )}
      {dashboardLoading
        ? "Syncing Apiary Data..."
        : generating
          ? "Generating PDF..."
          : `Download 5-Page PDF (${traceData.batch_code})`}
    </Button>
  );
};

export default HoneyTracePDFButton;
