import { motion } from "framer-motion";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import {
    Quote, MapPin, CheckCircle2, Sparkles, Sprout,
    TrendingDown, ShieldAlert, AlertTriangle, Shield, ArrowRight,
    Cpu, Eye, Zap, Leaf, Clock, QrCode, TreePine, MessageCircle,
    ShieldCheck, Handshake, Satellite, CloudSun
} from "lucide-react";
import { QuickLink as Link } from "@/components/QuickLink";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import { useLiveDailyDataPoints } from "@/hooks/useLiveDailyDataPoints";

const PAGE_FAQS = [
    {
        question: "What problem does BeeYield solve for farmers?",
        answer: "Most farmers rent wooden hive boxes without knowing if the bees inside are healthy, strong, or visiting flowers during bloom. BeeYield replaces box-counting with verified frames-per-acre pollination tracked by 24/7 in-hive sensors."
    },
    {
        question: "How does precision pollination differ from traditional beekeeping?",
        answer: "Traditional beekeeping often means placing hives near crops and waiting until harvest to see what happened. BeeYield pairs in-hive sensors with data-informed placement across your land so we monitor colony health, bee activity, and weather during bloom and respond quickly while flowers are open."
    },
    {
        question: "How much can precision pollination increase crop yields?",
        answer: "Across 105+ pollinated acres in Kenya (mangoes, citrus, sunflower, beans, vegetables, and maize–legume intercrops), partner-farm observational records show 9 to 18% higher mango yields alongside verifiable colony activity reports and stronger fruit set (results vary by crop, weather, and wild pollinator baseline)."
    },
    {
        question: "How many hives do I need for my crop?",
        answer: "Hive density depends on crop type, tree or plant spacing, field layout, and target yield. For example, mangoes typically need 1 to 2 strong hives per acre (or 2 to 4 for denser commercial orchards), sunflowers need 1.5 to 3, and avocados and citrus generally use 2 to 4 strong colonies per acre. Our field team grades active frames per acre rather than counting empty boxes."
    },
    {
        question: "How does BeeYield protect honey bee colonies?",
        answer: "BeeYield operates 21 live IoT units in Makueni (20 Apisense VitalSensors + 1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives load-cell weight scales), plus smartphone BeeVision v3.0 / FrameSense v2 photo screening, BeeSound Edge Acoustics v5.0, and Ceba AI (English, Kiswahili & Finnish on web; English & Kiswahili on WhatsApp) to spot Varroa mites, heat stress, swarming, and queen loss early."
    },
    {
        question: "What happens if a colony becomes weak during my crop's bloom window?",
        answer: "Our sensors track brood temperature, humidity, colony weight, and acoustic cues continuously. If a colony drops below strength standards mid-bloom, BeeYield technicians inspect it physically and swap in a stronger graded hive before flowering closes."
    },
    {
        question: "Is BeeYield available in my region?",
        answer: "BeeYield operates primarily from Kibwezi in Makueni County, Kenya, with active partner deployments across Kibarani, Kiunduani, Mbuinzau, and Kavita. Growers elsewhere in Kenya or East Africa can reach out via our request form to check seasonal availability and timelines."
    },
    {
        question: "How does BeeYield's 50/50 ethical harvest model work?",
        answer: "Under BeeYield's 50/50 Ethical Harvest Rule, we harvest at most half of a colony's surplus honey and always leave the other 50% inside the hive so the bees eat first and stay resilient through East Africa's dry seasons."
    },
    {
        question: "How can I verify a jar of BeeYield raw honey?",
        answer: "Scan the QR code on the jar or enter the batch code at https://www.beeyield.com/traceability to see the Kibwezi apiary origin, floral source, harvest date, moisture reading (under 18%), and cold-extraction record."
    }
];

const SERVICES_PAGE_FAQS = [
    {
        question: "How does BeeYield's commercial beehive rental contract work in Kenya?",
        answer: "Growers book colonies by orchard acreage and crop bloom dates rather than guessing box counts. Before delivery, our Kibwezi field team inspects every Langstroth hive for active frames of bees and brood, stages hives at 10 to 20% crop bloom, monitors colonies 24/7, and retrieves them cleanly at petal drop."
    },
    {
        question: "How many beehives should my orchard contract per acre?",
        answer: "Stocking depends on crop species, tree spacing, and bloom length: commercial mango orchards typically contract 1 to 2 strong hives per acre (2 to 4 for high-density blocks), sunflower and watermelon 1.5 to 3, and avocado or citrus 2 to 4 graded colonies per acre."
    },
    {
        question: "What happens if a rented hive weakens during my flowering window?",
        answer: "Under BeeYield's bloom service agreement, live Apisense and PLIP telemetry flags brood-temperature drops, weight loss, or abnormal acoustics immediately. Field technicians inspect the stand and swap in a stronger graded colony before flowering closes."
    },
    {
        question: "How do orchard managers coordinate crop sprays with BeeYield hives on site?",
        answer: "Our WhatsApp Ceba AI spray-guard workflow issues 12-hour and 2-hour alerts before scheduled orchard sprays so farm managers and beekeepers coordinate entrance screening or evening-only bee-safe applications without colony loss."
    },
    {
        question: "Which counties in Kenya can book BeeYield commercial beehive rentals?",
        answer: "BeeYield deploys directly from our Kibwezi headquarters in Makueni County across Kibarani, Kiunduani, Mbuinzau, and Kavita, and coordinates seasonal commercial orchard contracts across Machakos, Murang'a, Kiambu, Meru, Embu, Nakuru, and Laikipia."
    },
    {
        question: "What documentation do growers receive after hive retrieval?",
        answer: "Every contracted farm receives a post-bloom pollination summary documenting verified hive strength at drop-off, flight-window weather conditions, any mid-bloom colony swaps, and recommendations for the next flowering cycle."
    }
];

