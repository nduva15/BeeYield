
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
    Mic, Map, LayoutDashboard, ArrowRight, Cpu,
    Quote, Activity, ChevronRight,
    BarChart3, Signal, Play,
    CheckCircle, Shield, MapPin,
    Zap, Calculator, Thermometer
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PollinationContactForm } from "@/components/PollinationContactForm";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { WhatWeStandForSection } from "@/components/WhatWeStandForSection";
import { PlipDeviceSpecsSection } from "@/components/pollination/PlipDeviceSpecsSection";

import LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";

// BeeHUB real product & deployment photos
const BEEHUB_APIARY_HERO = "/images/beehub/apiary-lavender.jpg";
const BEEHUB_QUEEN_DETAIL = "/images/beehub/queen-product-detail.png";
const BEEHUB_SENSE_UNIT = "/images/beehub/sense-unit.png";
const BEEHUB_DEPLOYED = "/images/beehub/deployed-hive-bees.jpg";

import { SHOWCASE_SLIDES, FEATURE_BADGES } from "@/data/pollinationContent";

/* ── Feature Showcase Section Component ────────────────────────────── */
const FeatureShowcaseSection = () => {
    const [activeSlide, setActiveSlide] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setActiveSlide((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
        }, 5000);
        return () => clearInterval(timer);
    }, []);

    const current = SHOWCASE_SLIDES[activeSlide];

    return (
        <section className="py-16 sm:py-24 lg:py-32 bg-white relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-neutral-100 to-transparent" />
            <div className="container mx-auto px-4 sm:px-6">
                <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-20">
                    <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                        BeeYield PLIP Platform
                    </Badge>
                    <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-6">
                        Gain time before the <span className="text-beeyield-green">swarm takes it away.</span>
                    </h2>
                    <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                        Catch swarm signs, weak colonies, and weather delays early without opening every box every day. BeeYield Dashboard and PLIP hive scales save hours of field travel and keep your colonies safe all season.
                    </p>
                    <p className="text-base sm:text-lg text-neutral-900 font-semibold mt-4">
                        Simple, live field visibility so you act before a colony fails.
                    </p>
                </div>

                {/* Feature badges */}
                <div className="flex flex-wrap justify-center gap-4 mb-16">
                    {FEATURE_BADGES.map((feat, i) => (
                        <motion.div
                            key={i}
                            initial={{ opacity: 0, y: 10 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: i * 0.08 }}
                            className="flex items-center gap-3 px-6 py-3 bg-neutral-50 rounded-2xl border border-neutral-100 hover:border-beeyield-green/20 hover:shadow-md transition-all"
                        >
                            <feat.icon className="h-4 w-4 text-beeyield-green" />
                            <span className="font-bold text-sm text-neutral-900">{feat.label}</span>
                        </motion.div>
                    ))}
                </div>

                {/* Screenshot carousel with description */}
                <div className="grid lg:grid-cols-2 gap-16 items-center max-w-6xl mx-auto">
                    {/* Left: Screenshot */}
                    <motion.div
                        key={activeSlide}
                        initial={{ opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5 }}
                        className="relative"
                    >
                        <div className="rounded-2xl overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white">
                            <div className="px-4 py-2.5 bg-neutral-100/80 border-b border-neutral-200/70 flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                    <div className="w-2.5 h-2.5 rounded-full bg-beeyield-orange/80" />
                                    <div className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                                </div>
                                <div className="text-[11px] font-mono text-neutral-500 font-medium truncate max-w-[220px]">
                                    app.beeyield.com/in-land
                                </div>
                                <Badge className="bg-beeyield-green/15 text-beeyield-green border-none text-[11px] font-bold px-2 py-0.5">
                                    Live Platform
                                </Badge>
                            </div>
                            <div className="p-1 sm:p-2 bg-[#FAF9F5]">
                                <img
                                    src={current.image}
                                    alt={current.title}
                                    className="w-full h-auto object-contain rounded-xl"
                                />
                            </div>
                        </div>
                    </motion.div>

                    {/* Right: Description + navigation dots */}
                    <div>
                        <motion.div
                            key={`desc-${activeSlide}`}
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.4 }}
                        >
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-semibold text-xs">
                                {current.title}
                            </Badge>
                            <h3 className="text-2xl lg:text-3xl font-bold text-neutral-900 tracking-tight mb-6">
                                {current.title}
                            </h3>
                            <p className="text-lg text-muted-foreground leading-relaxed mb-10">
                                {current.description}
                            </p>
                        </motion.div>

                        {/* Slide selector dots + labels */}
                        <div className="space-y-3">
                            {SHOWCASE_SLIDES.map((slide, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    onClick={() => setActiveSlide(i)}
                                    className={`flex items-center gap-4 w-full text-left px-5 py-3 rounded-2xl transition-all ${i === activeSlide
                                            ? "bg-beeyield-green/10 border border-beeyield-green/20"
                                            : "bg-neutral-50 border border-transparent hover:border-neutral-100"
                                        }`}
                                >
                                    <div className={`w-2 h-2 rounded-full shrink-0 transition-colors ${i === activeSlide ? "bg-beeyield-green" : "bg-neutral-300"
                                        }`} />
                                    <span className={`font-bold text-sm transition-colors ${i === activeSlide ? "text-beeyield-green" : "text-neutral-400"
                                        }`}>
                                        {slide.title}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

const INLAND_DASHBOARD_SCREENS = [
    {
        id: "microclimate",
        label: "Microclimate & 5-Day Forecast",
        badge: "Open-Meteo Weather",
        url: "app.beeyield.com/in-land/microclimate",
        src: "/images/dashboard/dashboard-microclimate-forecast.png",
        alt: "BeeYield Live Microclimate & 5-Day Forecast",
        floatingBadge1: "Open-Meteo Live API",
        floatingBadge2: "Optimal Flight Window • 140+ Hives",
    },
    {
        id: "telemetry",
        label: "Colony Sensor Data",
        badge: "IoT Data Stream",
        url: "app.beeyield.com/in-land/telemetry",
        src: "/images/dashboard/dashboard-hive-telemetry.png",
        alt: "In-Hive Data with Acoustic Audits and Varroa Guard",
        floatingBadge1: "Live Biometric Data",
        floatingBadge2: "Varroa & Hornet Guard Active",
    },
    {
        id: "colonies",
        label: "Colony Directory & Yield",
        badge: "Apiary Harvests",
        url: "app.beeyield.com/in-land/colonies",
        src: "/images/dashboard/dashboard-hive-directory.png",
        alt: "Colony Directory showing Langstroth hives and FrameSense",
        floatingBadge1: "16 kg Harvested (8 batches)",
        floatingBadge2: "FrameSense AI Integrated",
    },
];

const PAGE_FAQS = [
    {
        question: "What is In-Land Pollination?",
        answer: "In-Land Pollination tracks bee flight coverage, weather flight windows, and hive weight across your actual orchard blocks so no corner of the farm is left under-pollinated."
    },
    {
        question: "What does the BeeYield PLIP device measure?",
        answer: "PLIP is BeeYield's cellular hive scale with 0.1 kg weight resolution, internal temperature and humidity, hive acoustics, and GPS. It sends live data automatically to the BeeYield Dashboard."
    },
    {
        question: "How do coverage maps and weather-adjusted bloom tracking help eliminate cold spots?",
        answer: "Spatial overlays combine acoustic bee-visit data with live Open-Meteo microclimate forecasts to flag under-visited orchard zones and optimal flight windows. Growers can reposition hives mid-season and time sprays around peak foraging."
    },
    {
        question: "Where is BeeYield's In-Land Pollination Platform available?",
        answer: "BeeYield operates out of Kibwezi in Makueni County, Kenya, supporting 140+ hives across 105+ acres with 21 live IoT units (20 Apisense VitalSensors and 1 PLIP station with 2 scales) and measurable 9 to 18% yield lifts on partner mango orchards."
    },
    {
        question: "How does PLIP distinguish bee flight sounds from farm machinery or wind?",
        answer: "PLIP captures acoustic signatures up to 3 kHz and runs spectral frequency filtering (FFT) to separate honey bee wingbeat patterns from background tractor engines, voices, and wind gusts."
    },
    {
        question: "How is the PLIP device powered in remote orchards without grid electricity?",
        answer: "Each unit runs on two 18650 lithium cells paired with solar MPPT charging, providing up to 5 months of battery autonomy in off-grid East African field conditions."
    },
    {
        question: "What connectivity does PLIP use to upload data?",
        answer: "PLIP includes a built-in LTE Cat-M1 / NB-IoT cellular modem designed for low-power agricultural sites, automatically syncing weight, microclimate, acoustic, and GPS telemetry to the BeeYield Dashboard."
    },
    {
        question: "How can I request a PLIP demonstration on my orchard?",
        answer: "Complete the inquiry form on this page or email info@beeyield.com with your farm location, crop type, and acreage. Our team will follow up to plan sensor placement and bloom coverage tracking."
    }
];

const InLandPollination = () => {
    const [activeInlandScreenIdx, setActiveInlandScreenIdx] = useState(0);
    const currentInlandScreen = INLAND_DASHBOARD_SCREENS[activeInlandScreenIdx];

    const howItWorks = [
        {
            title: "BeeYield PLIP Device",
            description: "Electronic hive scale with built-in LTE Cat-M1 / NB-IoT modem. Measures hive weight (0.1 kg resolution), internal temperature & humidity, bee acoustics and GPS location, then sends it automatically to the BeeYield Dashboard.",
            icon: <Cpu className="h-7 w-7" />,
        },
        {
            title: "BeeYield Sense (Coming Soon)",
            description: "Upcoming BeeYield expansion sensor module that pairs with Apisense gateways or the BeeYield app for extra temperature/humidity points and custom field inputs.",
            icon: <Mic className="h-7 w-7" />,
        },
        {
            title: "Land Acoustic Sensors",
            description: "Outdoor-optimized sensors detect bee flight signatures in the field, giving per-flower visit counts and pollination efficacy data in real-time.",
            icon: <Signal className="h-7 w-7" />,
        },
        {
            title: "BeeYield Dashboard",
            description: "All key data, including visits per minute, forage rates, synchronized bloom, and coverage density, processed and displayed for complete in-land accountability.",
            icon: <LayoutDashboard className="h-7 w-7" />,
        },
    ];

    const advantageTable = [
        {
            feature: "Per-Flower Bee Visits",
            technology: "Acoustic sensors count individual bee visits at collection points across the field.",
            benefit: "Exact pollination efficacy measurement based on real visit counts instead of estimates.",
            icon: <Activity className="h-5 w-5" />,
        },
        {
            feature: "Sound Spectrum (FFT)",
            technology: "The BeeYield PLIP device captures acoustic signatures (up to 3 kHz) to distinguish bee flight from ambient noise.",
            benefit: "Prevents swarming losses and identifies queenless colonies before visual inspection.",
            icon: <Mic className="h-5 w-5" />,
        },
        {
            feature: "Forage Rate Tracking",
            technology: "Continuous monitoring of pollinator activity rates across different field zones.",
            benefit: "Time nutrient sprays and interventions around peak pollination for maximum yield.",
            icon: <BarChart3 className="h-5 w-5" />,
        },
        {
            feature: "Coverage Mapping",
            technology: "Spatial overlay showing pollination density and identifying cold spots in real-time.",
            benefit: "Adjust hive placement mid-season to eliminate coverage gaps and boost yields.",
            icon: <MapPin className="h-5 w-5" />,
        },
        {
            feature: "Battery & Solar Status",
            technology: "Device battery level and solar charging status monitored continuously for proactive maintenance.",
            benefit: "Plan logistics and maintenance proactively with continuous operation via the solar add-on.",
            icon: <Zap className="h-5 w-5" />,
        },
    ];

    return (
        <BeeYieldPageShell className="bg-background text-foreground overflow-x-clip">
            <SEO
                title="In-Land Pollination Platform & Field Maps"
                description="Track where bees fly across your farm, spot pollination cold spots early, and monitor hive weight and weather live with BeeYield's In-Land Pollination Platform."
                keywords="in-land pollination, bee flight map, PLIP hive scale, orchard coverage mapping, precision pollination platform Kenya, BeeYield"
                url="/in-land-pollination"
                image="/images/beehub/apiary-lavender.jpg"
                breadcrumbs={[
                    { name: "Home", path: "/" },
                    { name: "In-Land Pollination", path: "/in-land-pollination" },
                ]}
                faqs={PAGE_FAQS}
                schema={{
                    "@context": "https://schema.org",
                    "@type": "SoftwareApplication",
                    "name": "BeeYield In-Land Pollination Platform",
                    "applicationCategory": "AgriculturalTechnologyApplication",
                    "operatingSystem": "Web, iOS, Android",
                    "description": "In-land pollination platform delivering field coverage maps, live hive weight and weather windows, and frames-per-acre planning for farms and apiaries.",
                    "provider": {
                        "@type": "Organization",
                        "name": "BeeYield",
                        "url": "https://www.beeyield.com"
                    }
                }}
            />

            {/* ═══════════════════════════════════════════════════════════════
          HERO SECTION
      ═══════════════════════════════════════════════════════════════ */}
            <section className="relative pt-24 pb-16 sm:pt-32 sm:pb-24 lg:pt-40 lg:pb-32 overflow-hidden border-b border-neutral-100">
                <div className="absolute inset-0">
                    <img src={BEEHUB_APIARY_HERO} alt="BeeYield PLIP devices deployed in a flowering apiary for field pollination monitoring" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-b from-white/92 via-white/85 to-white/96" />
                </div>
                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
                        <motion.img
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            src={LOGO}
                            alt="BeeYield precision pollination logo"
                            className="h-16 sm:h-24 md:h-36 w-auto mb-8 sm:mb-12 drop-shadow-2xl"
                        />
                        <Badge className="mb-6 bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full backdrop-blur-sm">
                            In-Land Technology
                        </Badge>
                        <motion.h1
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 tracking-tight leading-[1.08] text-neutral-900"
                        >
                            Pollination Land <br />
                            <span className="text-beeyield-green">Insight Platform</span>
                        </motion.h1>
                        <motion.p
                            data-aeo-summary="true"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2 }}
                            className="text-base sm:text-lg md:text-xl text-neutral-700 font-normal leading-relaxed mb-8 sm:mb-10 max-w-2xl mx-auto"
                        >
                            PLIP delivers key in-land data on per-flower bee visits to evaluate pollination efficacy. See how many bees are actually pollinating your crop and get data in real time.
                        </motion.p>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.3 }}
                            className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto justify-center"
                        >
                            <Button
                                size="lg"
                                className="h-12 w-full sm:w-auto sm:min-w-[220px] shadow-xl shadow-beeyield-green/25"
                                onClick={() => document.getElementById('in-land-form')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Book Pollination Service <ArrowRight className="h-4 w-4" />
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                className="h-12 w-full sm:w-auto sm:min-w-[220px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50 shadow-sm"
                                asChild
                            >
                                <Link to="/precision-pollination"><Play className="h-4 w-4" /> View Hive Sensors</Link>
                            </Button>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
          WHAT IS PLIP: NARRATIVE + TIMOTHY NDUVA QUOTE
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-16 sm:py-24 lg:py-32 relative overflow-hidden bg-white">
                <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-neutral-100 to-transparent" />
                <div className="container mx-auto px-4 sm:px-6">
                    <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
                        <motion.div
                            initial={{ opacity: 0, x: -30 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            className="relative"
                        >
                            <figure className="rounded-2xl overflow-hidden shadow-lg border border-neutral-200 bg-white">
                                <div className="aspect-[4/3] overflow-hidden bg-neutral-100 group">
                                    <img
                                        src={BEEHUB_DEPLOYED}
                                        alt="BeeYield PLIP electronic hive scale deployed on an active Kenyan honey bee colony"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    />
                                </div>
                                <figcaption className="p-5 sm:p-8 bg-[#F9F7F2] border-t border-neutral-200">
                                    <div className="flex items-center gap-3 mb-3">
                                        <Quote className="w-5 h-5 text-beeyield-green shrink-0 fill-beeyield-green/20" />
                                        <div className="h-0.5 w-10 bg-beeyield-green" />
                                        <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">Timothy Nduva • Founder, Chief AI Officer &amp; CEO</span>
                                    </div>
                                    <p className="text-neutral-900 text-base sm:text-lg font-bold leading-relaxed tracking-tight italic">
                                        “Pollination is mission-critical to fruit production, but it is still too often managed through assumption. Our goal is to make precision pollination scalable across crops and useful as a day-to-day production tool.”
                                    </p>
                                    <div className="mt-4 flex items-center gap-3 pt-3 border-t border-neutral-200">
                                        <img src={TIMOTHY_PHOTO} alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield" className="w-10 h-10 rounded-full object-cover border-2 border-beeyield-green/40 shadow-sm shrink-0" />
                                        <div>
                                            <div className="font-bold text-neutral-900 text-sm flex flex-wrap items-center gap-2">
                                                Timothy Nduva
                                                <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">Founder, Chief AI Officer &amp; CEO</span>
                                            </div>
                                            <div className="text-xs text-neutral-600">BeeYield Precision Pollination</div>
                                        </div>
                                    </div>
                                </figcaption>
                            </figure>
                        </motion.div>

                        <div className="space-y-8 sm:space-y-10">
                            <div>
                                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-semibold text-xs">
                                    In-Land Solution
                                </Badge>
                                <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                                    PLIP. <br />
                                    <span className="text-beeyield-green">BeeYield's In-Land Solution</span>
                                </h2>
                                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mb-5">
                                    BeeYield's Pollination Land Insight Platform (PLIP) measures bee activity in crops. You see how many bees are <strong className="text-neutral-900">actually pollinating your crop</strong> and get data in real time so you can act on it.
                                </p>
                                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                                    Accurate information about forage rates allows for real-time responses. You can see actual pollinator visits on the flower, efficiency of the pollination process, and data on synchronized bloom, <strong className="text-neutral-900">all in real-time</strong>.
                                </p>
                            </div>

                            <div className="grid gap-6 pt-2">
                                <div className="flex items-start gap-4 sm:gap-6 group">
                                    <div className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-200 flex items-center justify-center group-hover:bg-beeyield-green group-hover:border-beeyield-green transition-all shadow-sm">
                                        <Signal className="w-6 h-6 text-beeyield-green group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg sm:text-xl font-bold text-neutral-900 tracking-tight mb-1.5">We Can Hear Bees!</h3>
                                        <p className="text-sm sm:text-base text-neutral-600 font-normal leading-relaxed">Our outdoor sensor features custom analysis that can distinguish a bee's acoustic signature from a tractor engine on the same frequency.</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4 sm:gap-6 group">
                                    <div className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-200 flex items-center justify-center group-hover:bg-amber-400 group-hover:border-amber-400 transition-all shadow-sm">
                                        <Map className="w-6 h-6 text-amber-600 group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg sm:text-xl font-bold text-neutral-900 tracking-tight mb-1.5">Visibility Into Every Land</h3>
                                        <p className="text-sm sm:text-base text-neutral-600 font-normal leading-relaxed">See actual pollinator visits on the flower, pollination efficiency, and synchronized bloom occurrence right from the PLIP dashboard.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>



            {/* ═══════════════════════════════════════════════════════════════
          HOW IT WORKS GRID + PRODUCT SHOWCASE
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-16 sm:py-24 lg:py-32 bg-neutral-50/50 border-y border-neutral-100 relative">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-[0.02] pointer-events-none" />
                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    <div className="text-center mb-14 sm:mb-20">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Core Technology
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">How Does PLIP Work?</h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                            BeeYield's PLIP device is a smart hive scale with a built-in cellular modem. It weighs the hive, measures temperature, humidity and bee sound, and sends the data automatically to the BeeYield Dashboard. Combined with outdoor acoustic sensors, it delivers per-flower visit analytics.
                        </p>
                    </div>

                    {/* Product showcase grid: Queen detail + Sense unit */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 mb-14 sm:mb-20 max-w-4xl mx-auto">
                        <motion.figure
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="rounded-2xl overflow-hidden border border-neutral-200 shadow-sm bg-white group"
                        >
                            <div className="aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img src={BEEHUB_QUEEN_DETAIL} alt="BeeYield PLIP electronic hive scale with sensors, solar MPPT module, and weatherproof cables" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                            </div>
                            <figcaption className="p-5 sm:p-6 bg-white border-t border-neutral-100">
                                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none text-[11px] font-bold px-3 py-1 rounded-lg mb-3">BeeYield PLIP Device</Badge>
                                <p className="text-sm text-neutral-600 font-medium leading-relaxed">Smart hive scale with LTE Cat-M1 / NB-IoT modem, 2×18650 batteries with solar MPPT charging, and up to 5 months autonomy.</p>
                            </figcaption>
                        </motion.figure>
                        <motion.figure
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="rounded-2xl overflow-hidden border border-neutral-200 shadow-sm bg-white group"
                        >
                            <div className="aspect-[4/3] overflow-hidden bg-neutral-100">
                                <img src={BEEHUB_SENSE_UNIT} alt="BeeYield Sense expansion sensor module for extra temperature and humidity monitoring" className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-700 p-6 bg-neutral-50" />
                            </div>
                            <figcaption className="p-5 sm:p-6 bg-white border-t border-neutral-100">
                                <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 text-[11px] font-bold px-3 py-1 rounded-lg mb-3">BeeYield Sense · Coming Soon</Badge>
                                <p className="text-sm text-neutral-600 font-medium leading-relaxed">Upcoming BeeYield expansion module with extra T/RH sensors, industrial inputs, and flexible field add-ons.</p>
                            </figcaption>
                        </motion.figure>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                        {howItWorks.map((item, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="bg-white p-5 sm:p-8 rounded-2xl border border-neutral-200/80 shadow-sm hover:shadow-md hover:border-beeyield-green/30 transition-all duration-500 group"
                            >
                                <div className="mb-6 inline-flex items-center justify-center p-4 bg-neutral-50 rounded-2xl group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green">
                                    {item.icon}
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-3 tracking-tight">{item.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {item.description}
                                </p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
          ADVANTAGE TABLE
      ═══════════════════════════════════════════════════════════════ */}
            <PlipDeviceSpecsSection />

            {/* Real BeeYield Field Media: IoT Devices & Makueni Farms */}
      
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 relative overflow-hidden border-y border-neutral-200/60">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-10 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-16 max-w-3xl mx-auto">
                        <Badge className="bg-beeyield-green/20 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Dashboard Features
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-4 text-neutral-900">
                            The PLIP <span className="text-beeyield-green">Advantage</span>
                        </h2>
                    </div>

                    <div className="max-w-6xl mx-auto space-y-4">
                        {/* Table Header */}
                        <div className="hidden md:grid md:grid-cols-3 gap-4 px-8 pb-4 border-b border-neutral-200">
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">Metric</span>
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">Technology Tracking</span>
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">In-Land Benefit</span>
                        </div>

                        {advantageTable.map((row, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 10 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.08 }}
                                className="grid md:grid-cols-3 gap-6 p-8 bg-white rounded-2xl border border-neutral-200/80 shadow-sm hover:shadow-md hover:border-beeyield-green/30 transition-all"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="h-10 w-10 shrink-0 rounded-xl bg-beeyield-green/20 flex items-center justify-center text-beeyield-green">
                                        {row.icon}
                                    </div>
                                    <span className="font-bold text-sm">{row.feature}</span>
                                </div>
                                <p className="text-neutral-600 text-sm leading-relaxed">{row.technology}</p>
                                <p className="text-beeyield-green text-sm leading-relaxed font-semibold">{row.benefit}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>


            {/* ═══════════════════════════════════════════════════════════════
          DASHBOARD SHOWCASE + BEEYIELD SYSTEM SCREENSHOT
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-white border-b border-neutral-100">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="text-center max-w-3xl mx-auto mb-14">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
                            Interactive Field Data
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                            Easy-to-Read <span className="text-beeyield-green">Dashboards</span>
                        </h2>
                        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                            Real-time Open-Meteo microclimate tracking, flight-window analytics, hourly weather curves, and verified apiary ledger yields, structured into clear, readable dashboards for growers and beekeepers.
                        </p>
                    </div>

                    {/* Dashboard Showcase Tab Switcher */}
                    <div className="flex flex-wrap gap-2 justify-center mb-8">
                        {INLAND_DASHBOARD_SCREENS.map((screen, idx) => (
                            <button
                                key={screen.id}
                                type="button"
                                onClick={() => setActiveInlandScreenIdx(idx)}
                                className={`min-h-[36px] px-4 py-2 rounded-full text-xs font-bold transition-all ${activeInlandScreenIdx === idx
                                        ? "bg-beeyield-green text-white shadow-md shadow-beeyield-green/20"
                                        : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                                    }`}
                            >
                                {screen.label}
                            </button>
                        ))}
                    </div>

                    {/* Full high-resolution easy to read dashboard screenshot presentation */}
                    <motion.div
                        key={currentInlandScreen.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4 }}
                        className="relative mx-auto max-w-5xl mb-14"
                    >
                        <div className="rounded-2xl overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white">
                            <div className="px-5 py-3 bg-neutral-100/80 border-b border-neutral-200/70 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-beeyield-orange/80" />
                                    <div className="w-3 h-3 rounded-full bg-amber-400/80" />
                                    <div className="w-3 h-3 rounded-full bg-emerald-400/80" />
                                </div>
                                <div className="text-xs font-mono text-neutral-500 font-medium">
                                    {currentInlandScreen.url}
                                </div>
                                <Badge className="bg-beeyield-green/15 text-beeyield-green border-none text-xs font-bold px-2.5 py-0.5">
                                    {currentInlandScreen.badge}
                                </Badge>
                            </div>
                            <div className="p-2 sm:p-4 bg-[#FAF9F5]">
                                <img
                                    src={currentInlandScreen.src}
                                    alt={currentInlandScreen.alt}
                                    className="w-full h-auto object-contain rounded-2xl"
                                />
                            </div>
                        </div>

                        {/* Floating badges */}
                        <div className="hidden sm:flex absolute -top-3 -right-3 bg-white rounded-2xl shadow-xl border border-neutral-100 px-4 py-2.5 items-center gap-2">
                            <CheckCircle className="h-4 w-4 text-beeyield-green" />
                            <span className="text-xs font-bold text-neutral-900">{currentInlandScreen.floatingBadge1}</span>
                        </div>
                        <div className="hidden sm:flex absolute -bottom-3 -left-3 bg-white rounded-2xl shadow-xl border border-neutral-100 px-4 py-2.5 items-center gap-2">
                            <Activity className="h-4 w-4 text-beeyield-green" />
                            <span className="text-xs font-bold text-neutral-900">{currentInlandScreen.floatingBadge2}</span>
                        </div>
                    </motion.div>

                    {/* Key dashboard capabilities breakdown */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-5xl mx-auto">
                        {[
                            {
                                title: "Live Microclimate",
                                desc: "Real-time 25°C ambient temperature, 58% humidity, and 10 km/h wind velocity at Kibwezi Apiary (-2.409°S, 37.967°E).",
                                icon: Thermometer,
                            },
                            {
                                title: "Flight Window Analytics",
                                desc: "Continuous detection of optimal foraging conditions with clear green status flags for precision pollination inspections.",
                                icon: Activity,
                            },
                            {
                                title: "Hourly & 5-Day Outlook",
                                desc: "Hourly microclimate forecast and 5-day safe foraging range tracking to time colony field releases perfectly.",
                                icon: BarChart3,
                            },
                            {
                                title: "Certified Yield Ledger",
                                desc: "140+ managed hives and 843.0 KG certified yield verified across 423 blockchain batches.",
                                icon: Shield,
                            },
                        ].map((item, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 15 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.08 }}
                                className="p-6 rounded-2xl bg-neutral-50/80 border border-neutral-100 hover:border-beeyield-green/30 transition-all space-y-2.5"
                            >
                                <div className="w-9 h-9 rounded-xl bg-beeyield-green/10 flex items-center justify-center text-beeyield-green">
                                    <item.icon className="w-5 h-5" />
                                </div>
                                <h3 className="font-bold text-neutral-900 text-sm">{item.title}</h3>
                                <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
          BEEHUB FEATURE SHOWCASE: "Gain time before the swarm"
      ═══════════════════════════════════════════════════════════════ */}
            <FeatureShowcaseSection />

            {/* ═══════════════════════════════════════════════════════════════
          CONTACT FORM
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-16 sm:py-24 lg:py-32 bg-neutral-50 relative overflow-hidden" id="in-land-form">
                <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-neutral-200 to-transparent" />
                <div className="container mx-auto px-4 sm:px-6">
                    <div className="max-w-2xl mx-auto bg-white p-5 sm:p-10 md:p-14 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.04)] border border-neutral-100">
                        <PollinationContactForm
                            type="in_land"
                            title="Try BeeYield In-Land in your fields"
                            description="Contact us to discuss how PLIP can give you visibility and accountability for your pollination experience."
                        />
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
          THE BEEYIELD DIFFERENCE (MOVED TO FOOTER)
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-20 bg-gradient-to-b from-[#fbf8ef] to-[#f4f7f4] text-neutral-900 relative overflow-hidden border-y border-neutral-200/60">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-10 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <motion.div
                        initial={{ opacity: 0 }}
                        whileInView={{ opacity: 1 }}
                        viewport={{ once: true }}
                        className="text-center mb-12"
                    >
                        <Badge className="bg-beeyield-green/20 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            The BeeYield Difference
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
                            Knowledge is power. <span className="text-beeyield-green">Data is even better.</span>
                        </h2>
                    </motion.div>

                    <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            whileInView={{ opacity: 1, scale: 1 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="bg-white/90 backdrop-blur-xl rounded-2xl border border-neutral-200 shadow-sm p-12 text-center group hover:shadow-md transition-all"
                        >
                            <div className="text-7xl md:text-8xl font-bold text-beeyield-green mb-4 tracking-tighter flex items-center justify-center">
                                <Calculator className="h-20 w-20 text-beeyield-green" />
                            </div>
                            <div className="h-1 w-16 bg-beeyield-green/30 mx-auto mb-6 rounded-full" />
                            <h3 className="text-xl font-bold mb-3">Precision Calculation</h3>
                            <p className="text-neutral-600 font-medium leading-relaxed text-sm">
                                Knowing the exact strength of every hive in your field means pollination can be calculated using a <strong className="text-neutral-900">frames-per-acre model</strong> for a far more precise outcome.
                            </p>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            whileInView={{ opacity: 1, scale: 1 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.2 }}
                            className="bg-white/90 backdrop-blur-xl rounded-2xl border border-neutral-200 shadow-sm p-12 text-center group hover:shadow-md transition-all"
                        >
                            <div className="text-7xl md:text-8xl font-bold text-amber-400 mb-4 tracking-tighter flex items-center justify-center">
                                <Shield className="h-20 w-20 text-amber-400" />
                            </div>
                            <div className="h-1 w-16 bg-amber-400/30 mx-auto mb-6 rounded-full" />
                            <h3 className="text-xl font-bold mb-3">Financial Prudence</h3>
                            <p className="text-neutral-600 font-medium leading-relaxed text-sm">
                                It's accurate, efficient, and cost-effective. You <strong className="text-neutral-900">stop paying for "boxes"</strong> and start paying for actual pollination power.
                            </p>
                        </motion.div>
                    </div>
                </div>
            </section>


            <WhatWeStandForSection />

            {/* ═══════════════════════════════════════════════════════════════
          CUSTOMER SUCCESS
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-16 sm:py-24 bg-white relative overflow-hidden line-bottom border-y border-neutral-100">
                <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center">
                    <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-8">
                        We Don’t Succeed <span className="text-beeyield-green">Unless You Succeed</span>
                    </h2>
                    <img
                        src={TIMOTHY_PHOTO}
                        alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield"
                        className="w-28 h-28 rounded-full object-cover mx-auto mb-6 border-4 border-beeyield-green/30 shadow-lg"
                    />
                    <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mb-8">
                        We want our partnership with you to be as smooth and stress free as possible. Meet Timothy Nduva, Founder, Chief AI Officer &amp; CEO; his team is ready to provide you with all the help you need, from onboarding to making sure all your contract paperwork is buttoned up.
                    </p>
                    <p className="text-base sm:text-lg text-neutral-900 font-semibold mb-8">
                        Get in touch for any reason at all: <a href="mailto:info@beeyield.com" className="text-beeyield-green hover:underline">info@beeyield.com</a>
                    </p>
                    <p className="text-sm sm:text-base text-muted-foreground leading-relaxed border-t border-neutral-100 pt-8">
                        With PLIP you can compare the impact of pollination activity among different genetic strains of the same varietal, filter by different production practices and treatments, and track and correlate output rates, quality levels and germination rates.
                    </p>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
          FINAL CTA
      ═══════════════════════════════════════════════════════════════ */}
            <section className="py-16 sm:py-24 lg:py-32 bg-gradient-to-b from-[#f0f7f0] to-[#e8f4e8] text-center relative overflow-hidden border-t border-emerald-100">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-10 pointer-events-none" />
                <div className="container mx-auto px-4 sm:px-6 max-w-3xl relative z-10">
                    <Badge className="bg-beeyield-green/20 text-beeyield-green border-none mb-8 px-5 py-2 font-semibold text-xs rounded-full">
                        Ready to Transform Your Land?
                    </Badge>
                    <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold mb-6 sm:mb-8 text-neutral-900 tracking-tight">Ready to get more from your land?</h2>
                    <p className="text-base sm:text-xl text-neutral-600 mb-10 sm:mb-12 font-medium max-w-xl mx-auto leading-relaxed">
                        Start getting actionable data on your pollination efficacy today. Fill in some basic information and we'll be in touch shortly.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center w-full sm:w-auto">
                        <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[220px] shadow-xl shadow-beeyield-green/25" asChild>
                            <Link to="/contact">Contact Us Today <ArrowRight className="h-4 w-4" /></Link>
                        </Button>
                        <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[220px] border-beeyield-green/30 bg-white text-neutral-900 hover:bg-white hover:border-beeyield-green" asChild>
                            <Link to="/precision-pollination">Explore In-Hive Solution <ChevronRight className="h-4 w-4" /></Link>
                        </Button>
                    </div>
                </div>
            </section>
            <PageFaqSection faqs={PAGE_FAQS} />
        </BeeYieldPageShell>
    );
};

export default InLandPollination;
