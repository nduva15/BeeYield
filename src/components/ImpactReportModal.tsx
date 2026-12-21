import { useState } from "react";
import { Mail, Download, CheckCircle2, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  downloadImpactReportPdf,
  getImpactReportPdfBase64,
  type ImpactLiveStats,
} from "@/lib/impact-report";
import {
  downloadEsgReportPdf,
  getEsgReportPdfBase64,
} from "@/lib/esg-report";
import { requestImpactReportEmail } from "@/services/contactService";
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SUBMIT_BUTTON_CLASS,
} from "@/components/forms/UnifiedFormPrimitives";

interface ImpactReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  liveStats?: ImpactLiveStats | null;
  reportType?: "impact" | "esg";
}

export const ImpactReportModal = ({
  open,
  onOpenChange,
  liveStats,
  reportType = "impact",
}: ImpactReportModalProps) => {
  const isEsg = reportType === "esg";
  const reportTitle = isEsg ? "2026 ESG Report" : "2026 Impact Report";
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedState, setSubmittedState] = useState<{
    emailSent: boolean;
    message: string;
  } | null>(null);

  const downloadPdf = () =>
    isEsg ? downloadEsgReportPdf(liveStats) : downloadImpactReportPdf(liveStats);

  const getPdfBase64 = () =>
    isEsg ? getEsgReportPdfBase64(liveStats) : getImpactReportPdfBase64(liveStats);

  const handleClose = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setTimeout(() => setSubmittedState(null), 200);
    }
  };

  const handleEmailReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const pdfBase64 = getPdfBase64();
      const res = await requestImpactReportEmail({
        email: trimmedEmail,
        first_name: firstName.trim() || undefined,
        pdf_base64: pdfBase64,
        report_type: reportType,
      });

      // Always ensure the user gets their PDF even if email delivery isn't configured yet
      if (!res.email_sent) {
        downloadPdf();
      }

      setSubmittedState({
        emailSent: Boolean(res.email_sent),
        message: res.message,
      });
      toast.success(res.message);
    } catch (err) {
      console.error("[ImpactReportModal] Request failed:", err);
      toast.error("Something went wrong. Downloading your PDF copy directly.");
      downloadPdf();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectDownload = () => {
    try {
      downloadPdf();
      toast.success(`BeeYield ${reportTitle} downloaded.`);
    } catch (err) {
      console.error("[ImpactReportModal] PDF generation failed:", err);
      toast.error("Download failed. Please try again.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md rounded-3xl border-neutral-200 bg-white p-6 sm:p-8">
        {submittedState ? (
          <div className="text-center py-4 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">
                {submittedState.emailSent ? "Check your inbox" : "You're all set"}
              </h3>
              <p className="text-sm text-neutral-600 leading-relaxed">
                {submittedState.message}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleDirectDownload}
                className="flex-1 rounded-xl font-semibold"
              >
                <Download className="w-4 h-4 mr-2" />
                Download PDF Copy
              </Button>
              <Button
                type="button"
                onClick={() => handleClose(false)}
                className="flex-1 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold"
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader className="space-y-2 text-left">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-beeyield-green bg-beeyield-green/10 px-3 py-1 rounded-full w-fit">
                <FileText className="w-3.5 h-3.5" />
                {reportTitle} (PDF)
              </div>
              <DialogTitle className="text-2xl font-bold text-neutral-900 tracking-tight">
                Get the BeeYield {isEsg ? "ESG Report" : "Impact Report"}
              </DialogTitle>
              <DialogDescription className="text-sm text-neutral-600 leading-relaxed">
                {isEsg
                  ? "Enter your email to receive the complete 2026 ESG Report covering our environmental stewardship (Project Panda Miti's 2,500+ dryland bee-forage trees toward 45,000), social impact with Makueni smallholder beekeepers, 50/50 ethical harvest governance, 100% synthetic-miticide-free organic IPM, HoneyTrace QR traceability (843.0 kg across 423 batches), and 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP cellular station paired with 2 Intelligent Hives load-cell weight scales)."
                  : "Enter your email to receive the complete 2020–2026 Impact Report covering our 3 problem categories, 5-pillar technology stack (Pollination & Land Intelligence Platform (PLIP), In-Hive sensing, Colony Health diagnostics, Edge Sound Analysis & Ceba AI), HoneyTrace QR quality & 50/50 ethics, farmers & pollination across 105+ acres in Makueni, Project Panda Miti, and 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP cellular station paired with 2 Intelligent Hives load-cell weight scales)."}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleEmailReport} className="space-y-4 mt-2">
              <div className="space-y-1.5">
                <Label htmlFor="impact-first-name" className={FORM_LABEL_CLASS}>
                  First name (optional)
                </Label>
                <Input
                  id="impact-first-name"
                  type="text"
                  placeholder="e.g. Amina"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={FORM_INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="impact-email" className={FORM_LABEL_CLASS}>
                  Email address
                </Label>
                <Input
                  id="impact-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={FORM_INPUT_CLASS}
                />
              </div>

              <p className="text-xs text-neutral-500 leading-relaxed">
                You&apos;ll be subscribed to the BeeYield newsletter for seasonal pollination updates and field reports. Unsubscribe anytime.
              </p>

              <Button
                type="submit"
                disabled={submitting}
                className={FORM_SUBMIT_BUTTON_CLASS}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Sending report...
                  </>
                ) : (
                  <>
                    <Mail className="w-4 h-4 mr-2" />
                    Email Me the Report
                  </>
                )}
              </Button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={handleDirectDownload}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-beeyield-green transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Or download the PDF directly
                </button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ImpactReportModal;