const PollinationServices = () => {
    const location = useLocation();
    const isServicesPage = location.pathname === "/pollination-services";
    const liveDaily = useLiveDailyDataPoints();
    const activeFaqs = isServicesPage ? SERVICES_PAGE_FAQS : PAGE_FAQS;
    return (
        <BeeYieldPageShell className="bg-background overflow-x-clip">
            <SEO
                title={
                    isServicesPage
                        ? "Commercial Orchard Beehive Rental Kenya"
                        : "Your Partner in Pollination"
                }
                description={
                    isServicesPage
                        ? "Hire graded Langstroth beehives for Kenyan orchards: bloom-timed delivery, 105+ contracted acres, farmer proof, Ceba WhatsApp alerts, and mid-bloom swaps."
                        : "BeeYield, your partner in pollination: sensor-verified precision pollination (9-18% yield lift), farm yield improvement strategies, 24/7 IoT & Ceba AI."
                }
                keywords={
                    isServicesPage
                        ? "commercial orchard beehive rental Kenya, hire beehives for farm Kenya, managed honeybee contracts Makueni, bloom-timed hive delivery, orchard pollination contracts Kenya, BeeYield Kibwezi"
                        : "your partner in pollination, farm yield improvement strategies, precision pollination Kenya, smart beehive IoT sensors, bee health AI, raw traceable Kenyan honey, BeeYield Kibwezi"
                }
                url={isServicesPage ? "/pollination-services" : "/"}
                image="/og-image.png"
                modifiedTime="2026-12-23"
                breadcrumbs={
                    isServicesPage
                        ? [
                              { name: "Home", path: "/" },
                              { name: "Commercial Beehive Rental", path: "/pollination-services" },
                          ]
                        : undefined
                }
                faqs={activeFaqs}
                schema={{
                    "@context": "https://schema.org",
                    "@type": "Service",
                    "name": isServicesPage
                        ? "BeeYield Commercial Orchard Beehive Rental & Bloom Contracts"
                        : "BeeYield Precision Pollination & Apiculture Ecosystem",
                    "description": isServicesPage
                        ? "Commercial orchard beehive rental and managed bloom contracting in Kenya with graded Langstroth colonies, 24/7 telemetry monitoring, 12-hour spray-guard alerts, and mid-bloom hive swaps."
                        : "Sensor-verified precision pollination, Ceba AI bee health monitoring, and HoneyTrace QR raw honey across Kenya and East Africa.",
                    "provider": {
                        "@type": "LocalBusiness",
                        "@id": "https://www.beeyield.com/#organization",
                        "name": "BeeYield Kibwezi HQ",
                        "url": "https://www.beeyield.com",
                        "image": "https://www.beeyield.com/og-image.png",
                        "telephone": "+254 742 004 187",
                        "email": "info@beeyield.com",
                        "address": {
                            "@type": "PostalAddress",
                            "streetAddress": "Kibwezi Farm",
                            "addressLocality": "Kibwezi",
                            "addressRegion": "Makueni County",
                            "addressCountry": "KE"
                        }
                    },
                    "areaServed": ["Kenya", "East Africa"],
                    "hasOfferCatalog": {
                        "@type": "OfferCatalog",
                        "name": "Precision Pollination Solutions",
                        "itemListElement": [
                            { "@type": "Offer", "itemOffered": { "@type": "Service", "name": "Frames-Per-Acre Precision Pollination" } },
                            { "@type": "Offer", "itemOffered": { "@type": "Service", "name": "24/7 In-Hive IoT Colony Health Monitoring" } },
                            { "@type": "Offer", "itemOffered": { "@type": "Service", "name": "In-Land Flight Coverage & Bloom Tracking" } },
                            { "@type": "Offer", "itemOffered": { "@type": "Service", "name": "QR-Traceable Raw Kenyan Honey" } }
                        ]
                    }
                }}
            />
            {/* Hero Section */}
            <section className="relative min-h-0 sm:min-h-[85vh] flex items-center overflow-hidden py-8 sm:py-24 lg:py-32">
                <StoryHeroBackground />
                <div className="absolute inset-0 pointer-events-none">
                    {/* Vertical Text Accent */}
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.8 }}
                        className="absolute left-8 top-1/2 -translate-y-1/2 hidden xl:block pointer-events-none"
                    >
                        <span className="text-[100px] font-bold text-neutral-200/50 tracking-tighter leading-none select-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                            Your Partner in Pollination
                        </span>
                    </motion.div>
                </div>

                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    {isServicesPage && (
                        <Breadcrumbs
                            items={[
                                { name: "Home", path: "/" },
                                { name: "Commercial Beehive Rental", path: "/pollination-services" },
                            ]}
                            className="mb-6"
                        />
                    )}
                    <div className="grid lg:grid-cols-2 gap-16 items-center">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8 }}
                        >
                            <motion.div
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ delay: 0.2 }}
                                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/10 text-amber-800 text-xs font-semibold mb-8 border border-amber-200 shadow-sm"
                            >
                                <Zap className="w-3.5 h-3.5" />
                                {isServicesPage
                                    ? "Managed Beehive Contracting · Kenya"
                                    : "Your Partner in Pollination · Kibwezi, Kenya"}
                            </motion.div>

                            {isServicesPage ? (
                                <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 mb-6 tracking-tight leading-[1.08]">
                                    Commercial Orchard{" "}
                                    <span className="text-[#1B9157]">Beehive Rental</span>{" "}
                                    &amp; <span className="text-amber-700">Bloom Contracts</span>
                                </h1>
                            ) : (
                                <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 mb-6 tracking-tight leading-[1.08]">
                                    Take Control of Your{" "}
                                    <span className="text-amber-600">Pollination.</span>{" "}
                                    <span className="text-[#1B9157]">Harvest More.</span>
                                </h1>
                            )}

                            <p data-aeo-summary="true" className="text-base sm:text-lg md:text-xl text-neutral-600 mb-8 sm:mb-10 max-w-xl leading-relaxed font-normal">
                                {isServicesPage
                                    ? "As your partner in pollination, BeeYield supplies commercial Kenyan orchards with inspected Langstroth colonies, bloom-timed field delivery, 12-hour WhatsApp spray coordination, and guaranteed mid-bloom hive replacements."
                                    : "BeeYield delivers sensor-verified, managed pollination built on the frames-per-acre model—tracking colony health and bee activity in real time for quantifiable crop yields, backed by Bee Health AI, Ceba AI on WhatsApp, HoneyTrace QR raw honey, and native tree restoration."}
                            </p>

                            <div className="flex flex-col sm:flex-row gap-3 mb-10 sm:mb-12 w-full sm:w-auto">
                                <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[200px] shadow-lg shadow-beeyield-green/25" asChild>
                                    <Link to="/pollination-request">
                                        {isServicesPage ? "Request Orchard Hive Quote" : "Book Precision Pollination"}
                                    </Link>
                                </Button>
                                <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50" asChild>
                                    <Link to="/precision-pollination">See Frames-Per-Acre Model</Link>
                                </Button>
                            </div>

                            {/* Premium Stats Row */}
                            <div className="flex flex-wrap gap-6 sm:gap-8 pt-6 sm:pt-8 border-t border-neutral-100">
                                {[
                                    { label: "Observed Yield Lift", value: "9 to 18%", color: "text-[#1B9157]" },
                                    { label: "Active Managed Hives", value: "140+", color: "text-amber-700" },
                                    { label: "Acres Pollinated", value: "105+", color: "text-[#1B9157]" },
                                    { label: "Live IoT Sensors", value: "21", color: "text-neutral-900" },
                                ].map((stat, i) => (
                                    <div key={i}>
                                        <p className={`text-3xl sm:text-4xl font-bold ${stat.color} tracking-tighter`}>{stat.value}</p>
                                        <p className="text-xs font-semibold text-neutral-600">{stat.label}</p>
                                    </div>
                                ))}
                            </div>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, x: 40 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 1, delay: 0.3 }}
                            className="relative"
                        >
                            <figure className="rounded-2xl overflow-hidden shadow-xl border border-neutral-200 bg-white">
                                <div className="relative aspect-video lg:aspect-square bg-neutral-100">
                                    <YouTubeEmbed
                                        title="BeeYield Hero Video"
                                        loading="eager"
                                        wrapperClassName="h-full w-full rounded-none border-0 bg-neutral-100 shadow-none"
                                        iframeClassName="opacity-100"
                                    />
                                </div>
                                <figcaption className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#F9F7F2] border-t border-neutral-200">
                                    <div className="flex items-center gap-2.5">
                                        <div className="h-2.5 w-2.5 rounded-full bg-[#1B9157] animate-pulse shrink-0" />
                                        <div>
                                            <p className="text-sm font-bold text-neutral-900 leading-tight">BeeYield In Motion</p>
                                            <p className="text-xs text-neutral-600">Live field deployment overview from Kibwezi, Kenya</p>
                                        </div>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-neutral-900 border border-neutral-200 shadow-xs">
                                        <Shield className="w-3.5 h-3.5 text-[#1B9157]" />
                                        Verified Partner
                                    </span>
                                </figcaption>
                            </figure>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* ── 0. FOUR CORE PILLARS (HOMEPAGE ROUTER) ── */}
            {!isServicesPage && (
                <section id="four-pillars" className="py-14 sm:py-20 bg-white border-t border-neutral-200/70">
                    <div className="container mx-auto px-4 sm:px-6 max-w-7xl">
                        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
                            <Badge className="bg-[#1B9157]/10 text-[#1B9157] border-none mb-3 px-4 py-1 font-bold text-xs uppercase tracking-wider rounded-full">
                                The BeeYield Ecosystem
                            </Badge>
                            <h2 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight">
                                Four Connected Pillars From <span className="text-[#1B9157]">Hive to Harvest</span>
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                            {[
                                {
                                    icon: Sprout,
                                    tag: "01 · Growers",
                                    title: "Precision Pollination",
                                    stat: "105+ Acres · 9–18% Lift",
                                    body: "Frames-per-acre colony grading (16-frame vs 2×8-frame ~30% more foraging force) across mango, avocado, citrus, sunflower, beans, and vegetables.",
                                    cta: "Book Pollination",
                                    to: "/pollination-request",
                                    secondary: { label: "Explore Crops", to: "/crops-we-pollinate" },
                                },
                                {
                                    icon: MessageCircle,
                                    tag: "02 · Beekeepers & Co-ops",
                                    title: "Smart Hives & Ceba AI",
                                    stat: "21 Live IoT · WhatsApp AI",
                                    body: "20 Apisense VitalSensors + 1 PLIP cellular station, BeeVision v3.0, BeeSound acoustics, and Ceba AI inside WhatsApp (EN/SW) & web (EN/SW/FI).",
                                    cta: "Try Ceba WhatsApp",
                                    to: "/whatsapp",
                                    secondary: { label: "Tech Stack", to: "/technology" },
                                },
                                {
                                    icon: QrCode,
                                    tag: "03 · Honey Buyers",
                                    title: "HoneyTrace Raw Honey",
                                    stat: "843.0 kg · 423 Batches",
                                    body: "100% pure single-origin Kenyan honey, cold-extracted <35 °C at <18% moisture (16.8% avg) under our 50/50 bee-first harvest rule.",
                                    cta: "Shop Raw Honey",
                                    to: "/shop",
                                    secondary: { label: "Verify a Jar", to: "/traceability" },
                                },
                                {
                                    icon: TreePine,
                                    tag: "04 · Climate & ESG",
                                    title: "Project Panda Miti",
                                    stat: "2,500+ / 45,000 Trees",
                                    body: "Native dryland bee-forage trees cooling Kibwezi apiaries by up to 6 °C, rebuilding year-round nectar corridors, and removing ~3.0 tCO2/yr.",
                                    cta: "Explore Panda Miti",
                                    to: "/panda-miti",
                                    secondary: { label: "Impact & ESG", to: "/impact" },
                                },
                            ].map((pillar) => (
                                <div
                                    key={pillar.title}
                                    className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[#1B9157]/40 hover:shadow-md transition-all"
                                >
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green">
                                                {pillar.tag}
                                            </span>
                                            <div className="h-9 w-9 rounded-xl bg-white border border-neutral-200 text-[#1B9157] flex items-center justify-center shrink-0">
                                                <pillar.icon className="h-4 w-4" />
                                            </div>
                                        </div>
                                        <div>
                                            <h3 className="text-lg font-bold text-neutral-900">{pillar.title}</h3>
                                            <p className="text-xs font-bold text-amber-800 mt-0.5">{pillar.stat}</p>
                                        </div>
                                        <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">{pillar.body}</p>
                                    </div>
                                    <div className="pt-3 border-t border-neutral-200/80 flex items-center justify-between gap-2 text-xs font-bold">
                                        <Link to={pillar.to} className="inline-flex items-center gap-1 text-[#1B9157] hover:underline">
                                            {pillar.cta} <ArrowRight className="h-3.5 w-3.5" />
                                        </Link>
                                        <Link to={pillar.secondary.to} className="text-neutral-600 hover:text-neutral-900 hover:underline">
                                            {pillar.secondary.label}
                                        </Link>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* ── 1. COMMERCIAL CONTRACT SLA (SERVICES PAGE) OR MAIN PROBLEM (HOMEPAGE) ── */}
            {isServicesPage ? (
                <section id="commercial-contract-sla" className="py-16 sm:py-24 bg-[#FBFAF6] border-t border-neutral-200/70">
                    <div className="container mx-auto px-4 sm:px-6 max-w-7xl space-y-12">
                        <div className="grid lg:grid-cols-12 gap-8 items-end pb-10 border-b border-neutral-200/80">
                            <div className="lg:col-span-7 space-y-4">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-200 text-emerald-900 text-xs font-semibold uppercase tracking-wider">
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Orchard Contracting Deliverables
                                </div>
                                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-neutral-900 tracking-tight leading-[1.1]">
                                    What Every Commercial{" "}
                                    <span className="text-[#1B9157]">Beehive Rental Contract</span> Includes
                                </h2>
                            </div>
                            <div className="lg:col-span-5 space-y-3">
                                <p className="text-base text-neutral-600 leading-relaxed font-medium">
                                    Designed for Kenyan orchard managers, horticulture exporters, and seed growers who need reliable logistics, documented colony strength, and zero spray-window surprises.
                                </p>
                                <Link
                                    to="/precision-pollination"
                                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1B9157] hover:underline"
                                >
                                    Read the Frames-Per-Acre &amp; In-Hive Sensor Methodology <ArrowRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </div>

                        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                            {[
                                {
                                    step: "01",
                                    title: "Pre-Bloom Block Audit & Stocking Plan",
                                    body: "Our Kibwezi field agronomists map acreage, windbreaks, shade, and water access 14 days before bloom to lock in hive count and drop-point placement.",
                                },
                                {
                                    step: "02",
                                    title: "Inspected Langstroth Colony Dispatch",
                                    body: "Every hive arrives physically graded for active bee and brood frames at 10 to 20% flowering—never uninspected empty boxes dropped off early.",
                                },
                                {
                                    step: "03",
                                    title: "Mid-Bloom Swap Guarantee & Spray Guard",
                                    body: "Continuous Apisense and PLIP monitoring triggers rapid technician swaps if any colony weakens, paired with 12-hour WhatsApp spray coordination.",
                                },
                                {
                                    step: "04",
                                    title: "Petal-Drop Retrieval & Audit Pack",
                                    body: "Clean night-time exit at 90% petal drop so post-bloom crop protection resumes safely, backed by a signed acreage and flight-window report.",
                                },
                            ].map((item) => (
                                <div key={item.step} className="rounded-2xl bg-white border border-neutral-200/80 p-6 shadow-xs flex flex-col justify-between gap-4">
                                    <div className="space-y-3">
                                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#1B9157]">
                                            {item.step}
                                        </span>
                                        <h3 className="text-lg font-bold text-neutral-900 leading-snug">{item.title}</h3>
                                        <p className="text-sm text-neutral-600 leading-relaxed">{item.body}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            ) : (
            <section id="main-problem" className="py-16 sm:py-24 lg:py-32 bg-[#FBFAF6] border-t border-neutral-200/70">
                <div className="container mx-auto px-4 sm:px-6 max-w-7xl">
                    {/* Full-width Editorial Header */}
                    <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-end pb-14 border-b border-neutral-200/80">
                        <div className="lg:col-span-7 space-y-5">
                            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-200 text-amber-800 text-xs font-semibold uppercase tracking-wider">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                The Main Problem
                            </div>
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-neutral-900 tracking-tight leading-[1.1]">
                                Farmers pay for hive boxes,{" "}
                                <span className="text-amber-700">without knowing if the bees are working.</span>
                            </h2>
                        </div>
                        <div className="lg:col-span-5 space-y-4">
                            <p className="text-base sm:text-lg text-neutral-600 leading-relaxed font-medium">
                                With normal hive rentals, you only see wooden boxes dropped at the edge of your farm. You cannot tell if the colonies are strong, if bees are reaching every row, or if pests are killing the hive mid-bloom.
                            </p>
                            <p className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                                By the time you see a poor harvest, the bloom window is already over.
                            </p>
                        </div>
                    </div>

                    {/* 3 Direct Blind-Spot Columns (no nested wrapper container) */}
                    <div className="grid md:grid-cols-3 gap-8 lg:gap-10 py-14 border-b border-neutral-200/80">
                        {[
                            {
                                number: "01",
                                icon: Eye,
                                label: "Strength Blind Spot",
                                title: "A wooden box is not a verified colony",
                                body: "From the outside, a thriving 8-frame colony and a weak, queenless 2-frame hive look identical. Growers pay the exact same per-hive fee regardless of brood density or real foraging power inside.",
                                consequence: "Uneven fruit set across blocks from day one",
                            },
                            {
                                number: "02",
                                icon: MapPin,
                                label: "Coverage Blind Spot",
                                title: "No proof bees ever worked your far rows",
                                body: "Heat spikes, wind corridors, and competing wild blossoms regularly pull bees away from target orchards. Without live flight and block-level activity tracking, perimeter acres sit under-pollinated.",
                                consequence: "Bloom windows close in 7 to 21 days with no retry",
                            },
                            {
                                number: "03",
                                icon: ShieldAlert,
                                label: "Health Blind Spot",
                                title: "Disease & collapse happen silently mid-bloom",
                                body: "Varroa pressure, brood chill, pesticide drift, or sudden swarming can hollow out a colony mid-season. Occasional manual hive checks catch collapse long after peak flowering has passed.",
                                consequence: "Yield loss locked in before anyone opens a lid",
                            },
                        ].map((item) => (
                            <div key={item.number} className="flex flex-col justify-between space-y-6">
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between">
                                        <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-800">
                                            <item.icon className="w-4 h-4" />
                                            {item.label}
                                        </span>
                                        <span className="text-sm font-bold text-neutral-300 tabular-nums">
                                            {item.number}
                                        </span>
                                    </div>
                                    <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight leading-snug">
                                        {item.title}
                                    </h3>
                                    <p className="text-sm sm:text-[15px] text-neutral-600 leading-relaxed">
                                        {item.body}
                                    </p>
                                </div>
                                <div className="pt-4 border-t border-neutral-200/70 flex items-center gap-2 text-xs font-semibold text-amber-800">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0" />
                                    {item.consequence}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Direct Split Contrast Bar: Box Counting vs. Verified Pollination */}
                    <div className="grid lg:grid-cols-2 gap-8 lg:gap-12 pt-14 items-start">
                        <div className="space-y-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                                Today&apos;s Default: Paying Per Box
                            </p>
                            <div className="grid sm:grid-cols-2 gap-3.5">
                                {[
                                    "Billed on hive count delivered, not active bee strength",
                                    "Zero visibility into brood temperature or queen status",
                                    "No verification of daily foraging across orchard blocks",
                                    "Problems surface only at grading and harvest time",
                                ].map((point) => (
                                    <div key={point} className="flex items-start gap-2.5 text-sm text-neutral-600 leading-snug">
                                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0" />
                                        <span>{point}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-4 lg:pl-10 lg:border-l border-neutral-200/80">
                            <p className="text-xs font-semibold uppercase tracking-wider text-beeyield-green">
                                What Commercial Crops Actually Require
                            </p>
                            <div className="grid sm:grid-cols-2 gap-3.5">
                                {[
                                    "Graded active frames per acre verified before bloom",
                                    "24/7 in-hive thermal, acoustic, and weight data",
                                    "Block-level foraging proof while blossoms are open",
                                    "Early alerts to swap weak hives before yield is lost",
                                ].map((point) => (
                                    <div key={point} className="flex items-start gap-2.5 text-sm font-medium text-neutral-800 leading-snug">
                                        <CheckCircle2 className="w-4 h-4 text-[#1B9157] mt-0.5 shrink-0" />
                                        <span>{point}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </section>
            )}

            {/* ── 2. SECOND PROBLEM: COLONY LOSSES ── */}
            {/* ═══════════════════════════════════════════════════════════════
                ECOLOGICAL PROBLEM STATEMENT: THE DECLINE OF AFRICAN BEES & FOOD SECURITY
                Clean Warm Ecological Theme (Non-Black, Premium Surface)
            ═══════════════════════════════════════════════════════════════ */}
            <section id="african-pollinator-crisis" className="py-24 sm:py-32 bg-white text-stone-900 relative overflow-hidden border-y border-stone-100" aria-label="African Bee Decline and Ecological Emergency Problem Statement">


                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    <div className="max-w-4xl mx-auto text-center mb-16 space-y-4">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100/90 border border-amber-300 text-amber-900 text-xs font-bold uppercase tracking-wide shadow-xs">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                            Continental Ecological &amp; Agricultural Emergency
                        </div>
                        <h2 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-stone-950 tracking-tight leading-tight">
                            The Decline of African Bees: <br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-emerald-700 to-teal-800">
                                An Ecological &amp; Agricultural Emergency
                            </span>
                        </h2>
                        <p className="text-base sm:text-lg md:text-xl text-stone-700 font-normal leading-relaxed max-w-3xl mx-auto pt-2">
                            The decline of African bees has shifted from a quiet environmental concern into a severe ecological and agricultural emergency across the continent. Peer-reviewed surveys report a <strong className="font-extrabold text-stone-950">27.2%</strong> single-season colony loss rate in Kenya (<em>icipe, 2023/24</em>) and a <strong className="font-extrabold text-stone-950">21.3%</strong> average across Sub-Saharan Africa (<em>PLOS ONE, 2022/23</em>), with severe seasonal corridors in Kenya and Uganda reaching <strong className="font-extrabold text-amber-700">42% to 45%</strong>. With roughly <strong className="font-extrabold text-emerald-800">40% of invertebrate pollinators at risk globally</strong> (<em>IPBES, 2016</em>), colony decline directly threatens biodiversity and food security.
                        </p>
                    </div>

                    {/* Empirically Verified Crisis Stat Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto mb-16">
                        <div className="bg-white/95 backdrop-blur-md rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm hover:shadow-md transition-all group">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold tracking-wider uppercase text-stone-500">Sub-Saharan Average</span>
                                <div className="p-2 rounded-xl bg-stone-100 text-stone-700 group-hover:scale-110 transition-transform">
                                    <TrendingDown className="w-5 h-5 text-amber-600" />
                                </div>
                            </div>
                            <div className="text-4xl sm:text-5xl font-bold text-stone-950 mb-2 tracking-tight">21.3%</div>
                            <h3 className="text-sm font-bold text-stone-900 mb-1">Managed Colony Loss Rate</h3>
                            <p className="text-xs text-stone-600 leading-relaxed font-medium">
                                Baseline annual mortality for managed honeybee colonies across Sub-Saharan Africa.
                            </p>
                        </div>

                        <div className="bg-gradient-to-b from-amber-50/90 to-white rounded-3xl p-6 sm:p-7 border border-amber-200/90 shadow-sm hover:shadow-md transition-all group">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold tracking-wider uppercase text-amber-900">Regional Peak Loss</span>
                                <div className="p-2 rounded-xl bg-amber-100/90 text-amber-700 group-hover:scale-110 transition-transform">
                                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                                </div>
                            </div>
                            <div className="text-4xl sm:text-5xl font-bold text-amber-700 mb-2 tracking-tight">42% to 45%</div>
                            <h3 className="text-sm font-bold text-stone-900 mb-1">Kenya &amp; Uganda Seasonal Losses</h3>
                            <p className="text-xs text-stone-600 leading-relaxed font-medium">
                                Devastating seasonal die-offs in East African agricultural basins driven by forage deficits and pathogens.
                            </p>
                        </div>

                        <div className="bg-gradient-to-b from-emerald-50/90 to-white rounded-3xl p-6 sm:p-7 border border-emerald-200/90 shadow-sm hover:shadow-md transition-all group">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold tracking-wider uppercase text-emerald-900">Species Vulnerability</span>
                                <div className="p-2 rounded-xl bg-emerald-100/90 text-emerald-700 group-hover:scale-110 transition-transform">
                                    <ShieldAlert className="w-5 h-5 text-emerald-600" />
                                </div>
                            </div>
                            <div className="text-4xl sm:text-5xl font-bold text-emerald-800 mb-2 tracking-tight">~40%</div>
                            <h3 className="text-sm font-bold text-stone-900 mb-1">Pollinators At Risk</h3>
                            <p className="text-xs text-stone-600 leading-relaxed font-medium">
                                Proportion of native and managed African insect pollinator species currently facing critical population threats.
                            </p>
                        </div>

                        <div className="bg-gradient-to-b from-teal-50/90 to-white rounded-3xl p-6 sm:p-7 border border-teal-200/90 shadow-sm hover:shadow-md transition-all group">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold tracking-wider uppercase text-teal-900">Food Security Nexus</span>
                                <div className="p-2 rounded-xl bg-teal-100/90 text-teal-700 group-hover:scale-110 transition-transform">
                                    <Leaf className="w-5 h-5 text-teal-600" />
                                </div>
                            </div>
                            <div className="text-4xl sm:text-5xl font-bold text-teal-800 mb-2 tracking-tight">75%+</div>
                            <h3 className="text-sm font-bold text-stone-900 mb-1">Crops Pollinator-Dependent</h3>
                            <p className="text-xs text-stone-600 leading-relaxed font-medium">
                                Commercial crops, including mango, oranges and other citrus, sunflower, beans, and vegetables, requiring bee visitation for fruit set.
                            </p>
                        </div>
                    </div>

                    {/* Empirically Grounded Narrative & Precision Defense Card */}
                    <div className="bg-white/95 border border-stone-200/90 rounded-2xl p-8 sm:p-12 max-w-5xl mx-auto shadow-sm backdrop-blur-md">
                        <div className="grid md:grid-cols-2 gap-8 lg:gap-12 items-center">
                            <div className="space-y-4">
                                <h3 className="text-xl sm:text-2xl font-bold text-stone-950 tracking-tight leading-snug">
                                    Why Traditional Beekeeping Can No Longer Stop Colony Loss
                                </h3>
                                <p className="text-sm text-stone-600 leading-relaxed font-medium">
                                    For decades, pollination in Africa was treated as an unmeasured natural abundance. Today, climate volatility, prolonged droughts, pesticide runoff, and undetected hive pests like <em>Varroa destructor</em> and Foulbrood have turned unmonitored apiaries into high-risk operations. When 45% of colonies collapse in a single season, commercial yields drop precipitously, driving up food prices and threatening rural livelihood resilience.
                                </p>
                                <p className="text-sm text-stone-600 leading-relaxed font-medium">
                                    Without real-time hive data and precision field density mapping, growers and beekeepers are forced to manage by assumption, often discovering colony death weeks after crop pollination windows have closed.
                                </p>
                            </div>
                            <div className="bg-gradient-to-br from-emerald-50/80 via-white to-emerald-50/40 rounded-2xl p-6 sm:p-8 border border-emerald-200/90 space-y-4 shadow-xs">
                                <div className="flex items-center gap-2.5 text-emerald-800 text-xs font-bold uppercase tracking-wider">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                    The BeeYield Precision Response
                                </div>
                                <h4 className="text-lg font-bold text-stone-900">From Blind Assumptions to Empirical Hive Defense</h4>
                                <ul className="space-y-3 text-xs sm:text-sm text-stone-700">
                                    <li className="flex items-start gap-2.5">
                                        <div className="h-1.5 w-1.5 rounded-full bg-emerald-600 mt-2 shrink-0" />
                                        <span><strong className="text-stone-950 font-bold">Early Signals to Clear Action:</strong> Micro-sensors catch subtle brood temperature, sound, and weight shifts early, and Ceba AI translates them into plain-language steps in English, Kiswahili, and Finnish (web) plus English and Kiswahili on WhatsApp before collapse occurs.</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <div className="h-1.5 w-1.5 rounded-full bg-emerald-600 mt-2 shrink-0" />
                                        <span><strong className="text-stone-950 font-bold">Precision Density Placement:</strong> GPS-synchronized deployment guarantees optimal bee-per-flower ratios across commercial acreage.</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <div className="h-1.5 w-1.5 rounded-full bg-emerald-600 mt-2 shrink-0" />
                                        <span><strong className="text-stone-950 font-bold">Ecological Conservation:</strong> Active habitat mapping and forage conservation safeguarding over 40% of vulnerable native pollinators.</span>
                                    </li>
                                </ul>
                                <div className="pt-2">
                                    <Button asChild size="lg" className="h-12 w-full sm:w-auto sm:min-w-[200px] shadow-xs">
                                        <Link to="/precision-pollination">Explore Precision Defense Tech <ArrowRight className="w-4 h-4" /></Link>
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── 3. SOLUTION & USP: PRECISION POLLINATION ── */}
            {/* ═══════════════════════════════════════════════════════════════
                SIMPLE OVERVIEW: ISSUE & SOLUTION, USP, APISENSE PARTNERSHIP & DATAPOINTS
            ═══════════════════════════════════════════════════════════════ */}
            <section id="why-beeyield" className="py-20 sm:py-28 bg-[#FBFAF6] border-t border-neutral-200/70">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
                    {/* Header */}
                    <div className="text-center max-w-3xl mx-auto mb-12">
                        <Badge className="bg-[#1B9157]/10 text-[#1B9157] border-none mb-4 px-4 py-1.5 font-bold text-xs uppercase tracking-wider rounded-full">
                            Clear, Measurable Pollination
                        </Badge>
                        <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-4">
                            Our Solution &amp; <span className="text-[#1B9157]">What Sets Us Apart</span>
                        </h2>
                        <p className="text-base sm:text-lg text-neutral-600 font-medium leading-relaxed">
                            Simple, real-time proof that your bees are healthy and actively pollinating your crop while flowers are still open.
                        </p>
                    </div>

                    {/* 1. Solution */}
                    <div className="grid gap-6 mb-8">

                        <div className="p-7 sm:p-8 rounded-3xl bg-emerald-50/90 border border-emerald-200 shadow-xs space-y-5">
                            <div>
                                <span className="inline-block text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-3 py-1 rounded-full mb-4">
                                    The BeeYield Solution
                                </span>
                                <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 mb-3 tracking-tight">
                                    Spot Early &rarr; Understand Clearly &rarr; Know What to Do.
                                </h3>
                                <p className="text-sm sm:text-base text-neutral-700 leading-relaxed max-w-4xl">
                                    Our AI looks for small changes in the signals bees send (brood heat, hive sound, weight, and local bloom weather), helping beekeepers spot potential problems before they become visible. Instead of leaving farmers with raw charts, Ceba AI translates every shift into plain-language next steps in English, Kiswahili, and Finnish (web) plus English and Kiswahili on WhatsApp while blossoms are still open.
                                </p>
                            </div>

                            {/* Plain-Language Signal -> Action Strip */}
                            <div className="grid md:grid-cols-3 gap-4 pt-2">
                                <div className="rounded-2xl bg-white/90 border border-emerald-200/80 p-4 space-y-1.5">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">1 · Spot Early</p>
                                    <p className="text-sm font-bold text-neutral-900">Subtle hive signals caught 24/7</p>
                                    <p className="text-xs text-neutral-600 leading-relaxed">
                                        Notices overnight brood temperature dips, early swarm piping, or forage slowdown before visual damage appears.
                                    </p>
                                </div>
                                <div className="rounded-2xl bg-white/90 border border-emerald-200/80 p-4 space-y-1.5">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B9157]">2 · Understand Clearly</p>
                                    <p className="text-sm font-bold text-neutral-900">Plain meaning, never raw graphs</p>
                                    <p className="text-xs text-neutral-600 leading-relaxed">
                                        Explains clearly why a hive changed, for example, separating healthy swarming from stress absconding.
                                    </p>
                                </div>
                                <div className="rounded-2xl bg-white/90 border border-emerald-200/80 p-4 space-y-1.5">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">3 · Know What to Do (EN &amp; Kiswahili)</p>
                                    <p className="text-sm font-bold text-neutral-900">Step-by-step field guidance</p>
                                    <p className="text-xs text-neutral-600 leading-relaxed">
                                        Sends clear instructions via WhatsApp or dashboard: &ldquo;Check ants &amp; shade today, do not split&rdquo; / &ldquo;Kagua siafu na kivuli leo, usigawe mzinga.&rdquo;
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2. USP: 3 Simple Pillars */}
                    <div className="mb-8">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-4 px-1">
                            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1B9157]">
                                <ShieldCheck className="w-4 h-4" /> Our USP: Precision Pollination
                            </span>
                            <div className="flex items-center gap-4 text-xs font-bold">
                                <Link to="/precision-pollination" className="text-[#1B9157] hover:underline inline-flex items-center gap-1">
                                    Explore In-Hive <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                                <Link to="/in-land-pollination" className="text-neutral-700 hover:text-[#1B9157] hover:underline inline-flex items-center gap-1">
                                    Explore In-Land <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                            </div>
                        </div>

                        <div className="grid md:grid-cols-3 gap-5">
                            {[
                                {
                                    icon: Cpu,
                                    title: "Verified strength, not empty boxes",
                                    body: "We measure real colony strength (frames-per-acre + live brood sensors) and replace weak hives proactively before bloom slips.",
                                },
                                {
                                    icon: Satellite,
                                    title: "Four live signals read together",
                                    body: "In-hive health, canopy foraging traffic, Sentinel-2 crop imagery, and hourly weather combined in one clear dashboard.",
                                },
                                {
                                    icon: CloudSun,
                                    title: "Built for African bees & local farms",
                                    body: "Field-proven across Kenyan mango, citrus, maize, and vegetable farms under real heat, wind, and seasonal pest pressure.",
                                },
                            ].map((item) => (
                                <div key={item.title} className="p-6 rounded-3xl bg-white border border-neutral-200/80 hover:border-[#1B9157]/35 transition-all shadow-xs">
                                    <div className="w-10 h-10 rounded-2xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center mb-4">
                                        <item.icon className="w-5 h-5" />
                                    </div>
                                    <h4 className="font-bold text-neutral-900 mb-2">{item.title}</h4>
                                    <p className="text-sm text-neutral-600 leading-relaxed">{item.body}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* 3. Official Apisense Partnership */}
                    <div className="p-7 sm:p-9 rounded-3xl bg-gradient-to-br from-amber-50/80 via-white to-emerald-50/70 border border-amber-200/80 shadow-xs mb-8">
                        <div className="grid lg:grid-cols-[1fr_auto] gap-6 items-center">
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900 bg-amber-100 px-3 py-1 rounded-full">
                                        <Handshake className="w-3.5 h-3.5" /> Official Global Field Partner
                                    </span>
                                    <span className="text-xs font-semibold text-neutral-500">Signed June 2026 • Kenya × Poland</span>
                                </div>
                                <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">
                                    BeeYield × Apisense Partnership
                                </h3>
                                <p className="text-sm sm:text-base text-neutral-600 leading-relaxed max-w-3xl">
                                    BeeYield partners officially with <strong className="text-neutral-900">Apisense (Poland)</strong> under their Global Field Partner Program, deploying <strong className="text-neutral-900">20 Apisense in-hive IoT devices and 1 PLIP in-land device</strong> directly inside Kenyan apiaries to detect colony stress and verify pollination in real time.
                                </p>
                                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-bold">
                                    <Link to="/diseases" className="text-[#1B9157] hover:underline inline-flex items-center gap-1">
                                        See Bee Health &amp; Disease Tech <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                    <Link to="/blogs/beeyield-x-apisense-partnership-20-devices-live-in-field" className="text-neutral-700 hover:text-[#1B9157] hover:underline inline-flex items-center gap-1">Read Partnership Announcement <ArrowRight className="w-3.5 h-3.5" /></Link>
                                </div>
                            </div>

                            <div className="flex items-center gap-4 lg:flex-col lg:items-end">
                                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-white border border-neutral-200/80 p-3 flex items-center justify-center shadow-sm">
                                    <img src="/partners/apisense.png" alt="Apisense Global Field Partner logo" width={281} height={87} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                                </div>
                                <span className="text-[11px] font-bold text-neutral-600">21 Live IoT Devices (20 Apisense + 1 PLIP)</span>
                            </div>
                        </div>
                    </div>

                    {/* 4. Key Field Datapoints At a Glance */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        {[
                            { value: "9 to 18%", label: "Observed Yield Lift" },
                            { value: "140+", label: "Managed Hives" },
                            { value: "105+", label: "Acres Pollinated" },
                            {
                                value: `${Math.max(202000, liveDaily.combinedDailyDataPoints).toLocaleString()}+`,
                                label: "Daily Data Points",
                            },
                            { value: "300%", label: "More Colony Visibility" },
                        ].map((dp) => (
                            <div
                                key={dp.label}
                                className="rounded-2xl bg-white border border-neutral-200/80 px-4 py-4 text-center shadow-xs"
                            >
                                <div className="text-2xl sm:text-3xl font-bold text-[#1B9157] tracking-tight">{dp.value}</div>
                                <div className="text-[11px] font-bold text-neutral-500 mt-1">{dp.label}</div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── 5. HOW WE DRIVE VALUE ── */}
            {/* New Stats Section */}
            <section className="py-16 sm:py-24 lg:py-32 bg-[#FFF9F0]">
                <div className="container mx-auto px-4 sm:px-6">
                    <div className="max-w-4xl mb-10 sm:mb-16">
                        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-6 leading-tight tracking-tighter">
                            BeeYield is Africa's Leading <br />
                            Provider of Pollination Services
                        </h2>
                        <p className="text-base sm:text-xl text-neutral-600 font-medium max-w-2xl leading-relaxed">
                            We drive value by tracking and monitoring bee activity in crops to deliver
                            quality data for quantifiable pollination results.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {/* Acres Card */}
                        <div className="bg-[#FAEFC8] rounded-2xl p-6 sm:p-10 min-h-[16rem] sm:min-h-[20rem] flex flex-col justify-between relative overflow-hidden group transition-transform hover:-translate-y-1 duration-300">
                            <div className="relative z-10">
                                <h3 className="text-sm font-bold text-neutral-800 mb-4">Acres</h3>
                                <p className="text-5xl sm:text-6xl font-bold text-neutral-900">105<sup className="text-3xl sm:text-4xl">+</sup></p>
                            </div>
                            <p className="text-neutral-800 text-sm sm:text-base font-medium leading-relaxed relative z-10">
                                105 and counting acres pollinated by BeeYield Precision Pollination solutions across East Africa.
                            </p>
                        </div>

                        {/* Hives Card */}
                        <div className="bg-[#FAEFC8] rounded-2xl p-6 sm:p-10 min-h-[16rem] sm:min-h-[20rem] flex flex-col justify-between relative overflow-hidden group transition-transform hover:-translate-y-1 duration-300">
                            <div className="relative z-10">
                                <h3 className="text-sm font-bold text-neutral-800 mb-4">Hives</h3>
                                <p className="text-5xl sm:text-6xl font-bold text-neutral-900">140+</p>
                            </div>
                            <p className="text-neutral-800 text-sm sm:text-base font-medium leading-relaxed relative z-10">
                                BeeYield manages a growing network of intelligent hives in the region.
                            </p>
                        </div>

                        {/* Data Points Card */}
                        <div className="bg-[#FAEFC8] rounded-2xl p-6 sm:p-10 min-h-[16rem] sm:min-h-[20rem] flex flex-col justify-between relative overflow-hidden group transition-transform hover:-translate-y-1 duration-300">
                            <div className="relative z-10">
                                <h3 className="text-sm font-bold text-neutral-800 mb-4">Data Points</h3>
                                <p className="text-4xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 leading-tight tabular-nums">
                                    {Math.max(202000, liveDaily.combinedDailyDataPoints).toLocaleString()}
                                    <sup className="text-2xl sm:text-3xl font-bold">+</sup>
                                </p>
                                <p className="text-sm sm:text-base font-semibold text-neutral-800 mt-2">
                                    daily data points from 140+ hives
                                </p>
                            </div>
                            <p className="text-neutral-800 text-sm sm:text-base font-medium leading-relaxed relative z-10">
                                202,000+ daily data points from 140+ hives tracked across BeeYield apiaries.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── 6. CEBA AI WHATSAPP & FIELD DISPATCHES CALLOUT ── */}
            <section className="py-16 sm:py-20 bg-background relative overflow-hidden border-t border-neutral-200/70">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
                    <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-amber-50/70 p-6 sm:p-10 grid lg:grid-cols-12 gap-8 items-center shadow-sm">
                        <div className="lg:col-span-8 space-y-3">
                            <Badge className="bg-[#25D366]/15 text-emerald-900 border border-emerald-300 px-3.5 py-1 text-xs font-bold uppercase tracking-wider">
                                <MessageCircle className="w-3.5 h-3.5 mr-1.5 inline" />
                                Ceba AI on WhatsApp · English &amp; Kiswahili
                            </Badge>
                            <h2 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight">
                                Apiary Alerts, Voice-to-Log &amp; 12h Spray Guard Inside WhatsApp
                            </h2>
                            <p className="text-sm sm:text-base text-neutral-700 leading-relaxed">
                                No extra apps to install. Connect your BeeYield Dashboard account to receive plain-language colony warnings, send comb photos or 10-second hive audio notes, share co-op alert rules, and get 12-hour &amp; 2-hour orchard spray warnings directly in WhatsApp.
                            </p>
                        </div>
                        <div className="lg:col-span-4 flex flex-col gap-3">
                            <Button size="lg" className="h-12 w-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-md" asChild>
                                <Link to="/whatsapp">
                                    Explore Ceba AI WhatsApp <ArrowRight className="w-4 h-4 ml-1.5" />
                                </Link>
                            </Button>
                            <Button size="lg" variant="outline" className="h-12 w-full border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50" asChild>
                                <Link to="/media">View Kibwezi Field Dispatches</Link>
                            </Button>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── 7. CROPS WE POLLINATE & WHAT FARMERS SAY ── */}
            {/* Crops We Pollinate & Voices from the Field (Authentic Media Photos & Farmer Quotes) */}
            <section className="py-24 bg-gradient-to-b from-[#FFFDF9] via-[#FDFBF7] to-background border-t border-border/40 relative overflow-hidden">
                <div className="container mx-auto px-4 sm:px-6">
                    {/* Header */}
                    <div className="max-w-4xl mx-auto text-center mb-16 space-y-4">
                        <Badge className="bg-[#1B9157]/15 text-[#1B9157] border-[#1B9157]/30 rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider">
                            <Sparkles className="w-3.5 h-3.5 mr-1.5 inline" />
                            105 Acres and Counting • Makueni County
                        </Badge>
                        <h2 className="text-3xl md:text-5xl font-bold text-neutral-900 tracking-tight leading-tight">
                            Crops We Pollinate: <br />
                            <span className="text-[#1B9157]">Voices From The Field</span>
                        </h2>
                        <figure className="max-w-xl mx-auto my-6 p-4 rounded-2xl bg-white border border-[#1B9157]/20 shadow-sm flex items-start gap-3.5 text-left">
                            <Quote aria-hidden="true" className="w-5 h-5 text-[#1B9157] shrink-0 mt-0.5 fill-[#1B9157]/20" />
                            <div>
                                <blockquote className="text-sm sm:text-base font-bold text-neutral-900 italic">
                                    <p>&ldquo;Many plants are dependent on pollination from a pollinator.&rdquo;</p>
                                </blockquote>
                                <figcaption className="flex flex-wrap items-center gap-2 mt-1.5">
                                    <cite className="not-italic text-xs font-bold text-[#1B9157]">Timothy Nduva</cite>
                                    <span className="text-xs text-neutral-500">Co-Founder, Chief AI Officer &amp; CEO, BeeYield</span>
                                </figcaption>
                            </div>
                        </figure>
                        <p className="text-base sm:text-lg text-neutral-600 max-w-2xl mx-auto font-medium leading-relaxed">
                            Authentic field dispatches from commercial orchards and drip-irrigated holdings across Makueni County.
                            BeeYield IoT devices and precision colonies maximize fruit set and protect yields across 105 acres and counting.
                        </p>
                    </div>

                    {/* Crops Grid (Using Authentic Photos from the Media Page) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto mb-16 sm:mb-20">
                        {/* Crop 1: Mangoes */}
                        <figure className="bg-white rounded-2xl overflow-hidden border border-neutral-200 shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col group">
                            <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img
                                    src="/images/pollination/mango-panicles-close-bloom.png"
                                    alt="Apple and Ngowe mango flower panicles in bloom in Kibarani and Kiunduani, Makueni County"
                                    width={461}
                                    height={1024}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <div className="absolute top-3 left-3">
                                    <Badge className="bg-white/95 text-amber-900 font-bold border border-amber-200 text-xs shadow-sm">
                                        43 Acres Total
                                    </Badge>
                                </div>
                            </div>
                            <figcaption className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
                                <div className="space-y-1.5">
                                    <span className="text-xs text-amber-800 font-bold flex items-center gap-1">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" /> Kibarani &amp; Kiunduani
                                    </span>
                                    <h3 className="text-lg font-bold text-neutral-900 tracking-tight">Mangoes (Apple &amp; Ngowe)</h3>
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Over 2,000 florets per panicle pollinated during morning anthesis to prevent premature flower drop.
                                    </p>
                                </div>
                                <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-[#1B9157] flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> High Bee Dependency (50–90%)
                                    </span>
                                    <span className="text-neutral-600 font-semibold">Farmer Clement &amp; Christopher</span>
                                </div>
                            </figcaption>
                        </figure>

                        {/* Crop 2: Citrus & Oranges */}
                        <figure className="bg-white rounded-2xl overflow-hidden border border-neutral-200 shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col group">
                            <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img
                                    src="/images/pollination/orange-heavy-fruiting-branches.jpg"
                                    alt="Heavy fruiting citrus and orange grove branches pollinated by honey bees in Kiunduani, Makueni County"
                                    width={461}
                                    height={1024}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <div className="absolute top-3 left-3">
                                    <Badge className="bg-white/95 text-orange-900 font-bold border border-orange-200 text-xs shadow-sm">
                                        18 Acres Total
                                    </Badge>
                                </div>
                            </div>
                            <figcaption className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
                                <div className="space-y-1.5">
                                    <span className="text-xs text-orange-800 font-bold flex items-center gap-1">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" /> Kiunduani, Makueni
                                    </span>
                                    <h3 className="text-lg font-bold text-neutral-900 tracking-tight">Citrus &amp; Orange Groves</h3>
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        High nectar flowers visited continuously to guarantee uniform fruit circumference and high sugar Brix.
                                    </p>
                                </div>
                                <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-orange-700 flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> High Brix &amp; Packout
                                    </span>
                                    <span className="text-neutral-600 font-semibold">Farmer Ngumbau</span>
                                </div>
                            </figcaption>
                        </figure>

                        {/* Crop 3: Maize */}
                        <figure className="bg-white rounded-2xl overflow-hidden border border-neutral-200 shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col group">
                            <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img
                                    src="/images/pollination/maize-field-panorama-mountain.png"
                                    alt="Panorama of tasseling maize field in Mbuinzau, Makueni County supported by managed bee colonies"
                                    width={1024}
                                    height={461}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <div className="absolute top-3 left-3">
                                    <Badge className="bg-white/95 text-emerald-900 font-bold border border-emerald-200 text-xs shadow-sm">
                                        15 Acres Total
                                    </Badge>
                                </div>
                            </div>
                            <figcaption className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
                                <div className="space-y-1.5">
                                    <span className="text-xs text-emerald-800 font-bold flex items-center gap-1">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" /> Mbuinzau, Makueni
                                    </span>
                                    <h3 className="text-lg font-bold text-neutral-900 tracking-tight">Maize–Legume Intercrop Forage</h3>
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Maize is wind-pollinated; honey bees gather abundant morning tassel pollen for brood nutrition while actively pollinating companion beans and vegetables.
                                    </p>
                                </div>
                                <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-emerald-700 flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Intercrop Companion Forage
                                    </span>
                                    <span className="text-neutral-600 font-semibold">Farmer Mbilu</span>
                                </div>
                            </figcaption>
                        </figure>

                        {/* Crop 4: Mixed Fruit & Ecosystem Restoration */}
                        <figure className="bg-white rounded-2xl overflow-hidden border border-neutral-200 shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col group">
                            <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img
                                    src="/images/pollination/mango-orange-farm-wide.jpg"
                                    alt="Mixed mango, orange, and agroforestry restoration farm in Kavita and Mbuinzau, Makueni County"
                                    width={1024}
                                    height={461}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <div className="absolute top-3 left-3">
                                    <Badge className="bg-white/95 text-teal-900 font-bold border border-teal-200 text-xs shadow-sm">
                                        29 Acres Total
                                    </Badge>
                                </div>
                            </div>
                            <figcaption className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
                                <div className="space-y-1.5">
                                    <span className="text-xs text-teal-800 font-bold flex items-center gap-1">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" /> Kavita &amp; Mbuinzau
                                    </span>
                                    <h3 className="text-lg font-bold text-neutral-900 tracking-tight">Restoration &amp; Vegetables</h3>
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Drip-irrigated horticulture and agroforestry corridors supporting native biodiversity and year-round forage.
                                    </p>
                                </div>
                                <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-teal-700 flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Year-Round Bee Forage
                                    </span>
                                    <span className="text-neutral-600 font-semibold">Farmer Gabriel &amp; Redempta</span>
                                </div>
                            </figcaption>
                        </figure>
                    </div>

                    {/* Verified Farmer Quotes */}
                    <div className="max-w-6xl mx-auto mb-16">
                        <div className="text-center mb-10">
                            <h3 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                                What Our Partner Farmers Say
                            </h3>
                            <p className="text-sm text-muted-foreground font-medium mt-1">
                                Verified testimonials from smallholder and commercial growers across our 105 acres and counting network.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {/* Quote 1: Clement */}
                            <figure className="bg-white rounded-2xl p-5 sm:p-6 border border-neutral-200 shadow-sm flex flex-col justify-between relative group hover:border-[#1B9157]/40 transition-all">
                                <Quote aria-hidden="true" className="w-8 h-8 text-[#1B9157]/20 absolute top-5 right-5" />
                                <blockquote className="text-sm text-neutral-700 font-medium leading-relaxed italic mb-6">
                                    <p>&ldquo;Being the first receiver of BeeYield&apos;s IoT disease and pollination devices in Kibarani has helped me truly understand bees. Seeing real-time colony health allowed us to time hive placement with bloom. Our mangoes, oranges, and citrus have never had such dense fruit set.&rdquo;</p>
                                </blockquote>
                                <figcaption className="flex items-center gap-3 pt-4 border-t border-neutral-200">
                                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-700 font-bold text-sm shrink-0">
                                        FC
                                    </div>
                                    <div className="min-w-0">
                                        <cite className="block not-italic text-sm font-bold text-neutral-900">Farmer Clement</cite>
                                        <p className="text-xs text-neutral-600">Kibarani, 25 Acres (Mangoes &amp; Citrus)</p>
                                    </div>
                                </figcaption>
                            </figure>

                            {/* Quote 2: Christopher */}
                            <figure className="bg-white rounded-2xl p-5 sm:p-6 border border-neutral-200 shadow-sm flex flex-col justify-between relative group hover:border-[#1B9157]/40 transition-all">
                                <Quote aria-hidden="true" className="w-8 h-8 text-[#1B9157]/20 absolute top-5 right-5" />
                                <blockquote className="text-sm text-neutral-700 font-medium leading-relaxed italic mb-6">
                                    <p>&ldquo;BeeYield has been life changing for our farm. When varroa mites threatened our colonies, Apisense tech identified the hive acoustic anomalies in time before collapse occurred. That timely intervention saved our hives and protected all 18 acres of blooming mangoes.&rdquo;</p>
                                </blockquote>
                                <figcaption className="flex items-center gap-3 pt-4 border-t border-neutral-200">
                                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-800 font-bold text-sm shrink-0">
                                        CK
                                    </div>
                                    <div className="min-w-0">
                                        <cite className="block not-italic text-sm font-bold text-neutral-900">Farmer Christopher</cite>
                                        <p className="text-xs text-neutral-600">Kiunduani, 18 Acres (Export Mangoes)</p>
                                    </div>
                                </figcaption>
                            </figure>

                            {/* Quote 3: Gabriel Kavita */}
                            <figure className="bg-white rounded-2xl p-5 sm:p-6 border border-neutral-200 shadow-sm flex flex-col justify-between relative group hover:border-[#1B9157]/40 transition-all">
                                <Quote aria-hidden="true" className="w-8 h-8 text-[#1B9157]/20 absolute top-5 right-5" />
                                <blockquote className="text-sm text-neutral-700 font-medium leading-relaxed italic mb-6">
                                    <p>&ldquo;Bees are very dear to my heart. Seeing them return and thrive across our 14 acres in Kavita has brought genuine ecological restoration to our land. Partnering with BeeYield has made me so happy. Our soil is reviving, fruit set is up, and nature is flourishing.&rdquo;</p>
                                </blockquote>
                                <figcaption className="flex items-center gap-3 pt-4 border-t border-neutral-200">
                                    <div className="w-10 h-10 rounded-full bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-700 font-bold text-sm shrink-0">
                                        GK
                                    </div>
                                    <div className="min-w-0">
                                        <cite className="block not-italic text-sm font-bold text-neutral-900">Farmer Gabriel Kavita</cite>
                                        <p className="text-xs text-neutral-600">Kavita, 14 Acres (Restoration &amp; Fruit)</p>
                                    </div>
                                </figcaption>
                            </figure>
                        </div>
                    </div>

                    {/* Section CTAs */}
                    <div className="flex flex-col sm:flex-row justify-center items-center gap-3 w-full sm:w-auto mx-auto">
                        <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[230px] shadow-lg shadow-beeyield-green/20" asChild>
                            <Link to="/media">
                                <span>View 105+ Acre Photo Gallery</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </Button>
                        <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[230px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50" asChild>
                            <Link to="/contact">Request Pollination Assessment</Link>
                        </Button>
                    </div>
                </div>
            </section>

            {/* ── 8. AEO COMPARISON TABLE (HOMEPAGE ONLY; FULL METHODOLOGY LIVES ON /precision-pollination) ── */}
            {!isServicesPage && (
            <section id="pollination-comparison" className="py-16 sm:py-24 bg-[#FAFAF8] border-t border-neutral-200/70">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-6">
                    <div className="max-w-3xl space-y-3">
                        <Badge className="bg-[#1B9157]/10 text-[#1B9157] border-none px-3.5 py-1 text-xs font-bold uppercase tracking-wider rounded-full">
                            Side-by-Side Comparison
                        </Badge>
                        <h2 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                            Blind Hive Box Rental vs.{" "}
                            <span className="text-[#1B9157]">Frames-Per-Acre Precision Pollination</span>
                        </h2>
                    </div>

                    <ComparisonTable
                        id="box-rental-vs-beeyield"
                        caption="Traditional Box Rental Compared With BeeYield Precision Pollination"
                        subtext="A factual comparison of how colony strength, bee health, placement timing, and grower reporting work in standard hive rentals versus sensor-verified deployments."
                        columns={[
                            "Criterion",
                            "Blind Hive Box Rental",
                            "BeeYield Frames-Per-Acre",
                        ]}
                        rows={[
                            {
                                feature: "Colony Measurement",
                                values: [
                                    "Counted strictly by wooden box delivered, with no grade of active frames or brood inside.",
                                    "Graded by active frames per acre so growers pay for verified foraging strength before bloom.",
                                ],
                            },
                            {
                                feature: "Health Verification",
                                values: [
                                    "Occasional lid checks that often miss queen loss, swarming, or Varroa pressure mid-bloom.",
                                    "Continuous 24/7 in-hive monitoring via 20 Apisense VitalSensors, 1 PLIP station, 2 hive scales, BeeVision, and BeeSound.",
                                ],
                            },
                            {
                                feature: "Placement Timing",
                                values: [
                                    "Hives are often dropped at field edges without matching microclimate or bloom progression.",
                                    "Data-informed placement timed with flowering windows, hourly weather, and Sentinel-2 crop imagery.",
                                ],
                            },
                            {
                                feature: "Yield Evidence",
                                values: [
                                    "Assumed pollination outcome noticed only at grading and harvest, after flowers close.",
                                    "Tracked activity across 105+ pollinated acres in Kenya, with 9 to 18% observed mango yield lift.",
                                ],
                            },
                            {
                                feature: "Farmer Reporting",
                                values: [
                                    "Minimal status updates between drop-off and pickup; no block-level flight visibility.",
                                    "Plain-language English & Kiswahili alerts on WhatsApp (plus Finnish on web dashboard) via Ceba AI.",
                                ],
                            },
                            {
                                feature: "Pollinator Safety",
                                values: [
                                    "Reactive responses after colony weakness or pesticide stress has already spread.",
                                    "Early anomaly alerts, physical inspection swaps for weak colonies, and habitat-conscious forage tracking.",
                                ],
                            },
                        ]}
                    />
                </div>
            </section>
            )}

            {/* ── 8B. FARM YIELD IMPROVEMENT STRATEGIES ── */}
            <section id="farm-yield-strategies" className="py-16 sm:py-24 bg-[#F9F7F2] border-t border-neutral-200/70">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-10">
                    <div className="max-w-3xl space-y-3">
                        <Badge className="bg-[#1B9157]/10 text-[#1B9157] border border-[#1B9157]/20 px-3.5 py-1 text-xs font-bold uppercase tracking-wider rounded-full">
                            Integrated Agronomy Playbook
                        </Badge>
                        <h2 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                            Farm Yield Improvement Strategies:{" "}
                            <span className="text-[#1B9157]">Integrating Precision Pollination</span>
                        </h2>
                        <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                            Soil fertility and water alone cannot maximize fruit set when flowering goes under-pollinated. Across 105+ pollinated acres in Kenya, high-performing orchards combine four coordinated farm yield improvement strategies backed by BeeYield&rsquo;s live sensor fleet and field agronomy.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <article className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-5">
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center shrink-0">
                                        <CloudSun className="w-5 h-5" />
                                    </div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-amber-800 bg-amber-500/10 border border-amber-200 px-2.5 py-1 rounded-full">
                                        01 · Water &amp; Bloom Sync
                                    </span>
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                    Drip Irrigation &amp; Bloom Phenology
                                </h3>
                                <p className="text-sm text-neutral-600 leading-relaxed">
                                    Coordinate drip irrigation pulses with flowering onset so graded colonies arrive precisely at 10–20% bloom across Apple &amp; Ngowe mangoes, avocados, citrus, sunflowers, macadamia, beans, vegetables, and maize–legume intercrops. BeeYield&rsquo;s solar IP66 PLIP station tracks microclimate and hourly flight windows so peak nectar production aligns with peak bee foraging.
                                </p>
                            </div>
                            <Link
                                to="/blogs/pairing-drip-irrigation-bloom-phenology-precision-pollination"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B9157] hover:text-[#147043] transition-colors"
                            >
                                <span>Read: Pairing Drip Irrigation &amp; Bloom Phenology</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </article>

                        <article className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-5">
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center shrink-0">
                                        <CheckCircle2 className="w-5 h-5" />
                                    </div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-[#1B9157] bg-[#1B9157]/10 border border-[#1B9157]/20 px-2.5 py-1 rounded-full">
                                        02 · 9–18% Observed Yield Lift
                                    </span>
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                    Verified Frames-Per-Acre Precision Pollination
                                </h3>
                                <p className="text-sm text-neutral-600 leading-relaxed">
                                    Replace guesswork box rentals with graded active frames per acre drawn from 140+ managed Langstroth hives (184 total Kibwezi stands, protecting 2.4M+ honey bees). Because one strong 16-frame hive delivers ~30% more foraging force than two weak 8-frame hives (Farrar 1937; Delaplane &amp; Mayer 2000), partner-farm observational records show 9–18% higher yields and more uniform fruit set.
                                </p>
                            </div>
                            <Link
                                to="/blogs/how-precision-pollination-boosts-farm-yields"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B9157] hover:text-[#147043] transition-colors"
                            >
                                <span>Read: How Precision Pollination Boosts Farm Yields</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </article>

                        <article className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-5">
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center shrink-0">
                                        <ShieldCheck className="w-5 h-5" />
                                    </div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-amber-800 bg-amber-500/10 border border-amber-200 px-2.5 py-1 rounded-full">
                                        03 · 24/7 Colony Protection
                                    </span>
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                    Pollinator-Safe IPM &amp; Colony Health AI
                                </h3>
                                <p className="text-sm text-neutral-600 leading-relaxed">
                                    Protect bloom-time pollination against Kenya&rsquo;s 27.2% seasonal colony loss (
                                    <a
                                        href="https://www.icipe.org/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-semibold text-[#1B9157] underline underline-offset-2 hover:text-[#147043]"
                                    >
                                        icipe 2023/24
                                    </a>
                                    ) through 100% synthetic-miticide-free organic IPM aligned with{" "}
                                    <a
                                        href="https://www.fao.org/pollination/en/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-semibold text-[#1B9157] underline underline-offset-2 hover:text-[#147043]"
                                    >
                                        FAO pollination guidance
                                    </a>{" "}
                                    and 21 live IoT units (20 Apisense VitalSensors + 1 PLIP cellular station with 2 Intelligent Hives 0.1 kg load-cell scales). Tier 1 screening via BeeVision v3.0 / FrameSense v2, BeeSound Edge Acoustics v5.0, and Ceba AI (EN/SW/FI web; EN/SW WhatsApp) flags stress early to guide Tier 2{" "}
                                    <a
                                        href="https://coloss.org/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-semibold text-[#1B9157] underline underline-offset-2 hover:text-[#147043]"
                                    >
                                        COLOSS BEEBOOK
                                    </a>{" "}
                                    physical diagnostics and rapid colony swaps.
                                </p>
                            </div>
                            <Link
                                to="/blogs/farm-yield-improvement-strategies-kenya-precision-pollination"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B9157] hover:text-[#147043] transition-colors"
                            >
                                <span>Read: Farm Yield Improvement Strategies in Kenya</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </article>

                        <article className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-5">
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center shrink-0">
                                        <TreePine className="w-5 h-5" />
                                    </div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-[#1B9157] bg-[#1B9157]/10 border border-[#1B9157]/20 px-2.5 py-1 rounded-full">
                                        04 · Up to 6 °C Cooling
                                    </span>
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                    Project Panda Miti Agroforestry Microclimate Cooling
                                </h3>
                                <p className="text-sm text-neutral-600 leading-relaxed">
                                    Buffer semi-arid orchards from extreme heat with native drought-hardy bee-forage trees (Acacia, Mukau, Moringa)—2,500+ trees planted toward our 45,000-tree goal—cooling farm microclimates by up to 6 °C (~3.0 tonnes CO₂/yr sapling estimate). Paired with our 50/50 Ethical Harvest Rule (&ldquo;the bees always eat first&rdquo;), shaded forage corridors sustain resilient colonies between crop blooms.
                                </p>
                            </div>
                            <Link
                                to="/blogs/climate-smart-farm-yield-strategies-forage-trees-microclimate-cooling"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B9157] hover:text-[#147043] transition-colors"
                            >
                                <span>Read: Climate-Smart Forage Trees &amp; Microclimate Cooling</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </article>
                    </div>
                </div>
            </section>

            {/* ── 10. FAQS ── */}
            <PageFaqSection
                id="pollination-services-faq"
                heading={isServicesPage ? "Commercial Beehive Rental FAQs" : "Common Questions"}
                subheading={
                    isServicesPage
                        ? "Direct answers on contracting graded hives, orchard stocking rates, spray coordination, and mid-bloom swap guarantees in Kenya."
                        : "Clear answers on frames-per-acre pollination, colony monitoring, coverage in Kenya, and traceable raw honey."
                }
                faqs={activeFaqs}
            />

            <section className="py-12 sm:py-24 lg:py-32 relative overflow-hidden bg-[#F0F7F0] text-neutral-900 rounded-3xl sm:rounded-[4rem] mx-3 sm:mx-4 mb-8 border border-green-100">
                <div className="absolute inset-0 opacity-10">
                    <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-green-200 rounded-full blur-[120px] -mr-32 -mt-32" />
                    <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-[#F4D03F] rounded-full blur-[120px] -ml-24 -mb-24" />
                </div>

                <div className="container mx-auto px-4 sm:px-6 relative z-10 text-center space-y-8 sm:space-y-10">
                    <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900">
                        Ready for <br /> Real <span className="text-[#1B9157]">Results?</span>
                    </h2>
                    <p className="text-base sm:text-xl text-neutral-600 max-w-3xl mx-auto font-medium">
                        Join the network of high-yield growers who've stopped guessing
                        and started growing with data.
                    </p>
                    <div className="flex flex-col sm:flex-row justify-center gap-3 w-full sm:w-auto px-2">
                        <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[220px] shadow-xl shadow-beeyield-green/25" asChild>
                            <Link to="/pollination-request">Book Precision Pollination</Link>
                        </Button>
                        <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[220px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50" asChild>
                            <Link to="/whatsapp">Try Ceba AI on WhatsApp</Link>
                        </Button>
                    </div>
                    <p className="text-neutral-600 text-xs font-semibold">Support • Real-time Data • Measurable Impact</p>
                </div>
            </section>
        </BeeYieldPageShell>
    );
};

export default PollinationServices;
