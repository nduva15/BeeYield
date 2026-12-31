import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TraceabilityVerifier } from "@/services/WasmTraceability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import {
  QrCode, MapPin, Calendar, Leaf, Shield, Users, Award, ClipboardList,
  Box, Activity, Loader2, X, Search, Globe, ShieldCheck, Zap, Lock as LockIcon, FileDown, Scale, Cpu,
  Check, Layers, AlertTriangle, ShieldAlert, Eye, Clock, ArrowLeftRight, ShoppingBag, FileText
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Html5QrcodeScanner } from "html5-qrcode";
const LazyHoneyTracePDFPreviewModal = lazy(() => import("@/components/HoneyTracePDFPreviewModal"));
import { loadBatchDashboardData, type BatchDashboardData } from "@/services/traceDashboardData";
import type { QrShortHashExpectation } from "@/lib/cryptoTraceability";
import { Link, useNavigate, useLocation, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import LOGO from '@/assets/Logo.png';
import { getPublicTraceabilityBatches, traceBatch, TraceResponse } from "@/services/traceabilityService";
import { adminService } from "@/services/adminService";
import { useCart } from "@/contexts/CartContext";
import {
  trackAddToCart,
  trackBeginCheckout,
  trackQrReorderClick,
  trackTraceabilityVerify,
} from "@/lib/analytics";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import { ApiaryWeatherSummary } from "@/services/beeyieldService";

export const DEFAULT_EXAMPLE_CODES = Array.from(
  { length: 30 },
  (_, i) => `BEE-2026-01-04${String(i + 1).padStart(2, "0")}`
);

function parseScannedBatchInput(raw: string): {
  code: string;
  qrExpectation: QrShortHashExpectation | null;
} {
  const trimmed = raw.trim();
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      const h = parsed.searchParams.get("h");
      const r = parsed.searchParams.get("r");
      const pathCode = parsed.pathname.match(/\/(?:verify|trace)\/([^/?#]+)/i)?.[1];
      const queryCode = parsed.searchParams.get("code");
      const code = decodeURIComponent(pathCode || queryCode || trimmed).trim();
      const qrExpectation = h || r ? { blockShortHash: h, seasonRootShortHash: r } : null;
      return { code, qrExpectation };
    }
  } catch {
    // Plain batch code entered manually
  }
  return { code: trimmed, qrExpectation: null };
}

function isKibweziCanonicalTrace(data: TraceResponse | null): boolean {
  if (!data) return false;
  const batchCode = String(data.batch_code || "").toUpperCase();
  const farmerId = String(data.farmer?.farmer_id || "").toUpperCase();
  const apiaryCode = String(data.apiary?.apiary_code || "").toUpperCase();
  const apiaryId = String(data.apiary?.apiary_id || "").toUpperCase();
  const farmerName = String(data.farmer?.name || "");
  return (
    batchCode.startsWith("KY-") ||
    batchCode.startsWith("BEE-2026") ||
    farmerId === "F-NDUVA-01" ||
    apiaryCode === "KIB-HQ" ||
    apiaryId === "API-KIBWEZI-01" ||
    /timothy\s+nduva/i.test(farmerName)
  );
}

const Traceability = () => {
  const [qrCode, setQrCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [traceData, setTraceData] = useState<TraceResponse | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [exampleCodes, setExampleCodes] = useState<string[]>(DEFAULT_EXAMPLE_CODES);
  const [apiaryWeather, setApiaryWeather] = useState<ApiaryWeatherSummary | null>(null);
  const [dashboardData, setDashboardData] = useState<BatchDashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [activeQrExpectation, setActiveQrExpectation] = useState<QrShortHashExpectation | null>(null);
  const [selectedStakeholder, setSelectedStakeholder] = useState<"all" | "beekeepers" | "exporters" | "importers" | "packers">("all");
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const handleTrace = useCallback(async (
    rawCodeInput: string,
    explicitQrExpectation?: QrShortHashExpectation | null
  ) => {
    const parsed = parseScannedBatchInput(rawCodeInput);
    const code = parsed.code;
    const qrExpectation = explicitQrExpectation ?? parsed.qrExpectation;
    if (!code.trim()) return;

    setLoading(true);
    setVerifying(true);
    setDashboardLoading(true);
    setActiveQrExpectation(qrExpectation ?? null);

    try {
      const data = await traceBatch(code, qrExpectation);
      if (!data) throw new Error("Batch not found. Please check the code.");

      const verifier = TraceabilityVerifier.getInstance();
      const [integrityResult, loadedDashboard] = await Promise.all([
        verifier.verifyBatchIntegrity(code, data, "", qrExpectation),
        loadBatchDashboardData(data).catch((err) => {
          console.warn("Dashboard trace sync skipped:", err);
          return null;
        }),
      ]);

      const enrichedTrace: TraceResponse = {
        ...data,
        crypto_proof: integrityResult.proof ?? data.crypto_proof,
        client_verification: integrityResult.verification ?? data.client_verification,
        blockchain_verified: integrityResult.verified || data.blockchain_verified,
      };

      setTraceData(enrichedTrace);
      setDashboardData(loadedDashboard);
      setApiaryWeather(loadedDashboard?.weatherSummary ?? null);
      setVerifying(false);
      setDashboardLoading(false);
      setIsModalOpen(true);

      trackTraceabilityVerify({
        batchCode: enrichedTrace.batch_code,
        verified: Boolean(integrityResult.verified || enrichedTrace.blockchain_verified),
        source: qrExpectation ? "qr_scan" : "manual_lookup",
      });

      adminService.logTrace({
        batch_code: enrichedTrace.batch_code,
        honey_type: enrichedTrace.product_name || 'BeeYield 2026 Kibwezi Reserve',
        farmer_name: enrichedTrace.farmer?.name || (isKibweziCanonicalTrace(enrichedTrace) ? 'Timothy Nduva' : 'Verified BeeYield Producer'),
        trace_source: 'website_scan',
        is_authenticated: true
      }).catch(err => console.error("Failed to log trace:", err));

      toast({
        title: integrityResult.verified ? "Honey Batch Verified" : "Batch Found",
        description: integrityResult.verified
          ? `Batch ${enrichedTrace.batch_code} passed browser SHA-256 security verification.`
          : `Batch ${enrichedTrace.batch_code} loaded. You can inspect its verification details in the report.`,
      });
    } catch (error) {
      console.error("Trace error:", error);
      const errorMessage = error instanceof Error ? error.message : "Please check the code and try again.";
      const isConnectionError = errorMessage.includes("Connection Error") || errorMessage.includes("Network error") || errorMessage.includes("timeout");

      toast({
        variant: "destructive",
        title: isConnectionError ? "Backend Server Unreachable" : "Couldn’t verify",
        description: errorMessage,
      });
    } finally {
      setVerifying(false);
      setDashboardLoading(false);
      setLoading(false);
    }
  }, [toast]);

  const { code: routeCode } = useParams<{ code?: string }>();

  // Handle direct trace from route params or URL query params (including ?h=...&r=... QR short hashes)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const rawCode = routeCode || params.get("code") || (location.pathname.startsWith('/verify/') ? location.pathname.split('/verify/')[1] : null);
    if (rawCode) {
      const cleanCode = decodeURIComponent(rawCode).trim();
      const h = params.get("h");
      const r = params.get("r");
      const qrExpectation = h || r ? { blockShortHash: h, seasonRootShortHash: r } : null;
      setQrCode(cleanCode);
      void handleTrace(cleanCode, qrExpectation);
    }
  }, [location.search, location.pathname, routeCode, handleTrace]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleTrace(qrCode);
  };

  useEffect(() => {
    let scanner: Html5QrcodeScanner | null = null;
    let active = true;

    if (showScanner) {
      void import("html5-qrcode").then(({ Html5QrcodeScanner: Scanner }) => {
        if (!active) return;

        scanner = new Scanner(
          "reader",
          { fps: 10, qrbox: { width: 250, height: 250 } },
          /* verbose= */ false
        );

        scanner.render(
          (decodedText) => {
            const parsed = parseScannedBatchInput(decodedText);
            setQrCode(parsed.code);
            setShowScanner(false);
            void handleTrace(parsed.code, parsed.qrExpectation);
            if (scanner) scanner.clear().catch(() => {});
          },
          () => {
            // ignore scan frame errors
          }
        );
      });
    }

    return () => {
      active = false;
      if (scanner) {
        scanner.clear().catch((error) => console.error("Failed to clear scanner", error));
      }
    };
  }, [showScanner, handleTrace]);

  useEffect(() => {
    let active = true;

    const loadExampleCodes = async () => {
      const batches = await getPublicTraceabilityBatches(30);
      if (!active || batches.length === 0) return;

      const liveCodes = Array.from(
        new Set(
          batches
            .map((batch) => batch.batch_code)
            .filter((code): code is string => typeof code === "string" && code.trim().length > 0)
        )
      );

      if (active && liveCodes.length > 0) {
        setExampleCodes(liveCodes);
      }
    };

    void loadExampleCodes();

    return () => {
      active = false;
    };
  }, []);

  const traceabilityFeatures = [
    { icon: MapPin, label: "Hive-to-Jar Tracking", description: "Follow every honey batch directly from the bee farm to your kitchen table" },
    { icon: Calendar, label: "Digital Harvest Logbooks", description: "Records of every harvest with moisture levels, weights, and dates" },
    { icon: Shield, label: "Compliance Records", description: "Clear, audit-ready paperwork for food safety and export rules" },
    { icon: Globe, label: "Mapped Farm Locations", description: "Real farm and apiary location recorded for every hive and harvest" },
    { icon: LockIcon, label: "Permanent Records", description: "Clear history showing who harvested what, when, and where, saved permanently" },
    { icon: Leaf, label: "Real Hive Conditions", description: "Weather, wild flowers, and bee health recorded right at the hive" },
  ];

  const stakeholderBenefits = [
    {
      id: "beekeepers",
      title: "Beekeepers",
      badge: "Local Beekeepers",
      tagline: "Prove Your Honey is Real & Earn Fair Pay",
      headline: "Show where your honey comes from and become a trusted supplier worldwide.",
      icon: Users,
      accent: "text-amber-800 bg-amber-100 border-amber-200",
      points: [
        "Verified proof of who you are and where your hives are located",
        "Verified farm location showing your honey comes from wild Kenyan flowers",
        "Direct connection to buyers with fair prices and no unfair middlemen",
        "Clear weight and harvest records for fast, honest payments",
      ],
      quote: "Turn traditional beekeeping into a trusted, premium honey brand.",
    },
    {
      id: "exporters",
      title: "Exporters",
      badge: "Global Trade",
      tagline: "Know Exactly Where Your Honey Comes From",
      headline: "Track honey from local farms to final packing so you always know what is in every batch.",
      icon: Scale,
      accent: "text-emerald-800 bg-emerald-100 border-emerald-200",
      points: [
        "Check batch origin before buying to make sure you get 100% pure honey",
        "Track how batches are mixed and packed with clear batch numbers",
        "Easy-to-read records that speed up international customs clearance",
        "Full peace of mind meeting food safety and export rules",
      ],
      quote: "Sell real honey with confidence using clear proof of where it came from.",
    },
    {
      id: "importers",
      title: "Importers",
      badge: "Quality Assurance",
      tagline: "Check Honey Quality Before You Buy",
      headline: "Know your honey is genuine before shipping containers across borders.",
      icon: ShieldCheck,
      accent: "text-blue-800 bg-blue-100 border-blue-200",
      points: [
        "Verify honey origin, natural moisture, and flower sources before shipping",
        "Work with trusted local suppliers who have proven track records",
        "Avoid costly border delays, food safety fines, and returned containers",
        "Meet all grocery and food safety rules with zero guesswork",
      ],
      quote: "Never guess if imported honey is pure. Check real harvest details in seconds.",
    },
    {
      id: "packers",
      title: "Packers & Retailers",
      badge: "Store Shelves",
      tagline: "Earn Customer Trust on Every Jar",
      headline: "Show shoppers the real story from bee hive to jar so they buy with confidence.",
      icon: Box,
      accent: "text-orange-800 bg-orange-100 border-orange-200",
      points: [
        "QR code on the jar lets shoppers see the beekeeper and the hive",
        "Protect your brand from fake or watered-down honey",
        "Stand out on grocery shelves with true raw honey from wild flowers",
        "Show real support for local beekeepers and bee protection",
      ],
      quote: "Give shoppers honest proof they can see on their phone right in the store.",
    },
  ];

  const honeyTraceKeyFeatures = [
    {
      icon: LockIcon,
      title: "Tamper-Proof Records",
      tag: "Protected Data",
      description: "Safe digital records that cannot be changed or faked once saved. You can always trust the harvest date and hive location.",
    },
    {
      icon: Eye,
      title: "Clear Information for Everyone",
      tag: "Easy Access",
      description: "Beekeepers, buyers, food inspectors, and shoppers each see the clear details they need.",
    },
    {
      icon: ShieldCheck,
      title: "Meets Global Food Standards",
      tag: "Certified Quality",
      description: "Built to match international food safety rules and export requirements for pure honey.",
    },
    {
      icon: MapPin,
      title: "Local Field Support",
      tag: "On the Ground",
      description: "Our local teams are in the field helping beekeepers, checking hives, and verifying harvests in person.",
    },
    {
      icon: Zap,
      title: "Instant 24/7 Access",
      tag: "Always Online",
      description: "Scan a jar QR code anytime with your phone to see its origin story instantly.",
    },
  ];

  const honeyTraceabilityFaqs: SEOFaqItem[] = [
    {
      question: "What is a honey traceability system?",
      answer:
        "A honey traceability system is a documented record that tracks honey at every step from the beehive to the consumer. Everyone involved (beekeepers, processors, and bottlers) keeps track of who they received honey from and where it was sent next, ensuring clear accountability across the journey.",
    },
    {
      question: "How does HoneyTrace isolate problems in the supply chain?",
      answer:
        "Because every jar is tied to farm-level records, if any quality problem arises, the system immediately pinpoints the exact hive and harvest date involved. Producers can address issues quickly before honey is bottled or sent to customers.",
    },
    {
      question: "Why is a traceability system better than spot testing alone for combating fake honey?",
      answer:
        "Random spot checks alone are expensive and can easily miss hidden syrups or diluted honey. A full traceability system proves real origin at every step, showing a clear, verified journey from beehive to jar.",
    },
    {
      question: "How does HoneyTrace connect with quality standards?",
      answer:
        "HoneyTrace aligns with international and Kenyan food safety rules, including Codex Alimentarius CXS 12-1981 and KEBS KS EAS 36:2020 (≤20.0% moisture ceiling), while enforcing BeeYield's stricter internal Export Grade A threshold (<18% moisture, 16.8% 2026 average).",
    },
    {
      question: "Can smallholder beekeepers implement this system at low cost?",
      answer:
        "Yes. HoneyTrace is built to be practical and affordable for everyday beekeepers. Local farmers and beekeeping groups can use paper logs or basic mobile phones that sync automatically, giving full traceability without expensive equipment.",
    },
    {
      question: "Where do I find the batch code on a BeeYield honey jar?",
      answer:
        "Look for the printed batch code and QR label on your jar (for example, BEE-2026-01-0420). You can scan the QR code with any phone camera or type the code directly into the verification box above.",
    },
    {
      question: "Can I download a proof certificate for a verified batch?",
      answer:
        "Yes. Clicking Verify opens your HoneyTrace Report with all 6 individual hive data categories, the full 2026 60.0 kg harvest list (30 hives, KIB-001 to KIB-030), browser-verified SHA-256 security checks, and a one-click 3-page downloadable PDF certificate.",
    },
    {
      question: "What does the 50/50 ethical harvest reserve mean on my batch report?",
      answer:
        "Under BeeYield's 50/50 rule, at most half of a colony's surplus honey is harvested and the other half remains inside the hive to sustain bee nutrition through dry seasons. Each batch report records this bee-first commitment.",
    },
  ];

  return (
    <BeeYieldPageShell className="bg-background overflow-x-clip">
      <SEO
        title="HoneyTrace QR: Verify Pure Kenyan Honey"
        description="Verify 100% pure raw Kenyan honey from BeeYield, your partner in pollination: scan jar QR codes for Kibwezi origin, <18% moisture & <35 °C records."
        keywords="HoneyTrace QR, verify Kenyan honey, honey traceability Kenya, pure raw honey verification, Kibwezi apiary honey, HoneyTrace"
        url="/traceability"
        modifiedTime="2026-12-21"
        image="/og-image.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Traceable Honey", path: "/honey" },
          { name: "HoneyTrace QR Verification", path: "/traceability" },
        ]}
        faqs={honeyTraceabilityFaqs}
        schema={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              "@id": "https://www.beeyield.com/traceability#webpage",
              "url": "https://www.beeyield.com/traceability",
              "name": "HoneyTrace QR | Verify Pure Honey from Hive to Jar",
              "description": "Scan any BeeYield honey jar QR code to inspect its Kibwezi apiary origin, floral source, cold-extraction record (<35 °C), and natural moisture (<18%).",
              "inLanguage": "en-KE",
              "speakable": {
                "@type": "SpeakableSpecification",
                "cssSelector": ["h1", "main p:first-of-type", "[data-aeo-summary]"]
              }
            },
            {
              "@type": "WebApplication",
              "@id": "https://www.beeyield.com/traceability#app",
              "name": "BeeYield HoneyTrace QR Batch Verifier",
              "url": "https://www.beeyield.com/traceability",
              "applicationCategory": "UtilitiesApplication",
              "operatingSystem": "Any (Web Browser)",
              "description": "Public QR and batch-code lookup cryptographically verifying BeeYield's 2026 60.0 kg certified Kibwezi harvest reserve (30 hives, KIB-001 to KIB-030) via browser WebCrypto SHA-256 and Merkle proofs.",
              "offers": {
                "@type": "Offer",
                "price": 0,
                "priceCurrency": "KES"
              },
              "potentialAction": {
                "@type": "SearchAction",
                "target": {
                  "@type": "EntryPoint",
                  "urlTemplate": "https://www.beeyield.com/traceability?code={batch_code}"
                },
                "query-input": "required name=batch_code"
              }
            },
            {
              "@type": "HowTo",
              "name": "How to Verify Your Honey Jar with BeeYield HoneyTrace",
              "description": "Three simple steps to verify the origin, harvest date, and purity of any BeeYield honey jar.",
              "step": [
                {
                  "@type": "HowToStep",
                  "text": "Find the batch code on your honey jar label (for example, BEE-2026-01-0420)."
                },
                {
                  "@type": "HowToStep",
                  "text": "Enter the code in the verification box or scan the QR label with your phone camera."
                },
                {
                  "@type": "HowToStep",
                  "text": "Review the exact Kibwezi apiary location, beekeeper record, floral source, moisture percentage, and cold-extraction date."
                }
              ]
            }
          ]
        }}
      />
      {/* ─── HERO ─── */}
      <section className="relative pt-32 pb-24 lg:pt-40 lg:pb-32 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Traceable Honey", path: "/honey" },
              { name: "HoneyTrace QR Verification", path: "/traceability" },
            ]}
            className="mb-4 max-w-4xl mx-auto"
          />
          <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
            <motion.img
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              src={LOGO}
              alt="BeeYield Logo"
              width={500}
              height={500}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="h-24 md:h-36 w-auto mb-12 drop-shadow-2xl"
            />
            <Badge className="mb-6 bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full backdrop-blur-sm inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              HoneyTrace • Pure Raw Honey From Real Hives
            </Badge>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-4xl md:text-6xl font-bold mb-8 tracking-tight text-neutral-900"
            >
              Verify Honey <br />
              <span className="text-beeyield-green">Origin & Purity</span>
            </motion.h1>
            <motion.p
              data-aeo-summary="true"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-xl text-muted-foreground leading-relaxed mb-12 max-w-2xl mx-auto"
            >
              See the full story behind your honey with <strong className="text-neutral-900 font-bold">HoneyTrace</strong> from BeeYield, your partner in pollination. Enter your jar&apos;s batch code or scan the QR label to inspect Kibwezi hive origin, floral source, cold-extraction below 35 °C, moisture under 18% (16.8% 2026 avg), browser-verified SHA-256 / Merkle proofs, and our 50/50 bee-first reserve across the active <strong className="text-neutral-900 font-bold">2026 60.0 kg certified harvest</strong> (30 hives, KIB-001 to KIB-030, rooted in our 140+ hive Kibwezi apiary heritage since 2020).
            </motion.p>

            {/* Stats Bar */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="flex flex-wrap items-center justify-center gap-4 md:gap-6"
            >
              {[
                { value: "60.0 kg", label: "2026 Certified Reserve" },
                { value: "30 Hives", label: "KIB-001 to KIB-030" },
                { value: "<35 °C", label: "Cold-Extracted" },
                { value: "16.8%", label: "Avg Moisture (<18%)" },
              ].map((stat, i) => (
                <motion.div
                  key={stat.label}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4 + i * 0.1 }}
                  className="flex items-center gap-3 px-5 py-3 bg-white border border-neutral-100 rounded-2xl shadow-sm"
                >
                  <span className="text-xl font-bold text-beeyield-green">{stat.value}</span>
                  <span className="text-[11px] font-bold text-neutral-500">{stat.label}</span>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>


      {/* Trace Your Honey Section */}
      <div className="py-20 bg-[#FAF9F5] relative z-20 border-b border-neutral-100">
        <div className="container mx-auto px-6 lg:px-12">
          <div className="mx-auto max-w-5xl">
            <Card className="border-none shadow-2xl overflow-hidden bg-[#FFF9F0]/95 backdrop-blur-md rounded-2xl">
              <CardContent className="p-0">
                {showScanner ? (
                  <div className="p-10">
                    <div className="mb-6 flex items-center justify-between">
                      <h3 className="text-2xl font-bold tracking-tight">Scan Honey QR</h3>
                      <Button variant="ghost" size="sm" onClick={() => setShowScanner(false)} className="rounded-full">
                        <X className="h-5 w-5" />
                      </Button>
                    </div>
                    <div id="reader" className="overflow-hidden rounded-3xl border-4 border-dashed border-amber-500/30" />
                    <p className="mt-6 text-center text-sm text-muted-foreground font-medium">
                      Allow camera access and frame the QR code on your BeeYield jar.
                    </p>
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2">
                    <div className="p-10 flex flex-col justify-center border-b md:border-b-0 md:border-r border-slate-100">
                      <h2 className="mb-4 text-3xl font-bold tracking-tight">Verify Your Honey</h2>
                      <p className="mb-8 text-muted-foreground">
                        Enter the unique batch code found on your jar label to inspect authenticated harvest records.
                      </p>

                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="relative group">
                          <Input
                            id="qrCode"
                            name="qrCode"
                            value={qrCode}
                            onChange={(e) => setQrCode(e.target.value)}
                            placeholder={`e.g. ${exampleCodes[0] ?? DEFAULT_EXAMPLE_CODES[0]}`}
                            className="h-12 pl-12 pr-4 rounded-xl border-2 border-slate-200 focus:border-amber-500 focus:ring-amber-500 transition-all text-base font-bold"
                            disabled={loading}
                          />
                          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-amber-600 transition-colors" />
                        </div>
                        <Button
                          type="submit"
                          size="lg"
                          disabled={loading || !qrCode.trim()}
                          className="w-full bg-amber-600 hover:bg-amber-700 text-white shadow-lg shadow-amber-500/20"
                        >
                          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Verify Batch"}
                        </Button>
                      </form>

                      <div className="mt-6 pt-6 border-t border-slate-100">
                        <p className="text-xs font-semibold text-slate-500 mb-3">Try a sample 2026 batch:</p>
                        <div className="flex flex-wrap gap-2">
                          {exampleCodes.slice(0, 3).map(code => (
                            <Button
                              key={code}
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="font-mono bg-[#F9F7F2] text-neutral-700 hover:bg-amber-100 hover:text-amber-900 rounded-full"
                              onClick={() => {
                                setQrCode(code);
                                handleTrace(code);
                              }}
                            >
                              {code}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="p-10 bg-gradient-to-br from-slate-50 to-white flex flex-col items-center justify-center text-center">
                      <div className="mb-6 w-20 h-20 bg-amber-100 rounded-3xl flex items-center justify-center">
                        <QrCode className="h-10 w-10 text-amber-600" />
                      </div>
                      <h3 className="text-2xl font-bold tracking-tight mb-4 text-[#1A1A1A]">Quick Scan</h3>
                      <p className="text-muted-foreground mb-8 text-sm">
                        Use your smartphone camera to instantly verify your honey's authenticity and see its full origin story.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="w-full border-amber-400 text-amber-800 hover:bg-amber-50 hover:border-amber-500"
                        onClick={() => setShowScanner(true)}
                      >
                        <Zap className="h-4 w-4 fill-amber-500 text-amber-600" />
                        Open Scanner
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Verification overlay */}
            <AnimatePresence>
              {verifying && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[100] bg-white/95 backdrop-blur-xl text-neutral-900 flex items-center justify-center p-4"
                >
                  <motion.div
                    initial={{ scale: 0.9, y: 20 }}
                    animate={{ scale: 1, y: 0 }}
                    exit={{ scale: 1.1, opacity: 0 }}
                    transition={{ type: "spring", bounce: 0.4 }}
                    className="max-w-md w-full px-6 sm:px-8 text-center"
                  >
                    <div className="relative mb-10">
                      <div className="absolute inset-0 bg-amber-200 rounded-full blur-[90px] opacity-50"></div>

                      {/* Light Frosted Scanner Visual */}
                      <div className="relative h-52 w-52 sm:h-56 sm:w-56 mx-auto bg-gradient-to-br from-[#F9F7F2] to-white rounded-2xl shadow-2xl flex items-center justify-center border border-emerald-200 overflow-hidden group">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(27,145,87,0.12)_0%,transparent_70%)]"></div>

                        {/* Scanning Line */}
                        <motion.div
                          animate={{ y: ["-100%", "100%", "-100%"] }}
                          transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                          className="absolute inset-0 bg-gradient-to-b from-transparent via-emerald-400/40 to-transparent h-16 w-full z-20"
                        />

                        <div className="relative z-10 flex flex-col items-center">
                          <motion.div
                            animate={{ scale: [1, 1.1, 1] }}
                            transition={{ duration: 2, repeat: Infinity }}
                          >
                            <Cpu className="h-16 w-16 text-amber-600 mb-3" />
                          </motion.div>
                          <div className="flex gap-1.5">
                            {[1, 2, 3].map(i => (
                              <div key={i} className="h-1 w-6 rounded-full bg-emerald-100 overflow-hidden">
                                <motion.div
                                  animate={{ x: ["-100%", "100%"] }}
                                  transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
                                  className="h-full bg-beeyield-green w-1/2"
                                />
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Corner Accents */}
                        <div className="absolute top-6 left-6 w-6 h-6 border-t-2 border-l-2 border-amber-500/50 rounded-tl-xl"></div>
                        <div className="absolute top-6 right-6 w-6 h-6 border-t-2 border-r-2 border-amber-500/50 rounded-tr-xl"></div>
                        <div className="absolute bottom-6 left-6 w-6 h-6 border-b-2 border-l-2 border-amber-500/50 rounded-bl-xl"></div>
                        <div className="absolute bottom-6 right-6 w-6 h-6 border-b-2 border-r-2 border-amber-500/50 rounded-br-xl"></div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h3 className="text-3xl font-bold tracking-tight text-neutral-900">Verifying</h3>
                      <p className="text-neutral-600 font-bold text-xs">
                        Checking this batch
                      </p>

                      <div className="flex items-center justify-center gap-3 py-4">
                        <div className="h-px flex-1 bg-[#F4D03F]/10" />
                        <span className="text-xs font-mono text-[#1B9157]">Checking…</span>
                        <div className="h-px flex-1 bg-[#F4D03F]/10" />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-[#F9F7F2] backdrop-blur-md p-4 rounded-3xl border border-[#F4D03F]/20 text-left">
                          <p className="text-[11px] font-bold text-neutral-500 mb-1">Status</p>
                          <p className="text-xs font-mono font-bold text-[#1A1A1A]">Verifying</p>
                        </div>
                        <div className="bg-[#F9F7F2] backdrop-blur-md p-4 rounded-3xl border border-[#F4D03F]/20 text-left">
                          <p className="text-[11px] font-bold text-neutral-500 mb-1">Batch Key</p>
                          <p className="text-xs font-mono font-bold text-[#1A1A1A]">{qrCode || "Pending"}</p>
                        </div>
                      </div>

                      <div className="pt-8">
                        <motion.div
                          animate={{ opacity: [0.5, 1, 0.5] }}
                          transition={{ duration: 1.5, repeat: Infinity }}
                          className="flex items-center justify-center gap-3 text-[#1B9157] font-bold text-[11px]"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          Verified
                        </motion.div>
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quick Reopen Banner when a verified 2026 batch modal is closed */}
            {traceData && !isModalOpen && (
              <div
                id="trace-results"
                className="mt-6 rounded-2xl bg-[#123524] text-[#FAF7F0] p-5 shadow-lg border border-emerald-800 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-6 w-6 text-emerald-300" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      2026 60.0 kg Certified Reserve • WebCrypto Verified
                    </p>
                    <p className="text-base font-bold text-white">
                      Batch <span className="font-mono text-amber-200">{traceData.batch_code}</span> • Hive {traceData.hive?.hive_code || "KIB-001"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    onClick={() => {
                      const hiveCode = traceData.hive?.hive_code || "KIB-001";
                      addToCart({
                        productId: "qr-reorder-1kg",
                        variantId: "1kg",
                        name: "Kibwezi Raw Acacia Honey (1kg Reserve)",
                        description: `Reordered from verified batch ${traceData.batch_code}`,
                        size: "1kg",
                        price: 1000,
                        quantity: 1,
                        image: "/images/honey-jar-500g.jpg",
                        badge: "QR Verified",
                        category: "honey",
                      });
                      trackQrReorderClick({
                        batchCode: traceData.batch_code,
                        hiveCode,
                        selectedSize: "1kg",
                        coupon: "BEE10",
                        priceKes: 1000,
                      });
                      trackAddToCart({
                        item_id: "qr-reorder-1kg",
                        item_name: "Kibwezi Raw Acacia Honey (1kg Reserve)",
                        item_category: "honey",
                        item_variant: "1kg",
                        price: 1000,
                        quantity: 1,
                      }, "KES");
                      trackBeginCheckout({
                        value: 1000,
                        itemsCount: 1,
                        source: "honeytrace_banner",
                        coupon: "BEE10",
                      });
                      navigate(`/checkout?coupon=BEE10&ref_batch=${encodeURIComponent(traceData.batch_code)}`);
                    }}
                    className="bg-amber-400 hover:bg-amber-300 text-[#123524] font-extrabold shadow-md rounded-full"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Reorder 1kg (10% Off · BEE10)
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setIsModalOpen(true)}
                    className="bg-[#B87314] hover:bg-[#9A5F0F] text-white font-bold shadow-md rounded-full"
                  >
                    <FileText className="h-4 w-4" />
                    Open HoneyTrace Report
                  </Button>
                </div>
              </div>
            )}

            {/* Lazy-loaded 5-Page PDF Preview & Cryptographic Verification Popup (keeps 1.6MB @react-pdf/renderer chunk out of initial bundle) */}
            {isModalOpen && traceData && (
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-[#FAF7F0] border border-[#E5DFD3] rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl">
                      <Loader2 className="h-8 w-8 animate-spin text-[#123524] mx-auto mb-3" />
                      <p className="text-base font-bold text-[#123524]">Opening HoneyTrace Report</p>
                      <p className="text-xs text-neutral-600 mt-1">
                        Loading verified honey report &amp; PDF certificate for {traceData.batch_code}...
                      </p>
                    </div>
                  </div>
                }
              >
                <LazyHoneyTracePDFPreviewModal
                  open={isModalOpen}
                  onOpenChange={setIsModalOpen}
                  traceData={traceData}
                  dashboardData={dashboardData}
                  weatherSummary={dashboardData?.weatherSummary ?? apiaryWeather}
                  dashboardLoading={dashboardLoading}
                  qrExpectation={activeQrExpectation}
                  onSelectBatch={(nextCode) => {
                    setQrCode(nextCode);
                    void handleTrace(nextCode, null);
                  }}
                />
              </Suspense>
            )}


          </div>
        </div>
      </div>

      {/* ─── AEO 3-STEP QR VERIFICATION ─── */}
      <section className="py-14 bg-[#F9F7F2] border-b border-neutral-200/60" aria-labelledby="aeo-qr-steps">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 md:p-8 shadow-sm">
            <h2 id="aeo-qr-steps" className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-3">
              How do I verify my BeeYield honey jar with a QR code?
            </h2>
            <p data-aeo-summary="true" className="text-sm sm:text-base text-neutral-700 leading-relaxed mb-6">
              Every 2026 BeeYield jar is serialized in HoneyTrace—covering strictly our 2026 60.0 kg certified Kibwezi reserve across 30 Langstroth hives (KIB-001 to KIB-030), cold-extracted below 35 °C, moisture-verified below 18% (16.8% 2026 avg vs. Codex CXS 12-1981 &amp; KEBS KS EAS 36:2020 ≤20.0%), 100% synthetic-miticide-free (organic IPM only), and harvested under our 50/50 bee-first rule.
            </p>
            <ol className="grid md:grid-cols-3 gap-4 list-none p-0 m-0 mb-6">
              <li className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-5 flex flex-col gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-600 text-white text-sm font-bold">
                  1
                </span>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Find the batch code on your honey jar label (for example, <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-amber-200">BEE-2026-01-0420</code>).
                </p>
              </li>
              <li className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-5 flex flex-col gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-600 text-white text-sm font-bold">
                  2
                </span>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Enter the code in the verification box or scan the QR label with your phone camera.
                </p>
              </li>
              <li className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-5 flex flex-col gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-beeyield-green text-white text-sm font-bold">
                  3
                </span>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Review the exact Kibwezi apiary location, beekeeper record, floral source, moisture percentage, and cold-extraction date.
                </p>
              </li>
            </ol>
            <p className="text-sm text-neutral-600">
              Want to learn how hive-to-jar verification protects purity?{" "}
              <Link
                to="/blogs/honey-traceability-building-trust-from-hive-to-home"
                className="font-semibold text-beeyield-green hover:underline underline-offset-4"
              >
                Read: Honey Traceability: Building Trust from Hive to Home
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* ─── THE PROBLEM & OUR SOLUTION ─── */}
      <section className="py-20 bg-white relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-14">
            <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full mb-5 inline-flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Why Verify Matters
            </Badge>
            <h2 className="text-3xl sm:text-5xl font-bold text-neutral-900 tracking-tight mb-5">
              The Problem With Fake Honey &amp; <br />
              <span className="text-beeyield-green">Our Verified Solution</span>
            </h2>
            <div className="h-1.5 w-24 bg-beeyield-green mx-auto mb-6 rounded-full" />
            <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-3xl mx-auto font-medium">
              Honey is one of the most adulterated food products in the world. When you scan your 2026 BeeYield jar above, see what is broken in conventional honey supply chains and how BeeYield connects every batch directly to real dashboard records.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-8 max-w-6xl mx-auto">
            {/* The Problem */}
            <div className="bg-[#FFF9F5] border border-orange-200/80 rounded-[2.25rem] p-8 sm:p-10 relative overflow-hidden flex flex-col justify-between shadow-sm">
              <div>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-orange-100 border border-orange-200 rounded-full text-orange-800 text-xs font-bold mb-5">
                  <ShieldAlert className="h-4 w-4 text-orange-600" />
                  The Problem
                </div>
                <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 mb-4 tracking-tight">
                  Adulterated Honey &amp; Blind Supply Chains
                </h3>
                <p className="text-neutral-700 leading-relaxed mb-6 text-sm sm:text-base font-medium">
                  European Commission &ldquo;From the Hives&rdquo; testing found nearly 46% of imported honey samples suspected of syrup dilution or origin laundering, undercutting honest Kenyan beekeepers and misleading families.
                </p>
                <div className="space-y-3 mb-6">
                  {[
                    "Dilution with cheap corn, rice, and beet syrups disguised as pure honey",
                    "Unknown farm origin with no link to the actual apiary, hive, or beekeeper",
                    "High-heat processing and ultrafiltration stripping raw enzymes and pollen",
                    "Zero visibility into colony health, forage sources, or ethical harvesting",
                  ].map((risk, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="h-5 w-5 rounded-full bg-orange-200 text-orange-800 flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold">
                        ✕
                      </div>
                      <span className="text-sm text-neutral-700 font-medium">{risk}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-4 bg-white/85 rounded-2xl border border-orange-200/60 text-xs text-neutral-600 font-medium italic">
                Without verifiable hive-to-jar records, buyers are forced to trust a label with zero field proof.
              </div>
            </div>

            {/* Our Solution */}
            <div className="bg-[#F0F7F0] border border-emerald-200/80 rounded-[2.25rem] p-8 sm:p-10 relative overflow-hidden flex flex-col justify-between shadow-sm">
              <div>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-100 border border-emerald-300 rounded-full text-emerald-800 text-xs font-bold mb-5">
                  <LockIcon className="h-3.5 w-3.5 text-emerald-700" />
                  Our Solution
                </div>
                <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 mb-4 tracking-tight">
                  Verified Proof &amp; 6-Category Hive Records on Every 2026 Jar
                </h3>
                <p className="text-neutral-700 leading-relaxed mb-6 text-sm sm:text-base font-medium">
                  <strong className="text-neutral-900 font-bold">HoneyTrace QR</strong> connects every 2026 60.0 kg season batch (30 hives × 2.0 kg) to BeeYield&apos;s software stack—<strong className="text-neutral-900">PLIP, BeeVision v3.0 / FrameSense v2, BeeSound v5.0, and Ceba AI</strong>—alongside field hardware from <strong className="text-neutral-900">Apisense VitalSensor</strong> (in-hive hardware &amp; Biological Intelligence, June 2026 Global Field Partner) and <strong className="text-neutral-900">Intelligent Hives</strong> load-cell scales.
                </p>
                <div className="space-y-3 mb-6">
                  {[
                    "Strictly 2026 60.0 kg certified harvest (30 individual 2.0 kg batches, hives KIB-001 to KIB-030)",
                    "Instant browser SHA-256 & Merkle security check across all 6 hive data categories (no crypto wallet needed)",
                    "Cold-extracted below 35 °C, 16.8% moisture (KEBS KS EAS 36:2020 & Codex CXS 12-1981), 100% synthetic-miticide-free",
                    "Instant HoneyTrace Report & downloadable 3-page PDF certificate with farmer photo, QR seal, Project Panda Miti impact, and 50/50 bee reserve",
                  ].map((feature, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="h-5 w-5 rounded-full bg-emerald-200 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="h-3.5 w-3.5 text-emerald-800" />
                      </div>
                      <span className="text-sm text-neutral-800 font-semibold">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-4 bg-white/85 rounded-2xl border border-emerald-200/80 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-beeyield-green shrink-0" />
                <span>Verify any 2026 batch above to open its HoneyTrace Report and download its 3-page PDF certificate.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 2: WHAT IS A HONEY TRACEABILITY SYSTEM? ("ONE STEP FORWARD, ONE STEP BACKWARD") ─── */}
      <section className="py-24 bg-[#FAF9F5] relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-16">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-5 py-2 font-semibold text-xs rounded-full mb-6 inline-flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-beeyield-green" />
              How It Works
            </Badge>
            <h2 className="text-3xl sm:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
              How We Track <span className="text-beeyield-green">Every Jar of Honey</span>
            </h2>
            <div className="h-1.5 w-24 bg-beeyield-green mx-auto mb-8 rounded-full" />
            <p className="text-lg sm:text-xl text-neutral-700 leading-relaxed max-w-3xl mx-auto font-medium">
              We keep a clear record at each step, from the bee box to the bottle, so you always know who made your honey and where it came from.
            </p>
          </div>

          {/* Principle Card: One Step Forward, One Step Backward */}
          <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-neutral-200/80 p-8 sm:p-12 shadow-sm mb-12">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-8 pb-8 border-b border-neutral-100">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-2xl bg-emerald-50 text-beeyield-green flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">Tracking Every Step from Hive to Table</h3>
                  <p className="text-sm text-neutral-500 font-medium">Clear records kept at every single stage</p>
                </div>
              </div>
              <Badge className="bg-amber-100 text-amber-800 border-amber-200 font-bold px-4 py-1.5 rounded-full text-xs">
                Global Best Practice
              </Badge>
            </div>

            <p className="text-base sm:text-lg text-neutral-700 leading-relaxed font-medium mb-8">
              Everyone who handles our honey keeps a clear record: the beekeeper logs the hive, the collection center logs the gentle cold spin, and the bottler logs the jar code. Nothing is hidden.
            </p>

            {/* Visual Process Flow */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
              <div className="p-5 bg-neutral-50 rounded-2xl border border-neutral-100 text-center relative group">
                <div className="h-10 w-10 mx-auto rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-sm mb-3">
                  01
                </div>
                <h4 className="font-bold text-neutral-900 text-sm mb-1">Apiary Producers</h4>
                <p className="text-xs text-neutral-500 font-medium">Step Backward: Hive & Flora Origin<br />Step Forward: Primary Collector</p>
              </div>

              <div className="p-5 bg-neutral-50 rounded-2xl border border-neutral-100 text-center relative group">
                <div className="h-10 w-10 mx-auto rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm mb-3">
                  02
                </div>
                <h4 className="font-bold text-neutral-900 text-sm mb-1">Collection Centers</h4>
                <p className="text-xs text-neutral-500 font-medium">Step Backward: Village Beekeepers<br />Step Forward: Central Processor</p>
              </div>

              <div className="p-5 bg-neutral-50 rounded-2xl border border-neutral-100 text-center relative group">
                <div className="h-10 w-10 mx-auto rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm mb-3">
                  03
                </div>
                <h4 className="font-bold text-neutral-900 text-sm mb-1">Processing & Packaging</h4>
                <p className="text-xs text-neutral-500 font-medium">Step Backward: Consolidated Batches<br />Step Forward: Exporters & Retailers</p>
              </div>

              <div className="p-5 bg-neutral-50 rounded-2xl border border-neutral-100 text-center relative group">
                <div className="h-10 w-10 mx-auto rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-sm mb-3">
                  04
                </div>
                <h4 className="font-bold text-neutral-900 text-sm mb-1">Retail & Consumers</h4>
                <p className="text-xs text-neutral-500 font-medium">Step Backward: Bottled Batch Key<br />Step Forward: End Consumer Pantry</p>
              </div>
            </div>
          </div>

          {/* Two Pillars: Swift Problem Isolation & Provenance vs Spot Testing */}
          <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
            {/* Pillar A: Swiftly Isolating Problems */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 p-8 sm:p-10 shadow-sm flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mb-6">
                  <ShieldCheck className="h-6 w-6 text-amber-700" />
                </div>
                <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-xs font-bold mb-3">
                  Rapid Incident Response
                </Badge>
                <h3 className="text-2xl font-bold text-neutral-900 mb-4 tracking-tight">
                  Swiftly Isolating Problems
                </h3>
                <p className="text-neutral-600 leading-relaxed font-medium mb-6">
                  A honey traceability system can ensure honey safety and quality by swiftly isolating problems. For example, if a problem is detected in a batch of honey which is collected from a distant village, the associated data should be able to indicate where the problem originated and who must be contacted to correct it.
                </p>
              </div>
              <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/50 text-xs font-semibold text-amber-900">
                Pinpoint root-cause issues down to the village apiary within minutes, avoiding massive product recalls and isolating risk before batch blending.
              </div>
            </div>

            {/* Pillar B: Proving Authenticity vs. Spot Testing Alone */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 p-8 sm:p-10 shadow-sm flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-6">
                  <Award className="h-6 w-6 text-emerald-700" />
                </div>
                <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-bold mb-3">
                  Combatting Fake Honey
                </Badge>
                <h3 className="text-2xl font-bold text-neutral-900 mb-4 tracking-tight">
                  Traceability vs. Random Testing
                </h3>
                <p className="text-neutral-600 leading-relaxed font-medium mb-6">
                  A clear tracking system lets you prove exactly where honey came from and that it is genuine. Fake and watered-down honey is a huge problem worldwide. Relying only on occasional spot checks is expensive and easily fooled. A complete tracking system from the hive to your home is the best way to guarantee real honey.
                </p>
              </div>
              <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200/50 text-xs font-semibold text-emerald-900">
                Replace costly, unreliable spot checks with a verified paper and digital trail that proves genuine origin from hive to shelf.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 3: USING A TRACEABILITY PLATFORM TO COMBAT AUTHENTICITY ISSUES (24/7 MONITORING) ─── */}
      <section className="py-24 bg-white relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-16">
            <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full mb-6 inline-flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-amber-600" />
              Honest Honey Toolkit
            </Badge>
            <h2 className="text-3xl sm:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
              Using Smart Tracking to <br />
              <span className="text-beeyield-green">Keep Honey Honest & Pure</span>
            </h2>
            <div className="h-1.5 w-24 bg-beeyield-green mx-auto mb-8 rounded-full" />
            <p className="text-lg sm:text-xl text-neutral-600 leading-relaxed max-w-3xl mx-auto font-medium">
              HoneyTrace gives you complete peace of mind. With data available 24/7, you can follow your honey at every step, from the farm apiary to healthy hive checks and clean glass bottling.
            </p>
          </div>

          {/* 4 Feature Pillars */}
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-6xl mx-auto">
            <div className="bg-[#FAF9F5] p-8 rounded-2xl border border-neutral-200/70 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all flex flex-col justify-between group">
              <div>
                <div className="h-14 w-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <MapPin className="h-7 w-7 text-amber-700" />
                </div>
                <Badge className="bg-amber-100 text-amber-800 border-amber-200 mb-3 text-[11px] font-bold">Origin Verification</Badge>
                <h3 className="text-xl font-bold text-neutral-900 mb-3">Beekeeper & Farm Verification</h3>
                <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                  Verify who harvested the honey, their registered apiary location, and hive numbers directly on the farm to guarantee true rural origins.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/60 flex items-center text-xs font-bold text-amber-800">
                <span>Verified Field Origins</span>
              </div>
            </div>

            <div className="bg-[#FAF9F5] p-8 rounded-2xl border border-neutral-200/70 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all flex flex-col justify-between group">
              <div>
                <div className="h-14 w-14 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <Activity className="h-7 w-7 text-emerald-700" />
                </div>
                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 mb-3 text-[11px] font-bold">Hive Health</Badge>
                <h3 className="text-xl font-bold text-neutral-900 mb-3">Smart In-Hive Monitoring</h3>
                <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                  Track hive weight, temperature, and bee activity in real time. This confirms natural nectar flow and shows the honey was harvested at the perfect moment.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/60 flex items-center text-xs font-bold text-emerald-800">
                <span>Proof of Natural Honey</span>
              </div>
            </div>

            <div className="bg-[#FAF9F5] p-8 rounded-2xl border border-neutral-200/70 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all flex flex-col justify-between group">
              <div>
                <div className="h-14 w-14 rounded-2xl bg-blue-100 text-blue-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <Layers className="h-7 w-7 text-blue-700" />
                </div>
                <Badge className="bg-blue-100 text-blue-800 border-blue-200 mb-3 text-[11px] font-bold">Batch Tracking</Badge>
                <h3 className="text-xl font-bold text-neutral-900 mb-3">Tracking Every Batch</h3>
                <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                  Carefully track every batch from start to finish. Monitor batch sizes, trace original harvests, and make sure no artificial syrups or water are ever added.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/60 flex items-center text-xs font-bold text-blue-800">
                <span>Clear Batch History</span>
              </div>
            </div>

            <div className="bg-[#FAF9F5] p-8 rounded-2xl border border-neutral-200/70 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all flex flex-col justify-between group">
              <div>
                <div className="h-14 w-14 rounded-2xl bg-purple-100 text-purple-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <Clock className="h-7 w-7 text-purple-700" />
                </div>
                <Badge className="bg-purple-100 text-purple-800 border-purple-200 mb-3 text-[11px] font-bold">Continuous Access</Badge>
                <h3 className="text-xl font-bold text-neutral-900 mb-3">Check Your Jar Anytime</h3>
                <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                  Scan the QR code on your jar with any phone. You can see the harvest story, dates, and quality test results anytime.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/60 flex items-center text-xs font-bold text-purple-800">
                <span>Zero Downtime Verification</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 4: HOW DOES IT BENEFIT ME? (STAKEHOLDER VALUE MATRIX) ─── */}
      <section className="py-24 bg-[#FAF9F5] relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-16">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-5 py-2 font-semibold text-xs rounded-full mb-6 inline-flex items-center gap-2">
              <Users className="h-3.5 w-3.5 text-beeyield-green" />
              Who Benefits
            </Badge>
            <h2 className="text-3xl sm:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
              Why Honest Honey <span className="text-beeyield-green">Matters to Everyone</span>
            </h2>
            <div className="h-1.5 w-24 bg-beeyield-green mx-auto mb-8 rounded-full" />
            <p className="text-lg sm:text-xl text-neutral-600 leading-relaxed max-w-3xl mx-auto font-medium">
              Clear honey records protect honest beekeepers, help buyers buy with total confidence, and guarantee that families eat 100% real honey.
            </p>

            {/* Role Filter Tabs */}
            <div className="flex flex-wrap items-center justify-center gap-2 mt-8">
              {[
                { id: "all", label: "View All Roles" },
                { id: "beekeepers", label: "Beekeepers" },
                { id: "exporters", label: "Exporters" },
                { id: "importers", label: "Importers" },
                { id: "packers", label: "Packers & Retailers" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSelectedStakeholder(tab.id as any)}
                  className={cn(
                    "px-5 py-2.5 rounded-full text-xs font-bold transition-all shadow-sm border",
                    selectedStakeholder === tab.id
                      ? "bg-beeyield-green text-white border-beeyield-green shadow-md"
                      : "bg-white hover:bg-emerald-50 text-neutral-700 border-neutral-200"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stakeholder Cards Grid */}
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-6xl mx-auto">
            {stakeholderBenefits
              .filter((item) => selectedStakeholder === "all" || selectedStakeholder === item.id)
              .map((stakeholder) => (
                <motion.div
                  key={stakeholder.id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  className="bg-white rounded-2xl border border-neutral-200/80 p-8 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-6">
                      <div className="h-14 w-14 rounded-2xl bg-neutral-50 flex items-center justify-center group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green">
                        <stakeholder.icon className="h-7 w-7" />
                      </div>
                      <Badge className={cn("text-xs font-bold px-3 py-1 rounded-full", stakeholder.accent)}>
                        {stakeholder.badge}
                      </Badge>
                    </div>

                    <h3 className="text-2xl font-bold text-neutral-900 mb-1">{stakeholder.title}</h3>
                    <p className="text-xs font-bold text-beeyield-green uppercase tracking-wider mb-4">{stakeholder.tagline}</p>
                    
                    <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-100 text-sm font-bold text-neutral-900 leading-snug mb-6">
                      “{stakeholder.headline}”
                    </div>

                    <div className="space-y-3 mb-6">
                      {stakeholder.points.map((pt, idx) => (
                        <div key={idx} className="flex items-start gap-2.5">
                          <Check className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                          <span className="text-xs text-neutral-600 font-medium leading-relaxed">{pt}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-neutral-100">
                    <p className="text-[11px] font-medium text-neutral-500 italic">
                      {stakeholder.quote}
                    </p>
                  </div>
                </motion.div>
              ))}
          </div>
        </div>
      </section>

      {/* ─── SECTION 5: KEY FEATURES OF HONEYTRACE ─── */}
      <section className="py-24 bg-white relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-16">
            <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full mb-6 inline-flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              System Highlights
            </Badge>
            <h2 className="text-3xl sm:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
              Key Features of <span className="text-beeyield-green">HoneyTrace</span>
            </h2>
            <div className="h-1.5 w-24 bg-beeyield-green mx-auto mb-8 rounded-full" />
            <p className="text-lg sm:text-xl text-neutral-600 leading-relaxed max-w-3xl mx-auto font-medium">
              Modern digital tracking combined with on-the-ground beekeeping experience.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {honeyTraceKeyFeatures.map((feature, idx) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.1 }}
                className="bg-neutral-50/70 rounded-2xl border border-neutral-200/80 p-8 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <div className="h-14 w-14 rounded-2xl bg-white border border-neutral-200 shadow-sm flex items-center justify-center text-beeyield-green group-hover:scale-110 transition-transform">
                      <feature.icon className="h-7 w-7" />
                    </div>
                    <Badge className="bg-neutral-200/70 text-neutral-700 text-xs font-bold px-3 py-1 rounded-full">
                      {feature.tag}
                    </Badge>
                  </div>
                  <h3 className="text-xl font-bold text-neutral-900 mb-3 tracking-tight">{feature.title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed font-medium">{feature.description}</p>
                </div>
              </motion.div>
            ))}

            {/* 6th Complementary Box: Certification Badge */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.5 }}
              className="bg-gradient-to-br from-emerald-50 to-amber-50 border border-emerald-100 rounded-2xl p-8 text-neutral-900 shadow-xl flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="h-14 w-14 rounded-2xl bg-emerald-100 border border-emerald-500/30 flex items-center justify-center text-beeyield-gold">
                    <ShieldCheck className="h-7 w-7" />
                  </div>
                  <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-xs font-bold px-3 py-1 rounded-full">
                    Global Export Standards
                  </Badge>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-3 tracking-tight">Export & Quality Ready</h3>
                <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                  Built to work smoothly with local collection centers and official inspectors for global export and grocery approvals.
                </p>
              </div>
              <div className="pt-6 border-t border-emerald-800/60 flex items-center gap-2 text-xs font-bold text-beeyield-gold">
                <span>Verification, Field Inspection, Quality Checks</span>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── COMPARISON TABLE & AUTHORITATIVE REFERENCES ─── */}
      <section className="py-16 sm:py-20 bg-white border-t border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
          <ComparisonTable
            id="traceability-honey-comparison"
            caption="BeeYield QR-Verified Raw Honey vs. Unverified Bulk Honey"
            subtext="Direct comparison of origin records, extraction controls, moisture testing, added sugars, and bee reserve standards."
            columns={["Standard", "Unverified Bulk Honey", "BeeYield QR-Verified Raw Honey"]}
            rows={[
              {
                feature: "Origin",
                values: [
                  "Often blended across undisclosed regions with no hive or beekeeper record",
                  "Single-origin Kibwezi and Makueni County apiaries linked to registered beekeepers and QR-tagged hives",
                ],
              },
              {
                feature: "Processing Temperature",
                values: [
                  "Frequently heated or pasteurized above 50 °C and ultrafiltered, stripping pollen and enzymes",
                  "Cold-extracted below 35 °C using food-grade stainless steel spinners to retain natural enzymes and aroma",
                ],
              },
              {
                feature: "Moisture",
                values: [
                  "Rarely disclosed per jar; high moisture increases fermentation risk",
                  "Refractometer-verified Export Grade A below 18% moisture (16.8% 2026 average), stricter than Codex CXS 12-1981 & KEBS KS EAS 36:2020 (≤20.0%)",
                ],
              },
              {
                feature: "Added Sugar",
                values: [
                  "Vulnerable to undisclosed rice, corn, or beet syrup dilution",
                  "0% added sugar, syrups, or artificial dilution across every verified harvest batch",
                ],
              },
              {
                feature: "Bee Reserve Policy",
                values: [
                  "No documented minimum colony reserve left in hives after extraction",
                  "50/50 Ethical Harvest Rule: at least 50% of honey stores stay inside the hive for colony nutrition",
                ],
              },
              {
                feature: "Verification",
                values: [
                  "Label claim only, with no public batch lookup",
                  "Scannable HoneyTrace QR code and printable batch certificate linking apiary, harvest date, and floral source",
                ],
              },
            ]}
          />

        </div>
      </section>

      {/* FAQ & SEO STRUCTURED KNOWLEDGE */}
      <PageFaqSection
        id="faq"
        heading="Honey Traceability & Authenticity FAQs"
        subheading="Key details on batch tracking, isolating quality issues, QR certificates, and protecting honest beekeepers."
        faqs={honeyTraceabilityFaqs}
        className="bg-[#FAF9F5] border-y border-neutral-100 py-16 sm:py-24"
      />

      {/* ─── TECHNICAL FIELD FEATURES ─── */}
      <section className="py-24 bg-white relative overflow-hidden border-b border-neutral-100">
        <div className="container mx-auto px-4 relative z-10">
          <div className="text-center mb-20">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">Built for Field Reality</Badge>
            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">
              Traceability Built for <span className="text-beeyield-green">Real</span> Beekeeping
            </h2>
            <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
            <p className="text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              BeeYield's verified operations platform captures real harvest data where it happens, with verified farm origins, simple logging, and clear quality records for every jar.
            </p>
          </div>

          {/* ─── FEATURES GRID ─── */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {traceabilityFeatures.map((feature, index) => (
              <motion.div
                key={feature.label}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="group bg-white p-10 rounded-2xl border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-beeyield-green/20 transition-all duration-500"
              >
                <div className="mb-10 inline-flex items-center justify-center p-6 bg-neutral-50 rounded-3xl group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green">
                  <feature.icon className="h-7 w-7" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-5 tracking-tight">{feature.label}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── HOW IT WORKS ─── */}
      <section className="py-32 bg-neutral-50/50 border-y border-neutral-100 relative">
        <div className="container mx-auto px-4 relative z-10">
          <div className="text-center mb-24">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
              Traceability Process
            </Badge>
            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">How It Works</h2>
            <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
            <p className="text-muted-foreground max-w-2xl mx-auto leading-relaxed">From hive to jar, every step is verified and permanently recorded.</p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-12">
            {[
              { step: "1", title: "Record Harvest", desc: "Log harvest date, hive location, honey weight, and moisture level.", icon: ClipboardList },
              { step: "2", title: "Verify Farm Origin", desc: "Confirm every batch comes from registered hives, wild flower sources, and healthy bees.", icon: ShieldCheck },
              { step: "3", title: "Generate Logbooks", desc: "Create simple, clear records showing the complete journey of each batch.", icon: FileDown },
              { step: "4", title: "Audit-Ready Reports", desc: "Download clean batch records ready for export checks, food safety audits, or curious customers.", icon: Award },
            ].map((item, index) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="bg-white p-12 rounded-2xl border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_60px_rgba(0,0,0,0.08)] hover:border-beeyield-green/20 transition-all duration-500 group text-center"
              >
                <div className="mb-10 inline-flex items-center justify-center p-6 bg-neutral-50 rounded-3xl group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green relative">
                  <item.icon className="h-7 w-7" />
                  <div className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-beeyield-green text-white text-xs font-bold flex items-center justify-center shadow-md">
                    {item.step}
                  </div>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-5 tracking-tight">{item.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── CTA ─── */}
      <section className="py-24 bg-gradient-to-b from-[#f0f7f0] to-[#e8f4e8] text-neutral-900 relative overflow-hidden border-t border-emerald-100">
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5" />
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight mb-6 text-neutral-900">
              Get Started with <br />
              <span className="text-beeyield-green">Verified</span> Honey Traceability
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed mb-12 max-w-2xl mx-auto">
              Enjoy honest honey with verified farm records, wild flower origins, and total transparency from hive to table.
            </p>
            <div className="flex flex-col sm:flex-row flex-wrap gap-3 justify-center">
              <Button
                asChild
                size="lg"
                className="h-12 w-full sm:w-auto sm:min-w-[220px] bg-amber-600 hover:bg-amber-700 text-white shadow-xl shadow-amber-600/20"
              >
                <Link to="/shop">
                  <ShoppingBag className="h-4 w-4" />
                  Shop Pure Raw Honey
                </Link>
              </Button>
              <Button
                type="button"
                size="lg"
                onClick={() => {
                  const traceSection = document.getElementById("qrCode");
                  traceSection?.scrollIntoView({ behavior: "smooth" });
                  traceSection?.focus();
                }}
                className="h-12 w-full sm:w-auto sm:min-w-[220px] shadow-xl shadow-beeyield-green/25"
              >
                <Search className="h-4 w-4" />
                Trace a Batch Now
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={() => navigate("/beeyield-dashboard")}
                className="h-12 w-full sm:w-auto sm:min-w-[220px] border-beeyield-green/30 bg-white/95 text-neutral-900 hover:bg-white hover:border-beeyield-green"
              >
                Explore BeeYield Dashboard
              </Button>
            </div>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default Traceability;
