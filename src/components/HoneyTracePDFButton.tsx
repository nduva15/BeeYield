import { PDFDownloadLink } from "@react-pdf/renderer";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import HoneyTracePDF from "@/components/HoneyTracePDF";
import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";
import type { ApiaryWeatherSummary } from "@/services/beeyieldService";

export interface HoneyTracePDFButtonProps {
  traceData: TraceResponse;
  weatherSummary?: ApiaryWeatherSummary | null;
  dashboardData?: BatchDashboardData | null;
  fileName: string;
  variant: "top" | "modal";
  dashboardLoading?: boolean;
}

const HoneyTracePDFButton = ({
  traceData,
  weatherSummary,
  dashboardData,
  fileName,
  variant,
  dashboardLoading = false,
}: HoneyTracePDFButtonProps) => {
  if (variant === "modal") {
    return (
      <PDFDownloadLink
        key={`pdf-modal-${traceData.batch_code}-${dashboardData?.loadedAt ?? "init"}`}
        document={
          <HoneyTracePDF
            traceData={traceData}
            weatherSummary={weatherSummary}
            dashboardData={dashboardData}
          />
        }
        fileName={fileName}
        className="w-full sm:flex-1"
      >
        {({ loading }) => (
          <Button size="lg" className="w-full bg-amber-600 hover:bg-amber-700 text-white shadow-lg">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            Download Certificate
          </Button>
        )}
      </PDFDownloadLink>
    );
  }

  return (
    <PDFDownloadLink
      key={`pdf-top-${traceData.batch_code}-${dashboardData?.loadedAt ?? "init"}`}
      document={
        <HoneyTracePDF
          traceData={traceData}
          weatherSummary={weatherSummary}
          dashboardData={dashboardData}
        />
      }
      fileName={fileName}
    >
      {({ loading: pdfLoading }) => (
        <Button
          size="default"
          disabled={pdfLoading || dashboardLoading}
          className="rounded-full shadow-md"
        >
          {pdfLoading || dashboardLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="h-4 w-4" />
          )}
          {dashboardLoading
            ? "Loading Dashboard Data..."
            : `Download PDF (${traceData.batch_code})`}
        </Button>
      )}
    </PDFDownloadLink>
  );
};

export default HoneyTracePDFButton;
