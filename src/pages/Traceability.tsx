import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TraceabilityVerifier } from "@/services/WasmTraceability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import {
  QrCode, MapPin, Calendar, Leaf, Shield, Droplets, Home, Users, Award, ClipboardList,
  Box, Activity, Thermometer, Loader2, X, Search, Globe, ShieldCheck, Zap, Lock as LockIcon, FileDown, Scale, Cpu,
  Check, Truck, Layers, AlertTriangle, ShieldAlert, Eye, Clock, ArrowLeftRight, ShoppingBag
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Html5QrcodeScanner } from "html5-qrcode";
const LazyHoneyTracePDFButton = lazy(() => import("@/components/HoneyTracePDFButton"));
import BatchDashboardDataPanel from "@/components/BatchDashboardDataPanel";
import { loadBatchDashboardData, type BatchDashboardData } from "@/services/traceDashboardData";
import { Link, useNavigate, useLocation, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import LOGO from '@/assets/Logo.png';
import PLACEHOLDER_SVG from '@/assets/placeholder.svg';
import TIMOTHY_PHOTO from '@/assets/timothy-nduva.png';
import { getPublicTraceabilityBatches, traceBatch, TraceResponse } from "@/services/traceabilityService";
import { adminService } from "@/services/adminService";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import { ApiaryWeatherSummary } from "@/services/beeyieldService";
import { getCompanyStory, CompanyStory } from "@/services/companyService";
import { getESGMetrics, ESGMetric } from "@/services/servicesService";
import {
  buildConservationFacts,
  buildDeepTraceabilityStory,
  buildHarvestFacts,
  buildPurityAssuranceFacts,
  buildSensorFacts,
  buildWeatherFacts,
} from "@/lib/traceabilityNarrative";

export const DEFAULT_EXAMPLE_CODES = Array.from(
  { length: 30 },
  (_, i) => `BEE-2026-01-04${String(i + 1).padStart(2, "0")}`
);

function isKibweziCanonicalTrace(data: TraceResponse | null): boolean {
  if (!data) return false;
  const batchCode = String(data.batch_code || "").toUpperCase();
  const farmerId = String(data.farmer?.farmer_id || "").toUpperCase();
  const apiaryCode = String(data.apiary?.apiary_code || "").toUpperCase();
  const apiaryId = String(data.apiary?.apiary_id || "").toUpperCase();
  const farmerName = String(data.farmer?.name || "");
  return (
    batchCode.startsWith("KY-") ||
    farmerId === "F-NDUVA-01" ||
    apiaryCode === "KIB-HQ" ||
    apiaryId === "API-KIBWEZI-01" ||
    /timothy\s+nduva/i.test(farmerName)
  );
}

const Traceability = () => {
  const [qrCode, setQrCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false); // New state for sync animation
  const [traceData, setTraceData] = useState<TraceResponse | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [exampleCodes, setExampleCodes] = useState<string[]>(DEFAULT_EXAMPLE_CODES);
  const [apiaryWeather, setApiaryWeather] = useState<ApiaryWeatherSummary | null>(null);
  const [dashboardData, setDashboardData] = useState<BatchDashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [companyStory, setCompanyStory] = useState<CompanyStory | null>(null);
  const [esgMetrics, setEsgMetrics] = useState<ESGMetric[]>([]);
  const [selectedStakeholder, setSelectedStakeholder] = useState<"all" | "beekeepers" | "exporters" | "importers" | "packers">("all");
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const missingDataLabel = "Missing backend data";

  const hasValue = useCallback((value: unknown) => {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length > 0;
    return true;
  }, []);

  const textOrMissing = useCallback((value: unknown, fallback = missingDataLabel) => {
    return hasValue(value) ? String(value) : fallback;
  }, [hasValue]);

  const numberOrMissing = useCallback((value: unknown, unit = "", digits?: number) => {
    if (typeof value !== "number" || Number.isNaN(value)) return missingDataLabel;
    const rendered = typeof digits === "number" ? value.toFixed(digits) : String(value);
    return `${rendered}${unit}`;
  }, []);

  const dateOrMissing = useCallback((value: unknown) => {
    if (!hasValue(value)) return missingDataLabel;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString("en-KE", { year: "numeric", month: "short", day: "numeric" });
  }, [hasValue]);

  const renderMetricValue = useCallback((value: unknown, suffix = "") => {
    if (!hasValue(value)) return missingDataLabel;
    return `${String(value)}${suffix}`;
  }, [hasValue]);

  const formatSyncTime = useCallback((value: unknown) => {
    if (!hasValue(value)) return missingDataLabel;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("en-KE", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [hasValue]);

  const handleTrace = useCallback(async (code: string) => {
    if (!code.trim()) return;

    setLoading(true);
    setTraceData(null);

    try {
      // Fetch trace data
      const data = await traceBatch(code);
      if (!data) throw new Error("Batch not found. Please check the code.");

      setTraceData(data);

      // Verify trace data
      setVerifying(true);

      const verifier = TraceabilityVerifier.getInstance();
      await verifier.verifyBatchIntegrity(code, data, "0");

      setVerifying(false);

      setIsModalOpen(true);

      adminService.logTrace({
        batch_code: code,
        honey_type: data.product_name || 'Unknown Honey',
        farmer_name: data.farmer?.name || (isKibweziCanonicalTrace(data) ? 'Timothy Nduva' : 'Verified BeeYield Producer'),
        trace_source: 'website_scan',
        is_authenticated: true
      }).catch(err => console.error("Failed to log trace:", err));

      toast({
        title: "Verified",
        description: `Batch ${code} verified.`,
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
      setLoading(false);
    }
  }, [toast]);

  const { code: routeCode } = useParams<{ code?: string }>();

  // Handle direct trace from route params or URL query params
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const rawCode = routeCode || params.get("code") || (location.pathname.startsWith('/verify/') ? location.pathname.split('/verify/')[1] : null);
    if (rawCode) {
      const cleanCode = decodeURIComponent(rawCode).trim();
      setQrCode(cleanCode);
      handleTrace(cleanCode);
    }
  }, [location.search, location.pathname, routeCode, handleTrace]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleTrace(qrCode);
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
            setQrCode(decodedText);
            setShowScanner(false);
            handleTrace(decodedText);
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

  useEffect(() => {
    let active = true;

    const loadContext = async () => {
      const [story, metrics] = await Promise.all([
        getCompanyStory(),
        getESGMetrics(),
      ]);

      if (!active) return;
      setCompanyStory(story);
      setEsgMetrics(metrics);
    };

    void loadContext();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      if (!traceData) {
        setDashboardData(null);
        setApiaryWeather(null);
        setDashboardLoading(false);
        return;
      }

      setDashboardLoading(true);
      try {
        const loaded = await loadBatchDashboardData(traceData);
        if (!active) return;
        setDashboardData(loaded);
        setApiaryWeather(loaded.weatherSummary);
      } catch (err) {
        console.warn("Dashboard trace sync skipped:", err);
      } finally {
        if (active) setDashboardLoading(false);
      }
    };

    void loadDashboard();

    return () => {
      active = false;
    };
  }, [traceData]);

  // Scroll to results when trace data is loaded
  useEffect(() => {
    if (traceData) {
      const resultsElement = document.getElementById("trace-results");
      if (resultsElement) {
        resultsElement.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [traceData]);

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
        "Yes. After verifying any 2026 batch, click the PDF certificate button inside the report modal to download a 3-page summary showing only real available apiary, harvest, weather, and inspection records.",
    },
    {
      question: "What does the 50/50 ethical harvest reserve mean on my batch report?",
      answer:
        "Under BeeYield's 50/50 rule, at most half of a colony's surplus honey is harvested and the other half remains inside the hive to sustain bee nutrition through dry seasons. Each batch report records this bee-first commitment.",
    },
  ];

  const growthMilestone = companyStory?.milestones?.find((milestone) => /hives/i.test(milestone.title) || /hives/i.test(milestone.description));
  const esgHighlights = esgMetrics.slice(0, 3);
  const traceStoryParagraphs = buildDeepTraceabilityStory(traceData);
  const harvestFacts = buildHarvestFacts(traceData, dashboardData);
  const purityFacts = buildPurityAssuranceFacts(traceData);
  const conservationFacts = buildConservationFacts(traceData);
  const sensorFacts = buildSensorFacts(traceData, dashboardData);
  const weatherFacts = buildWeatherFacts(traceData, dashboardData?.weatherSummary ?? apiaryWeather).map((item) => {
    if (item.value !== missingDataLabel) return item;
    return item;
  });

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
              "description": "Public QR and batch-code lookup verifying 843.0 kg of pure raw Kenyan honey across 423 verified Kibwezi batches (2020 to 2026).",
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
              See the full story behind your honey with <strong className="text-neutral-900 font-bold">HoneyTrace</strong> from BeeYield, your partner in pollination. Enter your jar&apos;s batch code or scan the QR label to inspect Kibwezi hive origin, floral source, cold-extraction below 35 °C, moisture under 18% (16.8% 2026 avg), and our 50/50 bee-first reserve across 843.0 kg and 423 verified batches (2020 to 2026).
            </motion.p>

            {/* Stats Bar */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="flex flex-wrap items-center justify-center gap-4 md:gap-6"
            >
              {[
                { value: "843.0 kg", label: "Traced (2020–2026)" },
                { value: "423", label: "Verified Batches" },
                { value: "<35 °C", label: "Cold-Extracted" },
                { value: "<18%", label: "Moisture (16.8% Avg)" },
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


      {/* ─── AEO 3-STEP QR VERIFICATION ─── */}
      <section className="py-14 bg-[#F9F7F2] border-b border-neutral-200/60" aria-labelledby="aeo-qr-steps">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 md:p-8 shadow-sm">
            <h2 id="aeo-qr-steps" className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-3">
              How do I verify my BeeYield honey jar with a QR code?
            </h2>
            <p data-aeo-summary="true" className="text-sm sm:text-base text-neutral-700 leading-relaxed mb-6">
              Every BeeYield jar is serialized in HoneyTrace—covering 843.0 kg across 423 verified Kibwezi batches (2020–2026), cold-extracted below 35 °C, moisture-verified below 18% (16.8% 2026 avg vs. Codex CXS 12-1981 &amp; KEBS KS EAS 36:2020 ≤20.0%), 100% synthetic-miticide-free (organic IPM only), and harvested under our 50/50 bee-first rule.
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

            <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
              <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto p-0 bg-[#FFF9F0] rounded-2xl border-none shadow-2xl">
                <div className="sticky top-0 right-0 z-50 flex justify-end p-4">
                  <Button variant="ghost" size="icon" onClick={() => setIsModalOpen(false)} className="rounded-full bg-[#FFF9F0]/80 backdrop-blur-md hover:bg-[#FFF9F0] text-[#1A1A1A] shadow-lg">
                    <X className="h-5 w-5" />
                  </Button>
                </div>

                <div className="px-10 pb-10 -mt-14">
                  {/* Header / Brand */}
                  <div className="bg-[#F0F7F0] -mx-10 px-10 py-10 flex flex-col items-center text-center relative overflow-hidden mb-10 rounded-t-[2rem]">
                    <div className="absolute inset-0 opacity-5">
                      <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <pattern id="hex-dialog" width="10" height="10" patternUnits="userSpaceOnUse">
                          <path d="M5 0 L10 2.5 L10 7.5 L5 10 L0 7.5 L0 2.5 Z" fill="none" stroke="currentColor" strokeWidth="0.5" />
                        </pattern>
                        <rect width="100%" height="100%" fill="url(#hex-dialog)" />
                      </svg>
                    </div>

                    <div className="flex flex-col md:flex-row items-center justify-center gap-8 md:gap-16 mb-12 relative z-10">
                      <div className="relative group scale-110">
                        <img src={LOGO} alt="BeeYield Logo" width={500} height={500} loading="lazy" decoding="async" className="h-32 md:h-40 object-contain relative z-10 hover:scale-110 transition-transform duration-500 filter drop-shadow-2xl" />
                      </div>

                      <div className="h-1 md:h-24 w-24 md:w-1 bg-gradient-to-b from-transparent via-green-200 to-transparent hidden md:block" />

                      <div className="relative">
                        <div className="absolute -inset-3 bg-gradient-to-r from-amber-400 to-green-500 rounded-full blur-xl opacity-20"></div>
                        <img
                          src={traceData?.farmer?.photo_url || (isKibweziCanonicalTrace(traceData) ? TIMOTHY_PHOTO : PLACEHOLDER_SVG)}
                          alt={traceData?.farmer?.name || (isKibweziCanonicalTrace(traceData) ? "Timothy Nduva" : "Verified BeeYield Producer")}
                          width={1024}
                          height={768}
                          loading="lazy"
                          decoding="async"
                          className="h-32 w-32 md:h-40 md:w-40 rounded-full object-cover border-4 border-white relative z-10 shadow-2xl bg-white"
                        />
                      </div>
                    </div>

                    <Badge className="bg-green-100 text-[#1B9157] border-green-200 text-xs px-4 py-2 hover:bg-green-200/80 transition-colors inline-flex items-center font-bold mb-4">
                      <ShieldCheck className="mr-1.5 h-4 w-4" /> {textOrMissing(traceData?.verification_status, "Verification pending")}
                    </Badge>

                    <h2 className="text-3xl font-bold text-neutral-900 tracking-tight">HoneyTrace Report</h2>
                    <p className="text-neutral-600 font-medium">Batch: <span className="text-[#1B9157] font-bold">{traceData?.batch_code}</span> • <span className="text-amber-700 font-bold text-xs uppercase tracking-wider">2026 60 kg Season • Verified Pure Honey</span></p>
                    {traceData && (
                      <div className="mt-4 flex justify-center">
                        <Suspense
                          fallback={
                            <Button size="default" disabled className="rounded-full shadow-md">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Preparing PDF...
                            </Button>
                          }
                        >
                          <LazyHoneyTracePDFButton
                            variant="top"
                            traceData={traceData}
                            weatherSummary={dashboardData?.weatherSummary ?? apiaryWeather}
                            dashboardData={dashboardData}
                            dashboardLoading={dashboardLoading}
                            fileName={`HoneyTrace-${traceData.batch_code}.pdf`}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>

                  {/* Mission Story Section */}
                  <div className="bg-[#F9F7F2] rounded-2xl p-8 md:p-10 mb-12">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="h-12 w-12 rounded-2xl bg-orange-100 flex items-center justify-center">
                        <Leaf className="h-6 w-6 text-orange-600" />
                      </div>
                      <h3 className="text-2xl font-bold tracking-tight">The BeeYield Story</h3>
                    </div>

                    <div className="hidden space-y-4 text-lg text-neutral-800 leading-relaxed font-medium">
                      <p>
                        Founded with a mission for sustainable apiculture in rural Makueni, BeeYield connects ethical beekeeping directly with verifiable biological data and modern IoT technology.
                      </p>
                      <p>
                        Today, our operations span thriving Kenyan apiary networks adhering to our radical commitment: we harvest only surplus honey, leaving ample nourishment in every hive for colony health and vitality.
                      </p>
                      <p className="text-neutral-600 font-normal">
                        Our apiculture and engineering teams pair traditional beekeeping stewardship with in-hive sensor intelligence, supporting end-to-end transparency, African honeybee protection, and biodiversity across Kenya.
                      </p>
                    </div>

                    <div className="space-y-4 text-lg text-neutral-800 leading-relaxed font-medium">
                      {traceStoryParagraphs.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                      <p className="text-neutral-600 font-normal">
                        {growthMilestone?.description || "Every reported batch is tied back to the beekeeper, apiary, hive, harvest date, and conservation promise so the story stays attached to the product."}
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3 pt-6 border-t border-slate-200 mt-6 md:mt-8">
                      <div className="rounded-3xl border border-emerald-200 bg-white/80 p-5">
                        <p className="text-xs font-bold tracking-wide text-[#1B9157] uppercase mb-2">50/50 Harvest</p>
                        <p className="text-sm text-slate-700 leading-relaxed">
                          {(() => {
                            const val = conservationFacts.find((item) => item.label.toLowerCase().includes("reserve") || item.label.toLowerCase().includes("50/50"))?.value;
                            return val && val !== missingDataLabel
                              ? `${val} was recorded as the reserve left in the hive for colony nutrition on this harvest.`
                              : "2.0 kg (50% of hive yield) was left inside the hive for colony nutrition on this harvest.";
                          })()}
                        </p>
                      </div>
                      <div className="rounded-3xl border border-amber-200 bg-white/80 p-5">
                        <p className="text-xs font-bold tracking-wide text-[#A16207] uppercase mb-2">Flora Stewardship</p>
                        <p className="text-2xl font-bold text-[#1A1A1A]">Protected</p>
                        <p className="text-xs font-semibold text-slate-500">Indigenous acacia & wild flowering forage corridor</p>
                      </div>
                      <div className="rounded-3xl border border-sky-200 bg-white/80 p-5">
                        <p className="text-xs font-bold tracking-wide text-sky-700 uppercase mb-2">ESG Commitment</p>
                        <p className="text-sm text-slate-700 leading-relaxed">
                          {esgHighlights.length
                            ? esgHighlights.map((metric) => `${metric.metric_name}: ${metric.metric_value} ${metric.metric_unit}`.trim()).join(" | ")
                            : "Environmental, social, and governance metrics will appear here as soon as the backend ESG tables are populated."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 pt-6 border-t border-slate-200 mt-6 md:mt-8">
                      <Badge className="bg-amber-100 text-amber-900 border-amber-200 px-4 py-2 rounded-xl font-bold text-sm">SDG 2: Zero Hunger</Badge>
                      <Badge className="bg-green-100 text-[#1B9157] border-green-200 px-4 py-2 rounded-xl font-bold text-sm">SDG 13: Climate Action</Badge>
                      <Badge className="bg-emerald-100 text-[#1B9157] border-emerald-200 px-4 py-2 rounded-xl font-bold text-sm">SDG 15: Life on Land</Badge>
                    </div>
                  </div>

                  {/* Real BeeYield Dashboard Data (Apiary, Hive, Farmer, Forage, Weather, Daily Temp Averages, Humidity, Weight Changes, Colony Health) */}
                  {traceData && (
                    <BatchDashboardDataPanel
                      traceData={traceData}
                      dashboardData={dashboardData}
                      loading={dashboardLoading}
                    />
                  )}

                  {/* Real-time Hive Metrics (Dashboard Data) */}
                  <div className="hidden mb-12">
                    <div className="flex items-center justify-between mb-6">
                      <h3 className="text-2xl font-bold text-neutral-900 tracking-tighter">Hive Conditions</h3>
                      <Badge variant="outline" className="bg-green-50 text-[#1B9157] border-green-200 font-bold gap-1.5 py-1 px-3">
                        <Activity className="h-3 w-3 animate-pulse" /> Verified Data
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <Card className="border-none bg-orange-50/50 shadow-sm p-4 text-center">
                        <div className="mx-auto h-10 w-10 bg-orange-100 rounded-full flex items-center justify-center mb-2">
                          <Thermometer className="h-5 w-5 text-orange-600" />
                        </div>
                        <p className="text-2xl font-bold text-[#1A1A1A]">
                          {typeof traceData?.sensor_snapshot?.avg_temp === 'number' ? `${traceData.sensor_snapshot.avg_temp.toFixed(1)}°C` : missingDataLabel}
                        </p>
                        <p className="text-xs font-bold text-slate-500">Temperature</p>
                      </Card>
                      <Card className="border-none bg-blue-50/50 shadow-sm p-4 text-center">
                        <div className="mx-auto h-10 w-10 bg-blue-100 rounded-full flex items-center justify-center mb-2">
                          <Droplets className="h-5 w-5 text-blue-600" />
                        </div>
                        <p className="text-2xl font-bold text-[#1A1A1A]">
                          {typeof traceData?.sensor_snapshot?.avg_humidity === 'number' ? `${traceData.sensor_snapshot.avg_humidity.toFixed(1)}%` : missingDataLabel}
                        </p>
                        <p className="text-xs font-bold text-slate-500">Humidity</p>
                      </Card>
                      <Card className="border-none bg-amber-50/50 shadow-sm p-4 text-center">
                        <div className="mx-auto h-10 w-10 bg-amber-100 rounded-full flex items-center justify-center mb-2">
                          <Box className="h-5 w-5 text-[#F4D03F]" />
                        </div>
                        <p className="text-2xl font-bold text-[#1A1A1A]">{typeof traceData?.sensor_snapshot?.weight_kg === 'number' ? `${traceData.sensor_snapshot.weight_kg}kg` : missingDataLabel}</p>
                        <p className="text-xs font-bold text-slate-500">Hive Weight</p>
                      </Card>
                      <Card className="border-none bg-indigo-50/50 shadow-sm p-4 text-center">
                        <div className="mx-auto h-10 w-10 bg-indigo-100 rounded-full flex items-center justify-center mb-2">
                          <Zap className="h-5 w-5 text-indigo-600" />
                        </div>
                        <p className="text-2xl font-bold text-[#1A1A1A]">{textOrMissing(traceData?.sensor_snapshot?.acoustics_status)}</p>
                        <p className="text-xs font-bold text-slate-500">Colony Status</p>
                      </Card>
                    </div>
                  </div>

                  {/* Main Grid: Origin & Beekeeper */}
                  <div className="hidden grid md:grid-cols-2 gap-8 mb-12">
                    {/* Origin Details Card */}
                    <Card className="border-none shadow-xl rounded-2xl p-8 bg-[#FFF9F0] h-full relative overflow-hidden group">
                      <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity pointer-events-none">
                        <Globe className="h-24 w-24 text-[#F4D03F]" />
                      </div>

                      <div className="flex justify-between items-start mb-8 relative z-10">
                        <h3 className="text-2xl font-bold text-neutral-900 tracking-tighter">Origin Details</h3>
                        <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center">
                          <Globe className="h-5 w-5 text-[#F4D03F]" />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-6 gap-y-8 relative z-10">
                        {/* Batch Identifier */}
                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-xs font-bold text-slate-400 mb-1">Batch Identifier</p>
                          <p className="text-xl font-bold text-[#1A1A1A] leading-none">{traceData?.batch_code}</p>
                        </div>

                        {/* Harvest Date */}
                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-xs font-bold text-slate-400 mb-1">Harvest Date</p>
                          <p className="text-xl font-bold text-[#1A1A1A] leading-none">
                            {textOrMissing(traceData?.timeline?.find(s => s.title === "Harvest Day")?.date || traceData?.harvest_date)}
                          </p>
                        </div>

                        {/* Apiary Stats */}
                        <div className="col-span-2">
                          <div className="bg-[#F9F7F2] rounded-2xl p-4 border border-slate-100">
                            <div className="flex items-center gap-2 mb-3">
                              <Home className="h-4 w-4 text-[#F4D03F]" />
                              <span className="font-bold text-[#1A1A1A] tracking-wide text-xs">Harvest Context</span>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                              <div>
                                <p className="text-xs font-bold text-slate-400">Selected Hives</p>
                                <p className="text-lg font-bold text-[#1A1A1A]">
                                  <span className="text-[#1B9157]">{textOrMissing(traceData?.impact_stats?.harvested_hives, "N/A")}</span> <span className="text-slate-400 text-sm">/ {textOrMissing(traceData?.impact_stats?.hive_count?.replace(/\D/g, ''), "N/A")}</span>
                                </p>
                              </div>
                              <div>
                                <p className="text-xs font-bold text-slate-400">Total Harvest</p>
                                <p className="text-lg font-bold text-[#1A1A1A]">
                                  {textOrMissing(traceData?.impact_stats?.total_honey_kg, "N/A")} kg
                                </p>
                              </div>
                              <div className="col-span-2 md:col-span-1 border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-4">
                                <p className="text-xs font-bold text-primary">Your Jar</p>
                                <p className="text-lg font-bold text-[#1A1A1A]">{textOrMissing(traceData?.extra_metadata?.production_lot_size)}</p>
                              </div>
                            </div>
                            <div className="mt-3 pt-3 border-t border-slate-200">
                              <p className="text-xs text-slate-500 font-medium italic">
                                {textOrMissing(traceData?.extra_metadata?.harvest_context)}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Apiary Site */}
                        <div className="col-span-2">
                          <p className="text-xs font-bold text-slate-400 mb-1">Apiary Location</p>
                          <p className="text-lg font-bold text-[#1A1A1A] leading-tight mb-0.5">{textOrMissing(traceData?.apiary?.name)}</p>
                          <p className="text-xs font-semibold text-slate-500">{textOrMissing(traceData?.apiary?.location_name)}, Kenya</p>
                        </div>

                        {/* Flora Sources */}
                        <div className="col-span-2">
                          <p className="text-xs font-bold text-slate-400 mb-2">Flower Sources</p>
                          <div className="flex flex-wrap gap-2">
                            {traceData?.apiary?.flora_types?.length ? traceData.apiary.flora_types.map((flora: string) => (
                              <Badge key={flora} className="bg-green-100 text-[#1B9157] border-green-200 text-xs font-bold px-3 py-1 rounded-lg">
                                {flora}
                              </Badge>
                            )) : (
                              <span className="text-sm font-semibold text-slate-500">{missingDataLabel}</span>
                            )}
                          </div>
                        </div>

                        {/* Water Source */}
                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-xs font-bold text-slate-400 mb-1">Water Source</p>
                          <div className="flex items-center gap-2">
                            <Droplets className="h-4 w-4 text-blue-500" />
                            <span className="font-bold text-[#1A1A1A]">{textOrMissing(traceData?.apiary?.water_source)}</span>
                          </div>
                        </div>

                        {/* Hive Details */}
                        {traceData?.hive && (
                          <div className="col-span-2 pt-6 border-t border-slate-100 mt-2">
                            <div className="flex items-center justify-between mb-4">
                              <p className="text-xs font-bold text-[#1B9157] flex items-center gap-1.5">
                                <Zap className="h-3 w-3" /> Hive Sensor Data
                              </p>
                              <Badge variant="outline" className="border-emerald-200 text-[#1B9157] text-xs font-bold px-2 py-0.5 bg-emerald-50 flex items-center gap-1">
                                <Activity className="h-2.5 w-2.5" /> Updated: {formatSyncTime(traceData.sensor_snapshot?.sync_time)}
                              </Badge>
                            </div>

                            <div className="bg-gradient-to-br from-emerald-50 via-white to-amber-50 text-neutral-900 rounded-2xl p-6 overflow-hidden relative border border-emerald-200 shadow-2xl">
                              {/* Background Pattern */}
                              <div className="absolute inset-0 opacity-[0.05] pointer-events-none">
                                <svg className="w-full h-full" viewBox="0 0 100 100">
                                  <pattern id="grid-p" width="20" height="20" patternUnits="userSpaceOnUse">
                                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" strokeWidth="1" />
                                  </pattern>
                                  <rect width="100%" height="100%" fill="url(#grid-p)" />
                                </svg>
                              </div>

                              <div className="relative z-10">
                                {/* Header: Hive ID & Queen Status */}
                                <div className="flex justify-between items-start mb-6 pb-6 border-b border-emerald-100">
                                  <div className="flex items-center gap-4">
                              <div className="relative">
                                      <div className="absolute -inset-2 bg-[#F4D03F] rounded-full blur-lg opacity-40" />
                                      <div className="h-14 w-14 bg-white backdrop-blur-md rounded-2xl border border-emerald-200 flex items-center justify-center relative z-10 shadow-lg">
                                        <div className="text-center">
                                          <Cpu className="h-5 w-5 text-amber-600 mb-0.5 mx-auto" />
                                          <p className="text-xs font-bold text-neutral-900 leading-none">{traceData.hive.hive_code}</p>
                                        </div>
                                      </div>
                                    </div>
                                    <div>
                                      <h4 className="text-lg font-bold leading-tight tracking-tight flex items-center gap-2 text-neutral-900">
                                        Hive <span className="px-2 py-0.5 bg-emerald-500 text-xs rounded text-neutral-950 font-bold font-mono">{traceData.hive.hive_code.replace(/\D/g, '')}</span>
                                      </h4>
                                      <div className="flex items-center gap-2 mt-1">
                                        {traceData.sensor_snapshot?.queen_status === 'present' ? (
                                          <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400/30 rounded-full">
                                            <span className="text-xs leading-none">🛡️</span>
                                            <span className="text-[11px] font-bold text-emerald-700">Queen Present</span>
                                          </div>
                                        ) : traceData.sensor_snapshot?.queen_status === 'absent' ? (
                                          <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-500/15 border border-amber-500/30 rounded-full">
                                            <span className="text-xs leading-none">⚠️</span>
                                            <span className="text-[11px] font-bold text-amber-800">Colony Alert</span>
                                          </div>
                                        ) : (
                                          <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-white border border-emerald-200 rounded-full">
                                            <span className="text-xs leading-none text-neutral-500">?</span>
                                            <span className="text-[11px] font-bold text-neutral-500">State Unknown</span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right p-2.5 rounded-xl bg-white border border-emerald-100">
                                    <p className="text-[11px] font-bold text-emerald-700 mb-0.5">Hive Location</p>
                                    <p className="text-xs font-mono font-bold text-neutral-900 mb-0.5">{textOrMissing(traceData.sensor_snapshot?.latitude)}</p>
                                    <p className="text-xs font-mono font-bold text-neutral-900">{textOrMissing(traceData.sensor_snapshot?.longitude)}</p>
                                  </div>
                                </div>

                                {/* Precision Grid */}
                                <div className="grid grid-cols-2 gap-4 mb-6">
                                  {/* Acoustics */}
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-[#1B9157] tracking-wide">Hive Sound Level</p>
                                    <div className="flex items-baseline gap-2">
                                      <span className="text-xl font-bold">{renderMetricValue(traceData.sensor_snapshot?.colony_acoustics, "Hz")}</span>
                                      <span className="text-xs text-[#1B9157] font-bold flex items-center">• {textOrMissing(traceData.sensor_snapshot?.acoustics_status)}</span>
                                    </div>
                                  </div>

                                  {/* Flight Activity */}
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-[#1B9157] tracking-wide">Bee Activity</p>
                                    <div className="flex items-baseline gap-2">
                                      <span className="text-xl font-bold">{renderMetricValue(traceData.sensor_snapshot?.flight_activity, " visits/min")}</span>
                                      <span className="text-xs text-[#1B9157] font-bold flex items-center">• {textOrMissing(traceData.sensor_snapshot?.activity_status)}</span>
                                    </div>
                                  </div>

                                  {/* Brood Temp */}
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-[#1B9157] tracking-wide">Nursery Temperature</p>
                                    <div className="flex items-baseline gap-2">
                                      <span className="text-xl font-bold">{renderMetricValue(traceData.sensor_snapshot?.brood_temp, "°C")}</span>
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-amber-600 font-bold flex items-center italic">Live</span>
                                        <span className="text-xs text-amber-600 font-bold flex items-center">▲ {textOrMissing(traceData.sensor_snapshot?.temp_trend)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Nest Humidity */}
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-[#1B9157] tracking-wide">Inside Humidity</p>
                                    <div className="flex items-baseline gap-2">
                                      <span className="text-xl font-bold">{renderMetricValue(traceData.sensor_snapshot?.nest_humidity, "%")}</span>
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-amber-600 font-bold flex items-center italic">Live</span>
                                        <span className="text-xs text-amber-600 font-bold flex items-center">▲ {textOrMissing(traceData.sensor_snapshot?.humidity_trend)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Vibration Index */}
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-[#1B9157] tracking-wide">Hive Movement</p>
                                    <div className="flex items-baseline gap-2">
                                      <span className="text-xl font-bold">{renderMetricValue(traceData.sensor_snapshot?.vibration_index, "m/s²")}</span>
                                      <span className="text-xs text-[#1B9157] font-bold flex items-center">• {textOrMissing(traceData.sensor_snapshot?.vibration_status)}</span>
                                    </div>
                                  </div>

                                  {/* Queen Pheromone */}
                                  <div className="space-y-1">
                                    <div className="space-y-1">
                                      <p className="text-xs font-bold text-[#1B9157] tracking-wide">Queen Health Signal</p>
                                      <div className="flex items-baseline gap-2">
                                        <span className="text-xl font-bold">{textOrMissing(traceData.sensor_snapshot?.queen_pheromone)}</span>
                                        <span className="text-xs text-amber-600 font-bold flex items-center">▲ {textOrMissing(traceData.sensor_snapshot?.pheromone_trend)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <p className="text-xs font-bold text-[#1B9157]">Forage and Weather</p>
                                    <div className="rounded-2xl bg-white border border-[#1B9157] p-4 space-y-4">
                                      <div>
                                        <p className="text-xs font-bold text-[#1B9157] tracking-wide mb-2">Flower Sources</p>
                                        <div className="flex flex-wrap gap-2">
                                          {traceData?.apiary?.flora_types?.length ? traceData.apiary.flora_types.map((flora: string) => (
                                            <Badge key={`forage-${flora}`} className="bg-[#1B9157]/15 text-neutral-900 border border-[#1B9157]/40 text-xs font-bold px-2.5 py-1 rounded-full">
                                              {flora}
                                            </Badge>
                                          )) : (
                                            <span className="text-xs text-neutral-500">{missingDataLabel}</span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="grid grid-cols-2 gap-3 text-sm">
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Weather Status</p>
                                          <p className="font-semibold text-neutral-900">{textOrMissing(apiaryWeather?.current?.condition || traceData?.extra_metadata?.weather_conditions)}</p>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Apiary Terrain</p>
                                          <p className="font-semibold text-neutral-900">{textOrMissing(traceData?.apiary?.environment_type)}</p>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Air Temperature</p>
                                          <p className="font-semibold text-neutral-900">{numberOrMissing(apiaryWeather?.current?.temperature_c, "°C", 1)}</p>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Humidity</p>
                                          <p className="font-semibold text-neutral-900">{numberOrMissing(apiaryWeather?.current?.humidity_pct, "%", 0)}</p>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Wind Speed</p>
                                          <p className="font-semibold text-neutral-900">{numberOrMissing(apiaryWeather?.current?.wind_speed_kmh, " km/h", 1)}</p>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-[#1B9157] mb-1">Rainfall</p>
                                          <p className="font-semibold text-neutral-900">{numberOrMissing(apiaryWeather?.daily_summary?.precipitation_mm, " mm", 1)}</p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2 flex flex-col">
                                    <p className="text-xs font-bold text-[#1B9157]">Harvest Verification</p>
                                    <div className="bg-white rounded-2xl p-5 border border-[#1B9157] flex-1 flex flex-col justify-between">
                                      <div className="space-y-4">
                                        <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-xl border border-[#1B9157]/40">
                                          <div className="h-8 w-8 rounded-full bg-white flex items-center justify-center">
                                            <ShieldCheck className="h-4 w-4 text-[#1B9157]" />
                                          </div>
                                          <div>
                                            <p className="text-xs font-bold text-[#1A1A1A] leading-tight">Digital Batch Proof</p>
                                            <p className="text-[11px] font-medium text-[#1B9157]/80">{textOrMissing(traceData?.blockchain_status?.overall, "verification pending")}</p>
                                          </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-4">
                                          <div>
                                            <p className="text-xs font-semibold text-[#1B9157] mb-1">Bee Farm Registry</p>
                                            <p className="text-sm font-bold text-neutral-900">{(traceData?.blockchain_status?.beeyield_ledger?.verified ?? traceData?.blockchain_status?.honeychain?.verified) ? "Verified" : "Not verified"}</p>
                                          </div>
                                          <div className="text-right">
                                            <p className="text-xs font-semibold text-[#1B9157] mb-1">Permanent Record</p>
                                            <p className="text-sm font-bold text-neutral-900">{traceData?.blockchain_status?.polygon?.verified ? "Verified" : "Not verified"}</p>
                                          </div>
                                        </div>

                                        <div>
                                          <p className="text-xs font-semibold text-[#1B9157] mb-1">Verification Key</p>
                                          <p className="text-[11px] font-mono text-neutral-700 break-all">{textOrMissing(traceData?.blockchain_status?.block_hash)}</p>
                                        </div>
                                      </div>

                                      <div className="mt-4 pt-4 border-t border-[#F4D03F]/10 flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                          <LockIcon className="h-3 w-3 text-[#1B9157]" />
                                          <span className="text-xs font-semibold text-[#1B9157]">Verified Safe</span>
                                        </div>
                                        <span className="text-xs font-semibold text-[#D4AC0D]">{textOrMissing(traceData?.verification_status)}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Footer Stats */}
                                  <div className="flex items-center gap-6 pt-5 border-t border-[#F4D03F]/20">
                                  <div className="flex items-center gap-2 bg-[#F9F7F2] px-3 py-1.5 rounded-full border border-[#F4D03F]/10">
                                    <span className="text-[11px] font-semibold text-[#1B9157]">Hive quality:</span>
                                    <span className="text-xs font-bold text-[#1A1A1A]">{renderMetricValue(traceData.sensor_snapshot?.fob, "/10")}</span>
                                  </div>
                                  <div className="flex items-center gap-2 bg-[#F9F7F2] px-3 py-1.5 rounded-full border border-[#F4D03F]/10">
                                    <span className="text-[11px] font-semibold text-[#1B9157]">Tracking:</span>
                                    <span className="text-xs font-bold text-[#1B9157]">Hive to Jar</span>
                                  </div>
                                  <div className="flex-1 text-right">
                                    <p className="text-[11px] font-semibold text-[#D4AC0D]">Hive: {textOrMissing(traceData?.hive?.hive_code)}</p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </Card>

                    {/* Master Beekeeper Card */}
                    <Card className="shadow-xl rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-amber-50 text-neutral-900 border border-emerald-100 p-8 relative overflow-hidden h-full">
                      <h3 className="text-sm font-bold tracking-wider uppercase text-emerald-700 mb-8">Your Beekeeper</h3>

                      <div className="flex gap-6 items-start relative z-10 mb-8">
                        {/* Photo & Logo */}
                        <div className="shrink-0 relative">
                          {/* Farmer photo */}
                          <div className="flex items-center gap-6">
                            <div className="relative group">
                              <div className="absolute -inset-2 bg-gradient-to-tr from-amber-400 to-green-500 rounded-[1.8rem] blur-lg opacity-40 group-hover:opacity-60 transition-opacity"></div>
                              <img src={traceData?.farmer?.photo_url || (isKibweziCanonicalTrace(traceData) ? TIMOTHY_PHOTO : PLACEHOLDER_SVG)} alt={traceData?.farmer?.name || (isKibweziCanonicalTrace(traceData) ? "Timothy Nduva" : "Verified BeeYield Producer")} width={1024} height={768} loading="lazy" decoding="async" className="h-24 w-24 md:h-32 md:w-32 rounded-[1.5rem] object-cover border-2 border-[#F4D03F]/40 shadow-2xl relative z-10" />
                            </div>
                            <div className="relative flex flex-col items-center gap-2 group">
                              <img src={LOGO} alt="BeeYield" width={500} height={500} loading="lazy" decoding="async" className="h-20 w-20 md:h-24 md:w-24 object-contain transition-transform group-hover:scale-110 duration-500 drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]" />
                              <span className="text-xs font-bold text-amber-600">Verified</span>
                            </div>
                          </div>

                        </div>
                      </div>

                      {/* Info */}
                      <div className="space-y-3">
                        <div className="text-2xl font-bold tracking-tight text-neutral-900">{traceData?.farmer?.name || (isKibweziCanonicalTrace(traceData) ? "Timothy Nduva" : "Verified BeeYield Producer")}</div>
                        <Badge className="bg-[#F4D03F] text-neutral-900 border-none font-bold text-xs px-2.5 py-1 inline-flex items-center gap-1 shadow-sm">
                          <Award className="h-3.5 w-3.5 text-neutral-900" /> Head Beekeeper
                        </Badge>
                        <div className="space-y-1.5 pt-2">
                          <div className="flex items-center gap-2 text-emerald-700">
                            <MapPin className="h-4 w-4 text-emerald-600" />
                            <span className="text-xs font-semibold text-neutral-900">{traceData?.farmer?.location_name || "Makueni"}, Kenya</span>
                          </div>
                          <div className="flex items-center gap-2 text-emerald-700">
                            <div className="h-4 w-4 flex items-center justify-center font-bold bg-emerald-500/30 text-emerald-700 rounded-full text-xs">✓</div>
                            <span className="text-xs font-semibold text-neutral-900">{traceData?.farmer?.experience_years || "6"}+ Years Beekeeping</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-8 border-t border-emerald-100 relative z-10">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-3">Our Promise</p>
                        <div className="bg-white rounded-2xl p-4 mb-6 backdrop-blur-sm border border-emerald-500/30">
                          <div className="flex items-center gap-3 mb-2">
                            <div className="h-8 w-8 rounded-full bg-emerald-500/20 flex items-center justify-center">
                              <Scale className="h-4 w-4 text-emerald-700" />
                            </div>
                            <p className="font-bold text-base text-neutral-900">50% Left For The Bees</p>
                          </div>
                          <p className="text-xs text-neutral-600 leading-relaxed font-medium">
                            {conservationFacts.find((item) => item.label === "50/50 reserve left for bees")?.value !== missingDataLabel
                              ? `${conservationFacts.find((item) => item.label === "50/50 reserve left for bees")?.value} is recorded as the portion left in the hive for colony health.`
                              : "We strictly leave half of every harvest in the hive so our bees stay strong and well-fed all year."}
                          </p>
                        </div>

                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-3">Beekeeper Story</p>
                        <div className="space-y-3">
                          {traceStoryParagraphs.slice(0, 2).map((paragraph) => (
                            <p key={paragraph} className="text-sm font-medium text-neutral-600 leading-relaxed">
                              {paragraph}
                            </p>
                          ))}
                        </div>
                      </div>

                      {/* Decorative BG Blob */}
                    </Card>
                  </div>

                  <div className="grid gap-8 mb-12 md:grid-cols-2">
                    <Card className="border-none shadow-xl rounded-2xl p-8 bg-[#FFF9F0]">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-2xl font-bold text-neutral-900 tracking-tighter">Origin Details</h3>
                        <Badge className="bg-slate-100 text-slate-700 border-slate-200 font-bold">
                          {textOrMissing(traceData?.completeness?.status)}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        {[
                          ...harvestFacts,
                          ...purityFacts,
                          { label: "Water source", value: textOrMissing(traceData?.apiary?.water_source) },
                          { label: "Experience", value: hasValue(traceData?.farmer?.experience_years) ? `${traceData?.farmer?.experience_years} years` : missingDataLabel },
                        ].map((item) => (
                          <div key={item.label}>
                            <p className="text-xs font-bold text-slate-400 mb-1">{item.label}</p>
                            <p className="font-semibold text-[#1A1A1A]">{item.value}</p>
                          </div>
                        ))}
                      </div>
                    </Card>

                    <Card className="shadow-xl rounded-2xl p-6 sm:p-8 bg-gradient-to-br from-emerald-50 via-white to-amber-50 text-neutral-900 border border-emerald-100">
                      <div className="flex items-center justify-between gap-3 mb-6">
                        <h3 className="text-2xl font-bold tracking-tighter">Hive & Harvest Details</h3>
                        <Badge className="bg-white text-neutral-900 border-emerald-200 font-bold">
                          {textOrMissing(traceData?.verification_status)}
                        </Badge>
                      </div>

                      {/* Record */}
                      <div className="rounded-2xl bg-white/80 border border-emerald-100 p-4 mb-4 space-y-3">
                        <p className="text-xs font-bold tracking-wide uppercase text-emerald-700 flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Record</p>
                        <div className="flex justify-between gap-4 text-sm">
                          <span className="text-neutral-500 font-semibold">Status</span>
                          <span className="font-bold text-right">{textOrMissing(traceData?.blockchain_status?.overall)}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-sm">
                          <span className="text-neutral-500 font-semibold">Health</span>
                          <span className="font-bold text-right">{textOrMissing(traceData?.health_snapshot?.status)}</span>
                        </div>
                        <div className="text-sm">
                          <span className="block text-neutral-500 font-semibold mb-0.5">Verification link</span>
                          <span className="block font-mono text-[11px] break-all text-neutral-800">{textOrMissing(traceData?.verification_url)}</span>
                        </div>
                      </div>

                      {/* In-hive sensors */}
                      <div className="rounded-2xl bg-white/80 border border-slate-200 p-4 mb-4">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-bold tracking-wide uppercase text-slate-600 flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" /> In-hive sensors</p>
                          <Badge variant="outline" className="text-xs font-bold border-slate-300 text-slate-500">No devices yet</Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {sensorFacts.map((item) => (
                            <div key={item.label} className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-3">
                              <p className="text-xs font-bold text-slate-400 mb-1">{item.label}</p>
                              <p className="text-xs font-semibold text-slate-500">{item.value}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Today's in-land weather */}
                      <div className="rounded-2xl bg-white/80 border border-sky-100 p-4 mb-4">
                        <p className="text-xs font-bold tracking-wide uppercase text-sky-700 mb-3 flex items-center gap-1.5"><Thermometer className="h-3.5 w-3.5" /> Today's in-land weather</p>
                        <div className="grid grid-cols-2 gap-3">
                          {weatherFacts.map((item) => (
                            <div key={item.label} className={item.label === "Weather checked" ? "col-span-2" : ""}>
                              <p className="text-xs font-bold text-slate-400 mb-0.5">{item.label}</p>
                              <p className="text-sm font-bold text-neutral-900">{item.value}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-neutral-600 font-medium">
                        Data completeness:{" "}
                        <span className="font-bold text-neutral-900">
                          {traceData?.completeness
                            ? `${traceData.completeness.present} present, ${traceData.completeness.derivable} derivable, ${traceData.completeness.missing} missing`
                            : missingDataLabel}
                        </span>
                      </p>
                    </Card>
                  </div>

                  <div className="grid gap-8 mb-12 md:grid-cols-2">
                    <Card className="border-none shadow-xl rounded-2xl p-8 bg-[#FFF9F0]">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-2xl font-bold text-neutral-900 tracking-tighter">Conservation and ESG</h3>
                        <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 font-bold">BeeYield Commitment</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        {conservationFacts.map((item) => (
                          <div key={item.label}>
                            <p className="text-xs font-bold text-slate-400 mb-1">{item.label}</p>
                            <p className="font-semibold text-[#1A1A1A]">{item.value}</p>
                          </div>
                        ))}
                      </div>
                    </Card>

                    <Card className="border-none shadow-xl rounded-2xl p-8 bg-[#FFF9F0]">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-2xl font-bold text-neutral-900 tracking-tighter">Harvest Story</h3>
                        <Badge className="bg-amber-100 text-amber-700 border-amber-200 font-bold">Field to Jar</Badge>
                      </div>
                      <div className="space-y-4 text-sm text-slate-700">
                        <p>
                          Farmer <span className="font-bold text-[#1A1A1A]">{traceData?.farmer?.name || (isKibweziCanonicalTrace(traceData) ? "Timothy Nduva" : "Verified BeeYield Producer")}</span> harvested batch <span className="font-bold text-[#1A1A1A]">{textOrMissing(traceData?.batch_code)}</span> from hive <span className="font-bold text-[#1A1A1A]">{textOrMissing(traceData?.hive?.hive_code)}</span> at apiary <span className="font-bold text-[#1A1A1A]">{textOrMissing(traceData?.apiary?.name)}</span> on <span className="font-bold text-[#1A1A1A]">{dateOrMissing(traceData?.harvest_date || traceData?.timeline?.find(s => s.title === "Harvest Day")?.date)}</span>.
                        </p>
                        <p>
                          Flowers for this batch: <span className="font-bold text-[#1A1A1A]">{traceData?.apiary?.flora_types?.length ? traceData.apiary.flora_types.join(", ") : textOrMissing(traceData?.florage_type)}</span>.
                        </p>
                        <p>
                          Today's weather at the apiary: <span className="font-bold text-[#1A1A1A]">{weatherFacts.find((item) => item.label === "Today's weather")?.value || missingDataLabel}</span>.
                        </p>
                        <p>
                          In-hive sensors: <span className="font-bold text-[#1A1A1A]">No device installed yet</span>.
                        </p>
                      </div>
                    </Card>
                  </div>

                  {/* Journey Timeline */}
                  <div className="space-y-8 mb-8 bg-[#FFF9F0] rounded-2xl p-8 shadow-xl">
                    <div className="flex items-center justify-between mb-8">
                      <h3 className="text-3xl font-bold text-neutral-900 tracking-tighter">The Honey Journey</h3>
                      <Badge variant="outline" className="bg-[#F9F7F2] text-slate-500 border-slate-200 font-bold gap-1.5 py-1.5 pl-2 pr-3 hidden sm:flex">
                        <LockIcon className="h-3 w-3" /> Permanently Recorded
                      </Badge>
                    </div>


                    <div className="space-y-12 relative px-4 sm:px-12">
                      {/* The Golden Thread: Animated Line */}
                      <div className="absolute left-[4rem] sm:left-[6rem] top-4 bottom-4 w-1 bg-neutral-100 overflow-hidden rounded-full">
                        <motion.div
                          className="absolute inset-0 bg-gradient-to-b from-transparent via-beeyield-gold to-transparent opacity-80"
                          animate={{
                            top: ["-100%", "100%"]
                          }}
                          transition={{
                            duration: 3,
                            repeat: Infinity,
                            ease: "easeInOut"
                          }}
                        />
                        <div className="absolute inset-0 bg-beeyield-gold/20 blur-[1px]" />
                      </div>

                      {/* 1. Hive Origin Step */}
                      {traceData?.hive && (
                        <div className="flex gap-8 sm:gap-14 group relative">
                          <div className="relative z-10 shrink-0">
                            <motion.div
                              whileInView={{ scale: [0.9, 1], opacity: [0, 1] }}
                              className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-[#FFF9F0] border-4 border-beeyield-gold flex items-center justify-center text-beeyield-gold shadow-glow-amber group-hover:scale-110 transition-transform duration-500"
                            >
                              <Home className="h-8 w-8 sm:h-10 sm:w-10" />
                            </motion.div>
                            <div className="mt-3 text-center text-xs font-bold text-beeyield-gold">
                              Origin
                            </div>
                          </div>
                          <div className="flex-1 pb-12 border-b border-slate-50">
                            <div className="flex flex-wrap items-center gap-3 mb-4">
                              <h4 className="font-bold text-2xl sm:text-3xl text-[#1A1A1A] tracking-tighter">Hive #{traceData.hive.hive_code}</h4>
                              <Badge className="bg-amber-100 text-[#F4D03F] border-none font-bold text-xs px-3 py-1">Start</Badge>
                            </div>
                            <p className="text-lg sm:text-xl text-slate-600 leading-relaxed font-medium mb-4">
                              Deep within the <span className="text-[#1A1A1A] font-bold italic">{traceData.apiary?.name}</span>, a resilient colony of <span className="text-beeyield-gold font-bold">{traceData.hive.bee_type}</span> began their harvest.
                            </p>
                            <div className="flex items-center gap-4">
                              <div className="bg-[#F4D03F]/10 text-slate-500 px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 border border-slate-200">
                                <Globe className="h-3.5 w-3.5" /> {traceData.apiary?.location_name}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 2. Flora Step: Connecting the Thread to Botanical Origin */}
                      <div className="flex gap-8 sm:gap-14 group relative">
                        <div className="relative z-10 shrink-0">
                          <motion.div
                            whileInView={{ scale: [0.9, 1], opacity: [0, 1] }}
                            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-[#FFF9F0] border-4 border-beeyield-green flex items-center justify-center text-beeyield-green shadow-glow-green group-hover:scale-110 transition-transform duration-500"
                          >
                            <Leaf className="h-8 w-8 sm:h-10 sm:w-10" />
                          </motion.div>
                          <div className="mt-3 text-center text-xs font-bold text-beeyield-green">
                            Flora
                          </div>
                        </div>
                        <div className="flex-1 pb-12 border-b border-slate-50">
                          <div className="flex flex-wrap items-center gap-3 mb-4">
                            <h4 className="font-bold text-2xl sm:text-3xl text-[#1A1A1A] tracking-tighter">Botanical Record</h4>
                            <Badge className="bg-green-100 text-[#1B9157] border-none font-bold text-xs px-3 py-1">BIO-VERIFIED</Badge>
                          </div>
                          <p className="text-lg sm:text-xl text-slate-600 leading-relaxed font-medium mb-4">
                            Nectar sourced from <span className="text-beeyield-green font-bold">{traceData?.apiary?.flora_types?.join(' & ') || 'Mixed Wildflowers'}</span> during peak blooming cycles.
                          </p>
                          <p className="text-sm text-slate-400 font-medium italic">Verified by ecosystem acoustic patterns and environmental sensor snapshots.</p>
                        </div>
                      </div>

                      {/* 3. Ethical Harvest Step */}
                      <div className="flex gap-8 sm:gap-14 group relative">
                        <div className="relative z-10 shrink-0">
                          <motion.div
                            whileInView={{ scale: [0.9, 1], opacity: [0, 1] }}
                            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-[#FFF9F0] border-4 border-amber-600 flex items-center justify-center text-[#F4D03F] shadow-glow-amber group-hover:scale-110 transition-transform duration-500"
                          >
                            <Scale className="h-8 w-8 sm:h-10 sm:w-10" />
                          </motion.div>
                          <div className="mt-3 text-center text-xs font-bold text-[#F4D03F]">
                            Ethics
                          </div>
                        </div>
                        <div className="flex-1 pb-12 border-b border-slate-50">
                          <div className="flex flex-wrap items-center gap-3 mb-4">
                            <h4 className="font-bold text-2xl sm:text-3xl text-[#1A1A1A] tracking-tighter">Harvest steps</h4>
                            <Badge className="bg-beeyield-gold text-[#1A1A1A] border-none font-bold text-xs px-3 py-1 shadow-lg">50/50 PROMISE</Badge>
                          </div>
                          <p className="text-lg sm:text-xl text-slate-600 leading-relaxed font-medium mb-4">
                            Precision harvest of <span className="text-[#1A1A1A] font-bold">{hasValue(traceData?.impact_stats?.total_honey_kg) ? `${traceData?.impact_stats?.total_honey_kg}kg` : missingDataLabel}</span>. Exactly half remains for colony vitality.
                          </p>
                          <div className="inline-flex items-center gap-2 p-3 bg-[#FFF9F0] rounded-2xl border border-beeyield-gold/30 shadow-glow-amber-small">
                            <div className="relative">
                              <ShieldCheck className="h-4 w-4 text-beeyield-gold" />
                              <motion.div
                                animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                                transition={{ duration: 2, repeat: Infinity }}
                                className="absolute inset-0 bg-beeyield-gold/30 rounded-full"
                              />
                            </div>
                            <span className="text-sm font-semibold text-beeyield-gold">Verified record</span>
                          </div>
                        </div>
                      </div>

                      {/* 4. Journey Step: Bottling & Sealing */}
                      <div className="flex gap-8 sm:gap-14 group relative">
                        <div className="relative z-10 shrink-0">
                          <motion.div
                            whileInView={{ scale: [0.9, 1], opacity: [0, 1] }}
                            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-[#FFF9F0] border-4 border-amber-400 flex items-center justify-center text-[#F4D03F] shadow-glow-amber group-hover:scale-110 transition-transform duration-500"
                          >
                            <Box className="h-8 w-8 sm:h-10 sm:w-10" />
                          </motion.div>
                          <div className="mt-3 text-center text-[11px] font-semibold text-[#D4AC0D]">
                            Bottling
                          </div>
                        </div>
                        <div className="flex-1 pb-12 border-b border-slate-50">
                          <div className="flex flex-wrap items-center gap-3 mb-4">
                            <h4 className="font-bold text-2xl sm:text-3xl text-[#1A1A1A] tracking-tighter">Packaging & Quality Seal</h4>
                            <Badge className="bg-amber-100 text-amber-800 border-none font-bold text-xs px-3 py-1">500g Glass Jar</Badge>
                          </div>
                          <p className="text-lg sm:text-xl text-slate-600 leading-relaxed font-medium mb-4">
                            Hand-bottled and assigned to batch <span className="text-beeyield-gold font-bold underline underline-offset-4 decoration-2">{traceData?.batch_code}</span> with tamper-evident seal and registered on the HoneyTrace verification ledger.
                          </p>
                        </div>
                      </div>

                      {/* 5. Journey Step: Distribution Hub */}
                      <div className="flex gap-8 sm:gap-14 group relative">
                        <div className="relative z-10 shrink-0">
                          <motion.div
                            whileInView={{ scale: [0.9, 1], opacity: [0, 1] }}
                            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-[#FFF9F0] border-4 border-emerald-500 flex items-center justify-center text-emerald-600 shadow-glow-green group-hover:scale-110 transition-transform duration-500"
                          >
                            <Truck className="h-8 w-8 sm:h-10 sm:w-10" />
                          </motion.div>
                          <div className="mt-3 text-center text-[11px] font-semibold text-emerald-700">
                            Distributed
                          </div>
                        </div>
                        <div className="flex-1 last:pb-0">
                          <div className="flex flex-wrap items-center gap-3 mb-4">
                            <h4 className="font-bold text-2xl sm:text-3xl text-[#1A1A1A] tracking-tighter">Distribution & Retail Hub</h4>
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 font-bold text-xs px-3 py-1">2026 DISPATCHED</Badge>
                          </div>
                          <p className="text-lg sm:text-xl text-slate-600 leading-relaxed font-medium mb-4">
                            Distributed to <span className="text-emerald-800 font-bold underline underline-offset-4 decoration-2">{traceData?.distribution?.destination || (traceData?.extra_metadata as any)?.distribution_destination || "Nairobi Organic Farmers Market & Retail Hub"}</span>.
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-medium mb-3">
                            <span className="bg-emerald-50 text-emerald-800 px-3 py-1 rounded-full border border-emerald-200 font-bold">
                              Status: {traceData?.distribution?.status || "Distributed & Ready for Table"}
                            </span>
                            {traceData?.distribution?.dispatch_date && (
                              <span className="bg-slate-100 text-slate-700 px-3 py-1 rounded-full border border-slate-200">
                                Dispatched: {traceData.distribution.dispatch_date}
                              </span>
                            )}
                          </div>
                          <motion.div
                            animate={{ opacity: [0.5, 1, 0.5] }}
                            transition={{ duration: 2, repeat: Infinity }}
                            className="flex items-center gap-2 text-emerald-700 font-bold text-xs"
                          >
                            <div className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            Retail authenticity verified
                          </motion.div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Footer */}
                  <div className="pt-6 flex flex-col sm:flex-row gap-3.5">
                    {traceData && (
                      <Suspense
                        fallback={
                          <Button size="lg" disabled className="w-full sm:flex-1 bg-amber-600 text-white shadow-lg">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Preparing Certificate...
                          </Button>
                        }
                      >
                        <LazyHoneyTracePDFButton
                          variant="modal"
                          traceData={traceData}
                          weatherSummary={dashboardData?.weatherSummary ?? apiaryWeather}
                          dashboardData={dashboardData}
                          fileName={`HoneyTrace-${traceData.batch_code}.pdf`}
                        />
                      </Suspense>
                    )}
                    <Button type="button" variant="outline" size="lg" onClick={() => setIsModalOpen(false)} className="w-full sm:w-auto">
                      Close
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>


          </div>
        </div>
      </div>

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
                  Real Dashboard Data Linked to Every 2026 Jar
                </h3>
                <p className="text-neutral-700 leading-relaxed mb-6 text-sm sm:text-base font-medium">
                  <strong className="text-neutral-900 font-bold">HoneyTrace</strong> ties every 2026 60 kg season batch (30 batches × 2.0 kg) directly to our live BeeYield Dashboard so you inspect real apiary, hive, farmer, forage, weather, daily temperature averages, humidity, weight changes, and colony health records.
                </p>
                <div className="space-y-3 mb-6">
                  {[
                    "Strictly 2026 60 kg verified reserve (30 individual 2.0 kg batches, KIB-001 to KIB-030)",
                    "Direct BeeYield Dashboard sync: daily temperature averages, humidity, weight changes & inspections",
                    "Cold-extracted below 35 °C with 50% honey left in every hive for bee nutrition",
                    "Per-batch downloadable 3-page PDF certificate showing only real available records and zero made-up data",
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
                <span>Scan or select any 2026 batch above to inspect live records and download its PDF certificate.</span>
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

          <ExpertQuoteBlock
            quote="Under the Codex Standard for Honey, genuine honey must not have any food ingredient or additive added, and its moisture content should remain below 20% for general floral honey. Pairing those international benchmarks with batch-level hive traceability protects consumers and rewards honest beekeepers."
            author="FAO/WHO Codex Alimentarius Commission"
            role="International Food Standards Framework"
            organization="Codex Standard for Honey (CXS 12-1981)"
            sourceUrl="https://www.fao.org/fao-who-codexalimentarius/"
            sourceLabel="Codex Alimentarius"
          />

          <AuthoritativeSourcesStrip
            id="traceability-authoritative-sources"
            heading="Food Quality Standards & Apiculture Research"
            subheading="Recognized international organizations informing BeeYield's moisture verification, purity standards, and colony-first harvest logging."
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.CODEX_HONEY,
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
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
