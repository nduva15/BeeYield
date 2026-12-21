import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, Circle, Marker, Popup, Tooltip, Polyline } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import {
    Activity,
    Shield,
    Droplets,
    Quote, ArrowRight,
    CheckCircle,
    CheckCircle2,
    Sparkles,
    Leaf,
    Wifi,
    Thermometer,
    Cpu,
    Mic,
    MapPin,
    AlertTriangle,
    BarChart3,
    BellRing,
    Satellite,
    ShieldCheck,
    Target,
    HeartPulse,
    Microscope,
    Bug,
    Eye,
    BookOpen,
    Expand,
    BadgeDollarSign,
    Camera,
    Brain,
    Layers,
    MessageCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";

import { submitContactForm } from "@/services/contactService";
import { useToast } from "@/hooks/use-toast";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO, { type SEOBreadcrumb, type SEOFaqItem } from "@/components/SEO";
import { DISEASE_PSEO_PAGES } from "@/data/pseo/diseasesPseo";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import {
    AuthoritativeSourcesStrip,
    BEEYIELD_AUTHORITATIVE_SOURCES,
    ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import {
    FORM_CARD_CLASS,
    FORM_INPUT_CLASS,
    FORM_LABEL_CLASS,
    FORM_SUBMIT_BUTTON_CLASS,
    FORM_TEXTAREA_CLASS,
    FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";

import LOGO from "@/assets/Logo.png";

// BeeYield bee health & real field inspection images (public/images/diseases/)
const HIVE_INSPECTION_1 = "/images/diseases/hive-inspection-1.png";
const HIVE_INSPECTION_2 = "/images/diseases/hive-inspection-2.png";
const HIVE_INSPECTION_3 = "/images/diseases/hive-inspection-3.png";
const HIVE_INSPECTION_4 = "/images/diseases/hive-inspection-4.png";
const HIVE_INSPECTION_5 = "/images/diseases/hive-inspection-5.png";
const REAL_DEVICE_FIELD_PHOTO = "/images/story/bee-colony-device-wide.jpg";
const BEEYIELD_HEALTH_APP = "/images/diseases/apisense-app.png";

const SATELLITE_HEATMAP = "/images/diseases/satellite-heatmap.jpg";

const FIELD_INSPECTION_PHOTOS = [
    {
        src: "/images/diseases/hive-inspection-1.png",
        title: "In-Hive Sensor Deployment",
        subtitle: "Apisense in-hive VitalSensor installed vertically between brood frames",
        tag: "Active Data",
        detail: "Real-time gas & acoustic in-hive IoT device monitoring hive environment without disturbing colony routine."
    },
    {
        src: "/images/diseases/hive-inspection-2.png",
        title: "Live Colony & Comb Cluster",
        subtitle: "Active worker bee density and brood disease screening",
        tag: "Comb Vitality",
        detail: "Bees actively cluster and inspect around the non-invasive sensor casing with zero repellent behavior."
    },
    {
        src: "/images/diseases/hive-inspection-3.png",
        title: "Brood Health & Pathogen Screening",
        subtitle: "Early detection of Foulbrood, Varroa, and thermal anomalies",
        tag: "Disease Prevention",
        detail: "Continuous VOC and thermal gradient tracking detects stress signatures weeks before visible symptoms."
    },
    {
        src: "/images/diseases/hive-inspection-4.png",
        title: "Natural Honeycomb Integration",
        subtitle: "Natural wax comb drawn naturally along frame proximity",
        tag: "Biocompatible Design",
        detail: "Food-grade, non-reactive sensor housing preserves colony hygiene and propolis integrity."
    },
    {
        src: "/images/diseases/hive-inspection-5.png",
        title: "2026 Global Field Research",
        subtitle: "BeeYield precision pollination and bee disease research",
        tag: "Field Validated",
        detail: "Field-tested under real East African climatic conditions for resilient colony management."
    },
    {
        src: "/images/diseases/gateway-solar-node.png",
        title: "Autonomous Solar IoT Gateway",
        subtitle: "High-gain dual antenna LTE gateway with integrated solar harvest panel",
        tag: "Solar IoT Gateway",
        detail: "Off-grid transmission hub connecting up to 100 IoT devices across a commercial apiary with zero grid dependency."
    },
    {
        src: "/images/diseases/hive-scale-loadcell.png",
        title: "Precision Under-Hive Scale",
        subtitle: "Industrial load cell mounted below wooden hive floor for continuous weight tracking",
        tag: "Weight Data",
        detail: "Tracks daily honey accumulation, nectar flow dynamics, robbing events, and colony biomass in real time."
    },
    {
        src: "/images/apiary/beeyield-apiary-06.jpg",
        title: "Tree Trunk Predator Guard Sheet",
        subtitle: "Corrugated metal shield wrapped around acacia trunk",
        tag: "Predator Defense",
        detail: "Galvanized tin sheet prevents climbing pests like honey badgers (Mellivora capensis), safari ants, and termites from reaching canopy hives."
    },
    {
        src: "/images/apiary/beeyield-apiary-21.jpg",
        title: "Heavy-Gauge Pest Barrier",
        subtitle: "Full-circumference trunk shield defending apiary trees",
        tag: "Biosecurity",
        detail: "Field-tested physical barrier eliminating climbing predator intrusions across 5+ years of savannah operations."
    },
    {
        src: "/images/apiary/beeyield-apiary-34.jpg",
        title: "Anti-Termite Elevated Stand",
        subtitle: "Zinc-collared timber poles for Langstroth hives",
        tag: "Termite Barrier",
        detail: "Mechanical barrier protecting timber hive bodies from destructive ground termites and damp soil pathogen transmission."
    },
    {
        src: "/images/diseases/hive-comb-inspection-6.png",
        title: "Acoustic Diagnostic Sampling",
        subtitle: "High-fidelity audio sampling for swarm, stress, and queenlessness detection",
        tag: "Acoustic AI",
        detail: "Analyzes colony buzzing frequencies to detect pre-swarm piping and defensive agitation days in advance."
    },
    {
        src: "/images/diseases/hive-comb-inspection-7.png",
        title: "Comb Disease Detection",
        subtitle: "Early brood pathology screening on drawn comb frames",
        tag: "Disease Detection",
        detail: "Sensor-equipped frames enable early identification of American Foulbrood, chalkbrood, and Varroa-related brood abnormalities."
    },
    {
        src: "/images/diseases/hive-comb-inspection-8.png",
        title: "Top-Down Multi-Frame Coverage",
        subtitle: "Broad-spectrum colony monitoring for commercial precision pollination",
        tag: "Precision Pollination",
        detail: "Verified frames-per-acre strength and continuous pollination performance throughout the crop flowering window."
    }
];

// Real Desktop Platform Telemetry Screens
const REAL_APP_SCREENS = [
    {
        src: "/images/dashboard/dashboard-hive-telemetry.png",
        width: 1024,
        height: 353,
        tabLabel: "In-Hive Data",
        title: "Active Colony Biometrics & Data",
        subtitle: "Acoustic Audits • Varroa Screening • East African Pest Defense",
        badge: "Biometric Guard",
        detail: "Real-time acoustic health index, brood chamber temperature and humidity sensors, colony weight scales, and early disturbance alerts for Varroa destructor, small hive beetle (Aethina tumida), wax moth, Dorylus safari ants, and honey badgers."
    },
    {
        src: "/images/dashboard/dashboard-beeyield-ai.png",
        width: 940,
        height: 672,
        tabLabel: "BeeYield AI",
        title: "BeeYield AI Disease & Diagnostic Assistant",
        subtitle: "Global Apiculture Knowledge System",
        badge: "AI Pathogen Engine",
        detail: "Trained on thousands of apicultural studies for immediate diagnosis of Varroa destructor, Colony Collapse Disorder, foulbrood, and treatment protocols."
    },
    {
        src: "/images/dashboard/dashboard-microclimate-forecast.png",
        width: 678,
        height: 339,
        tabLabel: "Microclimate",
        title: "Hourly Microclimate & 5-Day Forecast",
        subtitle: "Hyper-Local Brood & Flight Conditions",
        badge: "Weather Curves",
        detail: "Hourly microclimate monitoring with 5-day predictive forecasts to identify optimal foraging windows and prevent thermal stress."
    },
    {
        src: "/images/dashboard/dashboard-hive-directory.png",
        width: 1024,
        height: 364,
        tabLabel: "Hive Directory",
        title: "Apiary Colony Registry & FrameSense",
        subtitle: "Frame Counts • Harvest Ledgers • Syrup Feeds",
        badge: "Field Operations",
        detail: "Live registry of Langstroth hives tracking honey batches harvested (16 kg / 8 batches), frame counts, syrup feeding, and FrameSense AI."
    },
    {
        src: "/images/dashboard/dashboard-apiary-tasks.png",
        width: 1024,
        height: 279,
        tabLabel: "Field Tasks",
        title: "Apiary Field Tasks & Scheduled Workflows",
        subtitle: "Colony Feeding • Mite Treatments • Super Rotations",
        badge: "Task Automation",
        detail: "Priority-queued field tasks for scheduling colony feedings, scheduled mite treatments, super box additions, and routine apiary care."
    },
    {
        src: "/images/dashboard/dashboard-commerce-integrations.png",
        width: 1024,
        height: 370,
        tabLabel: "Integrations",
        title: "Commercial & Compliance Integrations",
        subtitle: "Shopify • QuickBooks Online • KRA eTIMS",
        badge: "Commercial Sync",
        detail: "Automated sync for selling honey, wax, and nucs directly connected to Shopify stores, QuickBooks accounting, and tax compliance."
    }
];

// Map Data
const getHubIcon = () => {
    const color = '#10b981'; // BeeYield Green for HQ
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="${color}" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0px 4px 12px ${color}90);">
            <polygon points="3 11 22 2 13 21 11 13 3 11"/>
        </svg>
    `;
    return L.divIcon({
        className: "bg-transparent border-none",
        html: svg,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
    });
};

const getSatIcon = (status: string) => {
    const color = status === 'Warning' ? '#E67A2E' : '#f59e0b'; // Amber for standard to match the screenshot vibe
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="${color}" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0px 4px 8px ${color}80); transform: rotate(-45deg);">
            <polygon points="3 11 22 2 13 21 11 13 3 11"/>
        </svg>
    `;
    return L.divIcon({
        className: "bg-transparent border-none",
        html: svg,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
    });
};

const kibweziHub = { name: "Kibwezi HQ", lat: -2.4167, lng: 37.9667 };

const satellites = [
    { id: "API-01", lat: -2.3867, lng: 37.9567, status: "Active" },
    { id: "API-02", lat: -2.4367, lng: 37.9867, status: "Active" },
    { id: "API-03", lat: -2.4067, lng: 37.9167, status: "Warning" },
    { id: "API-04", lat: -2.4467, lng: 37.9467, status: "Active" },
    { id: "API-05", lat: -2.3967, lng: 37.9967, status: "Active" },
    { id: "API-06", lat: -2.4267, lng: 37.9967, status: "Active" },
    { id: "API-07", lat: -2.4367, lng: 37.9267, status: "Active" },
    { id: "API-08", lat: -2.3767, lng: 37.9767, status: "Active" },
    { id: "API-09", lat: -2.4567, lng: 37.9667, status: "Active" }
];

const DISEASE_BREADCRUMBS: SEOBreadcrumb[] = [
    { name: "Home", path: "/" },
    { name: "Bee Diseases & Health", path: "/diseases" },
];

const Diseases = () => {
    const { toast } = useToast();
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [activePhotoIdx, setActivePhotoIdx] = useState(0);
    const [activeAppScreenIdx, setActiveAppScreenIdx] = useState(0);
    const [isGalleryPlaying, setIsGalleryPlaying] = useState(true);

    useEffect(() => {
        if (!isGalleryPlaying) return;
        const timer = setInterval(() => {
            setActivePhotoIdx((prev) => (prev + 1) % FIELD_INSPECTION_PHOTOS.length);
        }, 4000);
        return () => clearInterval(timer);
    }, [isGalleryPlaying]);
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        phone: "+254",
        message: ""
    });

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            // Split name into first/last for backend consistency
            const nameParts = formData.name.trim().split(/\s+/);
            const first_name = nameParts[0] || "";
            const last_name = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "Unknown";

            const response = await submitContactForm({
                first_name,
                last_name,
                email: formData.email,
                phone: formData.phone,
                city: "Nairobi",
                state: "Nairobi",
                country: "Kenya",
                inquiry_type: "diseases",
                topic: "BeeYield Colony Health & Disease Detection Inquiry",
                message: formData.message
            });

            toast({
                title: "✅ Inquiry Sent!",
                description: response?.message || "We've received your message and will get back to you soon.",
            });

            setSubmitted(true);
            setFormData({
                name: "",
                email: "",
                phone: "+254",
                message: ""
            });
        } catch (error) {
            console.error(error);
            toast({
                title: "Submission Failed",
                description: "There was an error sending your message. Please try again.",
                variant: "destructive"
            });
        } finally {
            setLoading(false);
        }
    };

    /* ── Data Arrays ────────────────────────────────────── */

    const howItWorks = [
        {
            title: "Pheromone & Gas Signals",
            description: "Apisense VitalSensor, deployed by BeeYield as part of our partnership, continuously analyzes pheromone-related signals and air composition inside the hive, tracking volatile organic compounds (VOCs), CO₂, and NOx without disturbing the colony.",
            icon: <Thermometer className="h-7 w-7" />,
        },
        {
            title: "Bioacoustic & Hive Data",
            description: "Integrated bioacoustic microphones decode colony sounds to reveal behavioral shifts and stress early, while hive scales monitor honey yield and external conditions.",
            icon: <Mic className="h-7 w-7" />,
        },
        {
            title: "Geospatial & Satellite Data",
            description: "BeeYield fuses hive data with environmental, geospatial, and satellite-derived data to map temperature, humidity, weather shifts, and local forage availability.",
            icon: <Satellite className="h-7 w-7" />,
        },
        {
            title: "Ceba AI Analytics",
            description: "Biological Intelligence combines in-hive signals, satellite data, frame inspection photos, and beekeeper notes into one clear view, detecting Foulbrood, Nosema, and Varroa early.",
            icon: <Cpu className="h-7 w-7" />,
        },
    ];

    const pollinationAdvantages = [
        {
            title: "Strategic & Safe Hive Placement",
            description: "By combining satellite data analysis and interactive risk maps, BeeYield gains a precise understanding of the environmental conditions surrounding each apiary. This enables field teams to place hives in locations with the lowest disease risk and highest forage potential, strengthening BeeYield's precision pollination model.",
            icon: <MapPin className="h-7 w-7" />,
            badge: "Precision Placement",
        },
        {
            title: "Reduced Chemical Intervention",
            description: "Because Apisense VitalSensor and Ceba AI detect colony diseases at their earliest stages, beekeepers can drastically reduce the need for heavy chemical treatments. This lowers apiary management costs and keeps pollination natural and safe for bees and the surrounding agricultural ecosystem.",
            icon: <Droplets className="h-7 w-7" />,
            badge: "Natural Pollination",
        },
        {
            title: "Instant Alerts & Actionable Guidance",
            description: "BeeYield's apiary managers receive instant mobile notifications the moment a risk is detected. The BeeYield platform provides a clear diagnosis and actionable treatment recommendations, enabling rapid response against threats like Foulbrood, Nosema, or Varroa and protecting the entire apiary.",
            icon: <BellRing className="h-7 w-7" />,
            badge: "Real-Time Response",
        }
    ];

    const advantageTable = [
        {
            feature: "VitalSensor Bio-Signals",
            technology: "Monitors pheromone-related hive signals (VOCs, CO₂, NOx) and bioacoustics to screen for early signs of Foulbrood, Varroa, and Nosema—reporting up to 95% recognition accuracy in laboratory validation (Stasiowska et al., Sensors 2026; doi:10.3390/s26227162), alongside active Makueni 2026 field trials.",
            benefit: "Helps field crews prioritize inspections so only strong, Tier 2-verified colonies are deployed to partner farms.",
            icon: <Wifi className="h-5 w-5" />,
        },
        {
            feature: "Geospatial & Satellite Data",
            technology: "Combines environmental, geospatial, and satellite-derived data to monitor weather shifts and forage availability.",
            benefit: "Guides BeeYield's precision hive placement, avoiding high-risk zones and optimizing field coverage.",
            icon: <Satellite className="h-5 w-5" />,
        },
        {
            feature: "Disease Spread Prediction",
            technology: "Ceba AI models pathogen spread risk across apiaries (up to 85% accuracy in Stasiowska et al., Sensors 2026 laboratory validation) before symptoms become visible.",
            benefit: "Protects the overall pollination workforce; flagged hives undergo COLOSS physical confirmation and targeted IPM before impacting neighboring colonies.",
            icon: <BarChart3 className="h-5 w-5" />,
        },
        {
            feature: "Ceba AI Alerts & Guidance",
            technology: "Fuses in-hive signals, BeeVision v3.0 / FrameSense v2 photos, BeeSound v5.0 audio, and beekeeper notes into clear Tier 1 screening alerts via Web (EN/SW/FI) and WhatsApp (EN/SW).",
            benefit: "Tells field teams what to check next and when to run a COLOSS 300-bee wash, reducing chemical use and operational downtime.",
            icon: <Target className="h-5 w-5" />,
        },
    ];

    const benefits = [
        {
            title: "Healthy Bees",
            description: "Detect the earliest warning signs of colony stress through real-time gas and acoustic analysis, enabling intervention well before symptoms become visible to the naked eye.",
            icon: <HeartPulse className="h-7 w-7" />,
            accent: "bg-amber-500/10 text-amber-700",
        },
        {
            title: "Safe Apiary",
            description: "Contain disease outbreaks at the source hive by leveraging predictive spread modeling, preventing cascading losses across the entire apiary operation.",
            icon: <ShieldCheck className="h-7 w-7" />,
            accent: "bg-emerald-500/10 text-emerald-600",
        },
        {
            title: "Knowledge & Guidance",
            description: "Receive AI-generated treatment protocols and step-by-step response plans whenever a threat is identified, turning complex diagnostics into clear, actionable decisions.",
            icon: <BookOpen className="h-7 w-7" />,
            accent: "bg-violet-500/10 text-violet-600",
        },
        {
            title: "Continuous Monitoring",
            description: "Access live colony data from any device, at any time. Track VOC levels, temperature, humidity, and hive weight around the clock without physically opening a single hive.",
            icon: <Eye className="h-7 w-7" />,
            accent: "bg-sky-500/10 text-sky-600",
        },
        {
            title: "Ease of Use",
            description: "Compact, non-invasive sensors clip directly onto the frame with no wiring, no calibration, and no disruption to the colony. Installation takes minutes, not hours.",
            icon: <Sparkles className="h-7 w-7" />,
            accent: "bg-amber-500/10 text-amber-600",
        },
        {
            title: "Scalability",
            description: "A single LTE gateway supports up to 100 sensor devices within a 30-meter range. Whether managing 5 hives or 500, the system scales with your operation.",
            icon: <Expand className="h-7 w-7" />,
            accent: "bg-indigo-500/10 text-indigo-600",
        },
        {
            title: "Reduced Chemical Use",
            description: "Pinpoint disease at its inception and apply targeted, minimal treatments instead of blanket chemical protocols, preserving the natural pollination ecosystem.",
            icon: <Leaf className="h-7 w-7" />,
            accent: "bg-lime-500/10 text-lime-600",
        },
        {
            title: "Lower Costs",
            description: "Cut operational overhead by replacing routine manual inspections with automated alerts. Fewer site visits, fewer lost colonies, and reduced treatment expenses.",
            icon: <BadgeDollarSign className="h-7 w-7" />,
            accent: "bg-teal-500/10 text-teal-600",
        }
    ];

    const aiCapabilities = [
        "Disease detection: analysis of hive signals and data allows early identification of diseases and rapid response",
        "Disease spread modeling: forecasts and risk maps",
        "Advanced data analytics: uncovering patterns and anomalies",
        "Action recommendations: suggestions regarding feeding, treatment, or honey harvesting",
        "Summaries and reports: automatically generated overviews based on hive data and observations",
    ];

    const pageFaqs: SEOFaqItem[] = [
        {
            question: "What is Apisense Biological Intelligence and how does BeeYield deploy it?",
            answer: "Biological Intelligence is Apisense's technology combining biocompatible in-hive sensing (VitalSensor), bioacoustics, and environmental data. As part of our partnership, BeeYield deploys Apisense sensors alongside Ceba AI across East African colonies to spot health risks before problems become visible."
        },
        {
            question: "What is the difference between Apisense VitalSensor and Ceba AI?",
            answer: "Apisense VitalSensor, deployed in our hives through the BeeYield × Apisense partnership, sits inside the hive to continuously monitor pheromone-related signals, bioacoustic soundscapes, and microclimate conditions without unnecessary disturbance. Ceba AI brings together those in-hive signals, satellite data, frame inspection photos, and beekeeper notes in one clear view to provide early disease risk detection and actionable recommendations."
        },
        {
            question: "How accurate is BeeYield in detecting bee diseases and predicting spread?",
            answer: "Apisense VitalSensor deployed by BeeYield and paired with Ceba AI acts as a Tier 1 non-invasive screening aid for Foulbrood, Nosema, and Varroa risk patterns. Published laboratory validation (Stasiowska et al., Sensors 2026; doi:10.3390/s26227162) reported up to 95% accuracy in disease recognition and up to 85% accuracy in spread prediction; BeeYield conducts ongoing Makueni 2026 field trials and requires Tier 2 COLOSS BEEBOOK physical confirmation (such as a 300-bee alcohol/soap wash) before treatment."
        },
        {
            question: "How does BeeYield Colony Health Intelligence benefit precision pollination?",
            answer: "Healthy, strong colonies are fundamental to effective pollination, and pollination is fundamental to resilient agriculture. By uniting BeeYield's Colony Health Intelligence and Pollination Intelligence across our field operations, our teams detect threats earlier, place hives strategically using environmental risk maps, and deploy only vigorous colonies to partner farms."
        },
        {
            question: "Is the BeeYield monitoring system resistant to harsh weather conditions?",
            answer: "When installed according to instructions, Apisense in-hive sensors deployed through BeeYield are engineered for demanding field environments and resist moisture, rain, heat, and extreme temperatures across East African and commercial orchard climates."
        },
        {
            question: "Can I pilot BeeYield Colony Health in my apiary before full deployment?",
            answer: "Yes. Through BeeYield's participation in the 2026 Apisense Global Field Research program, commercial apiaries and partner farms can pilot Apisense VitalSensor and Ceba AI in live honey bee colonies and experience early disease detection in action."
        },
        {
            question: "Why does the system combine in-hive signals with satellite data and inspection photos?",
            answer: "Every colony leaves traces of its condition in the air inside the hive (pheromone-related signals and VOCs), in its sound, on its brood frames, and in the surrounding environment. Combining in-hive sensors, frame inspection photos, beekeeper notes, and satellite-derived weather and forage data tells you why something is happening, what happens next, and what to do about it."
        },
        {
            question: "Why do Kenyan beekeepers lose 27.2% of colonies each season?",
            answer: "Varroa mites, brood diseases (Foulbrood, Chalkbrood), safari ants, heat stress, and queen loss weaken colonies silently inside the hive, often weeks before a manual inspection catches the problem."
        },
        {
            question: "How does BeeYield detect bee diseases early in the field?",
            answer: "BeeYield uses a two-tier diagnostic ladder: Tier 1 non-invasive AI screening via 24/7 Apisense VitalSensors, BeeVision v3.0 / BeeHealthAI + FrameSense v2 (4.9 mm 3-pass) smartphone photo screening, and BeeSound Edge Acoustics v5.0 (browser runtime v3.0), followed by mandatory Tier 2 COLOSS BEEBOOK confirmatory diagnostics (300-bee alcohol/soap wash, matchstick ropiness test, or veterinary lab verification) before applying organic IPM."
        },
        {
            question: "Does BeeYield use harsh synthetic chemicals during honey flow?",
            answer: "No. BeeYield follows honey-flow-safe organic IPM protocols (such as oxalic or formic acid or thymol only outside active supering, plus greased ant guards and comb rotation) to keep both bees and honey pure."
        },
    ];

    return (
        <BeeYieldPageShell className="bg-background text-foreground overflow-x-clip">
            <SEO
                title="Bee Disease Monitoring AI & Varroa Detection"
                description="Bee disease monitoring AI by BeeYield: detect Varroa, Foulbrood, Chalkbrood & Nosema early with BeeVision v3.0, BeeSound acoustics, VitalSensor & organic IPM."
                keywords="bee disease monitoring AI, AI bee health detection, BeeVision v3.0, BeeSound acoustics, Varroa mite AI detection Kenya, organic bee disease prevention, FrameSense v2, Apisense VitalSensor, foulbrood treatment, chalkbrood Nosema hive air, BeeHealthAI, protecting honey bees Africa, BeeYield"
                url="/diseases"
                modifiedTime="2026-12-21"
                image="/images/diseases/hive-inspection-1.png"
                breadcrumbs={DISEASE_BREADCRUMBS}
                faqs={pageFaqs}
            />

            {/* HERO SECTION: BeeYield Colony Health */}
            <section className="relative pt-12 pb-16 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28 overflow-hidden border-b border-neutral-100">
                {/* Hero background image */}
                <div className="absolute inset-0">
                    <img src={HIVE_INSPECTION_1} alt="BeeYield Apisense VitalSensor mounted inside a live honey bee hive frame during colony health inspection" width={461} height={1024} loading="eager" fetchPriority="high" decoding="async" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-b from-white/90 via-white/82 to-white/95" />
                </div>
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-5xl mx-auto mb-8">
                        <Breadcrumbs items={DISEASE_BREADCRUMBS} />
                    </div>
                    <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
                        <motion.img
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            src={LOGO}
                            alt="BeeYield Logo"
                            width={500}
                            height={500}
                            loading="eager"
                            decoding="async"
                            className="h-24 md:h-32 w-auto mb-10 drop-shadow-2xl"
                        />
                        <Badge className="mb-6 bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-[11px] rounded-full backdrop-blur-sm">
                            BeeYield Colony Health Intelligence • Protecting Honey Bees
                        </Badge>
                        <motion.h1
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="text-4xl md:text-6xl font-bold mb-6 tracking-tight text-neutral-900"
                        >
                            Turning Nature into <span className="text-beeyield-green">Intelligence</span>
                        </motion.h1>
                        <motion.p
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.15 }}
                            className="text-lg md:text-2xl font-semibold text-neutral-800 mb-5 max-w-3xl mx-auto"
                        >
                            Spot hive pests and disease weeks before colonies collapse.
                        </motion.p>
                        <motion.p
                            data-aeo-summary="true"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2 }}
                            className="text-base md:text-xl text-muted-foreground leading-relaxed mb-10 max-w-3xl mx-auto"
                        >
                            <strong className="text-neutral-900">BeeYield</strong> pairs in-hive sensors, phone photo &amp; sound AI, and local weather data so beekeepers catch Varroa mites, Foulbrood, Chalkbrood, and queen loss early, saving hives before harvest is lost.
                        </motion.p>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.3 }}
                            className="flex flex-col sm:flex-row sm:flex-wrap gap-3 justify-center w-full sm:w-auto mb-12"
                        >
                            <Button
                                size="lg"
                                className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green text-white font-bold rounded-xl hover:bg-beeyield-green-dark transition-all shadow-md shadow-beeyield-green/20"
                                onClick={() => document.getElementById('disease-guides')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Browse {DISEASE_PSEO_PAGES.length} Disease Guides <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                className="h-12 w-full sm:w-auto sm:min-w-[200px] border-emerald-200 bg-white/95 text-emerald-900 font-bold rounded-xl hover:bg-emerald-50 transition-all"
                                asChild
                            >
                                <Link to="/whatsapp">
                                    <MessageCircle className="mr-2 h-4 w-4 text-beeyield-green" />
                                    Ceba AI on WhatsApp
                                </Link>
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white/95 text-neutral-900 font-bold rounded-xl hover:bg-neutral-50 transition-all"
                                onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Join 2026 Research
                            </Button>
                        </motion.div>

                        {/* Partnership Telemetry Strip */}
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.35 }}
                            className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 w-full max-w-4xl"
                        >
                            {[
                                { value: "Up to 95%", label: "Disease recognition (Sensors 2026 lab validation)" },
                                { value: "Up to 85%", label: "Spread prediction (Sensors 2026 lab validation)" },
                                { value: "Tier 1 + Tier 2", label: "AI screening + COLOSS 300-bee wash confirmation" },
                                { value: "21 Live IoT", label: "20 Apisense + 1 PLIP station (Makueni 2026)" },
                            ].map((stat, idx) => (
                                <div
                                    key={idx}
                                    className="bg-white/90 backdrop-blur-md rounded-2xl border border-neutral-200/80 px-4 py-3.5 shadow-sm text-left"
                                >
                                    <div className="text-base sm:text-lg font-extrabold text-beeyield-green tracking-tight">{stat.value}</div>
                                    <div className="text-[11px] sm:text-xs font-medium text-neutral-600 leading-snug">{stat.label}</div>
                                </div>
                            ))}
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* ── 0. ALL 10 BEE DISEASE & PEST FIELD GUIDES (P0 HUB LINKS) ────── */}
            <section id="disease-guides" className="py-16 sm:py-24 bg-[#F9F7F2] border-b border-neutral-200/80">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                        <div className="max-w-3xl space-y-3">
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
                                East African Apiculture Field Reference · {DISEASE_PSEO_PAGES.length} Guides
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight">
                                Honey Bee Disease &amp; Pest <span className="text-beeyield-green">IPM Field Guides</span>
                            </h2>
                            <p className="text-base text-neutral-600 leading-relaxed">
                                Open any of our {DISEASE_PSEO_PAGES.length} COLOSS-aligned field guides for symptoms, Tier 1 AI sensor signatures, Tier 2 confirmatory checks, and East African <em>Apis mellifera scutellata</em> IPM protocols.
                            </p>
                        </div>
                        <Button
                            size="lg"
                            className="h-12 w-full sm:w-auto bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-xl shrink-0"
                            asChild
                        >
                            <Link to="/whatsapp">
                                <MessageCircle className="mr-2 h-4 w-4" />
                                Ask Ceba AI on WhatsApp (EN/SW)
                            </Link>
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {DISEASE_PSEO_PAGES.map((guide) => {
                            const riskBadgeClass =
                                guide.riskLevel === "CRITICAL"
                                    ? "bg-red-100 text-red-800 border-red-200"
                                    : guide.riskLevel === "HIGH"
                                        ? "bg-amber-100 text-amber-900 border-amber-200"
                                        : guide.riskLevel === "MEDIUM"
                                            ? "bg-yellow-100 text-yellow-900 border-yellow-200"
                                            : "bg-emerald-100 text-emerald-800 border-emerald-200";
                            return (
                                <Link
                                    key={guide.slug}
                                    to={`/diseases/${guide.slug}`}
                                    className="group rounded-2xl border border-neutral-200/90 bg-white p-6 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-4"
                                >
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                                                {guide.category}
                                            </span>
                                            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${riskBadgeClass}`}>
                                                {guide.riskLevel} RISK
                                            </span>
                                        </div>
                                        <div>
                                            <h3 className="text-lg font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                                                {guide.name}
                                            </h3>
                                            <p className="text-xs italic text-emerald-800 font-medium mt-0.5">
                                                {guide.scientificName}
                                            </p>
                                        </div>
                                        <p className="text-sm text-neutral-600 leading-relaxed line-clamp-3">
                                            {guide.summaryAnswer}
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green">
                                        Open IPM Guide
                                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                    </span>
                                </Link>
                            );
                        })}
                    </div>

                    {/* Explicit Tier 1 AI Screening vs Tier 2 COLOSS Clinical Disclosure */}
                    <div className="mt-8 rounded-2xl border border-amber-300/80 bg-amber-50/70 p-5 sm:p-6 flex flex-col md:flex-row items-start gap-4">
                        <div className="h-10 w-10 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div className="space-y-1.5 text-sm text-neutral-800 leading-relaxed">
                            <p className="font-bold text-neutral-900">
                                Clinical &amp; IPM Screening Disclosure (Tier 1 AI Screening vs Tier 2 COLOSS Confirmation)
                            </p>
                            <p>
                                Apisense VitalSensor, BeeVision v3.0 / BeeHealthAI + FrameSense v2 (4.9 mm 3-pass), and BeeSound Edge Acoustics v5.0 (browser runtime v3.0) are{" "}
                                <strong>Tier 1 non-invasive AI screening aids</strong>. They do{" "}
                                <strong>not</strong> replace <strong>Tier 2 COLOSS BEEBOOK confirmatory diagnostics</strong>—including the 300-bee alcohol/soap wash for <em>Varroa destructor</em>, matchstick ropiness test/microscopy for foulbrood, or accredited veterinary lab confirmation prior to miticide treatment or frame destruction. Published 95% recognition and 85% spread-prediction benchmarks (Stasiowska et al.,{" "}
                                <em>Sensors</em> 2026; doi:10.3390/s26227162) reflect{" "}
                                <strong>laboratory validation</strong> alongside BeeYield&apos;s ongoing Makueni 2026 field trials.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── 1. COLLABORATION ───────────────────────────────────────────── */}
            {/* ═══════════════════════════════════════════════════════════════
                PARTNERSHIP NARRATIVE
            ═══════════════════════════════════════════════════════════════ */}
            <section id="partnership" className="py-32 lg:py-48 relative overflow-hidden bg-white">
                <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-neutral-100 to-transparent" />
                <div className="container mx-auto px-4">
                    <div className="grid lg:grid-cols-2 gap-24 items-center">
                        <motion.div
                            initial={{ opacity: 0, x: -30 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            className="relative"
                        >
                            <div className="relative rounded-2xl overflow-hidden shadow-[0_32px_64px_-16px_rgba(0,0,0,0.12)] aspect-square bg-neutral-100 group">
                                <img
                                    src={HIVE_INSPECTION_2}
                                    alt="Apisense in-hive VitalSensor IoT device deployed inside active BeeYield beehive cluster"
                                    width={461}
                                    height={1024}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform"
                                    style={{ transitionDuration: '2000ms' }}
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-white/95 via-white/40 to-transparent" />
                                <div className="absolute bottom-6 left-6 right-6 sm:bottom-10 sm:left-10 sm:right-10 p-6 sm:p-8 bg-white/90 backdrop-blur-2xl rounded-2xl border border-neutral-200/80 shadow-xl">
                                    <div className="flex items-center gap-3 mb-4">
                                        <Quote className="w-5 h-5 text-emerald-600 shrink-0 fill-emerald-600/20" />
                                        <div className="h-0.5 w-10 bg-emerald-600" />
                                        <span className="text-xs sm:text-xs font-bold uppercase tracking-wider text-emerald-700">Timothy Nduva • Founder, Chief AI Officer & CEO</span>
                                    </div>
                                    <p className="text-neutral-900 text-base sm:text-lg md:text-xl font-bold leading-relaxed tracking-tight italic">
                                        “Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”
                                    </p>
                                    <div className="mt-4 flex items-center gap-3 pt-3 border-t border-neutral-200/60">
                                      <img src={TIMOTHY_PHOTO} alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield" width={1024} height={768} loading="lazy" decoding="async" className="w-9 h-9 rounded-full object-cover border-2 border-emerald-500 shadow-sm" />
                                      <div>
                                        <div className="font-bold text-neutral-900 text-sm flex items-center gap-2">
                                          Timothy Nduva
                                          <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold border border-emerald-300">Founder, Chief AI Officer & CEO</span>
                                        </div>
                                        <div className="text-xs text-neutral-500 font-medium">BeeYield Colony Health & Disease Defense</div>
                                      </div>
                                    </div>
                                </div>
                            </div>
                            {/* Decorative corners */}
                            <div className="absolute -top-6 -left-6 w-32 h-32 border-t-2 border-l-2 border-beeyield-green/20 rounded-tl-[3rem] -z-10" />
                            <div className="absolute -bottom-6 -right-6 w-32 h-32 border-b-2 border-r-2 border-amber-400/20 rounded-br-[3rem] -z-10" />
                        </motion.div>

                        <div className="space-y-10">
                            <div>
                                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
                                    BeeYield × Apisense Field Partnership
                                </Badge>
                                <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                                    Listening Inside the Hive <br />
                                    <span className="text-beeyield-green">to Protect Every Colony</span>
                                </h2>
                                <p className="text-lg text-muted-foreground leading-relaxed mb-5">
                                    At <strong className="text-neutral-900">BeeYield</strong>, dependable crop pollination starts with healthy bees. Our work centers on keeping African honeybee colonies thriving so East African farms see stronger, more predictable harvests.
                                </p>
                                <p className="text-lg text-muted-foreground leading-relaxed mb-5">
                                    As a <strong className="text-neutral-900">2026 Apisense Global Field Research Partner</strong>, we operate <strong className="text-neutral-900">21 live IoT units</strong> across Kenyan apiaries: <strong className="text-neutral-900">20 Apisense VitalSensors</strong> plus <strong className="text-neutral-900">1 BeeYield PLIP cellular field station</strong> (paired with 2 Intelligent Hives load-cell weight scales) alongside <strong className="text-neutral-900">Ceba AI</strong>, tested daily in real tropical orchard conditions.
                                </p>
                                <p className="text-base text-neutral-600 leading-relaxed font-medium">
                                    By uniting internal hive scent and gas readings, colony acoustics, comb inspection photos, and satellite weather context inside Ceba AI, field crews can spot hidden stress long before an outbreak spreads across the yard.
                                </p>
                            </div>

                            <div className="grid gap-6 pt-2">
                                <div className="flex items-start gap-5 group">
                                    <div className="h-14 w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-beeyield-green group-hover:border-beeyield-green transition-all shadow-sm">
                                        <Microscope className="w-6 h-6 text-beeyield-green group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-neutral-900 tracking-tight mb-2">Continuous inside-the-box monitoring</h3>
                                        <p className="text-neutral-500 font-medium leading-relaxed">Compact IoT devices sit quietly between brood frames, logging air chemistry, thermal stability, and colony soundscapes around the clock without disturbing the bees.</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-5 group">
                                    <div className="h-14 w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-amber-400 group-hover:border-amber-400 transition-all shadow-sm">
                                        <Shield className="w-6 h-6 text-amber-500 group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-neutral-900 tracking-tight mb-2">Fast action against colony threats</h3>
                                        <p className="text-neutral-500 font-medium leading-relaxed">Ceba AI screens live sensor streams and frame photos for early indicators of foulbrood, Nosema, and Varroa so keepers can verify and isolate affected hives before neighboring colonies are exposed.</p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-2">
                                <Button
                                    type="button"
                                    size="lg"
                                    onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
                                    className="h-12 w-full sm:w-auto sm:min-w-[220px] rounded-xl bg-beeyield-green text-white hover:bg-beeyield-green-dark font-bold shadow-md"
                                >
                                    Request Field Deployment <ArrowRight className="ml-2 w-4 h-4" />
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ───────────────────────────────────────────────────────────────
                EXECUTIVE VISION • TIMOTHY NDUVA STATEMENT ON COLONY HEALTH
            ─────────────────────────────────────────────────────────────── */}
            <section className="py-20 lg:py-28 bg-[#FAFAF8] text-neutral-900 relative overflow-hidden border-y border-neutral-200/80">
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-beeyield-green/5 via-transparent to-transparent pointer-events-none" />
                <div className="container mx-auto px-4 max-w-4xl relative z-10 text-center">
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.6 }}
                    >
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-beeyield-green/10 border border-beeyield-green/20 text-beeyield-green text-[11px] font-bold uppercase tracking-wide mb-8">
                            <Quote className="w-3.5 h-3.5 fill-beeyield-green/20" />
                            Executive Vision • Colony Health & Conservation
                        </div>
                        <blockquote className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-snug sm:leading-tight text-neutral-900 mb-10 max-w-3xl mx-auto italic">
                            “Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”
                        </blockquote>
                        <div className="flex items-center justify-center gap-4">
                            <img
                                src={TIMOTHY_PHOTO}
                                alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield in Kenya"
                                width={1024}
                                height={768}
                                loading="lazy"
                                decoding="async"
                                className="w-14 h-14 rounded-full object-cover border-2 border-beeyield-green shadow-xl"
                            />
                            <div className="text-left">
                                <div className="font-bold text-neutral-900 text-base sm:text-lg flex items-center gap-2">
                                    <cite className="not-italic">Timothy Nduva</cite>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Founder, Chief AI Officer & CEO
                                    </span>
                                </div>
                                <div className="text-xs sm:text-sm text-neutral-500 font-medium">
                                    BeeYield • Precision Pollination & Early Disease Detection
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </div>
            </section>

            {/* ── 2. THE PROBLEM ───────────────────────────────────────────── */}
            {/* THE PROBLEM: COLONY LOSSES IN KENYA, EAST AFRICA & AFRICA */}
            <section id="problem" className="py-16 sm:py-24 bg-[#FAFAF8] relative overflow-hidden border-y border-neutral-200/80">
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-12 sm:mb-16 max-w-3xl mx-auto">
                        <Badge className="bg-amber-500/10 text-amber-800 border-amber-200 mb-4 px-5 py-2 font-semibold text-xs uppercase tracking-wider rounded-full">
                            The Problem
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold tracking-tight mb-4 text-neutral-900">
                            Colony Losses in <span className="text-beeyield-green">Kenya, East Africa &amp; Africa</span>
                        </h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto rounded-full" />
                    </div>
                    <div className="grid md:grid-cols-3 gap-6 sm:gap-8 max-w-6xl mx-auto mb-12 sm:mb-16">
                        {[
                            {
                                region: "Kenya",
                                figure: "27.2%",
                                label: "of managed colonies lost in a single active season, the highest of the countries surveyed.",
                                source: "icipe-led survey, 2023/24 season (Cameroon, Ethiopia & Kenya)",
                            },
                            {
                                region: "East Africa",
                                figure: "Up to 66.4%",
                                label: "colony losses recorded in parts of Ethiopia, against 24.1% in Oromia, showing how severe regional losses can be.",
                                source: "COLOSS-based colony loss survey, Ethiopia (MDPI Insects)",
                            },
                            {
                                region: "Africa",
                                figure: "21.3%",
                                label: "overall colony loss rate across 41,761 colonies kept by 1,786 beekeepers in nine Sub-Saharan countries.",
                                source: "PLOS ONE multi-country survey, 2022/23 active season",
                            },
                        ].map((stat, index) => (
                            <motion.div
                                key={stat.region}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="bg-white p-10 rounded-2xl border border-neutral-200/80 shadow-sm text-center flex flex-col"
                            >
                                <span className="text-xs font-bold uppercase tracking-wide text-neutral-500 block mb-3">{stat.region}</span>
                                <h3 className="text-5xl lg:text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-amber-600 to-amber-800 mb-4 tracking-tight">{stat.figure}</h3>
                                <p className="text-neutral-600 text-sm leading-relaxed mb-4 flex-1">{stat.label}</p>
                                <p className="text-xs text-neutral-500 font-medium">Source: {stat.source}</p>
                            </motion.div>
                        ))}
                    </div>

            {/* THREAT CARDS */}
            <div className="grid md:grid-cols-3 gap-8 max-w-6xl mx-auto">
                <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="bg-white p-10 rounded-2xl border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-amber-200 transition-all duration-300 group">
                    <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                        <AlertTriangle className="h-7 w-7" />
                    </div>
                    <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Limited possibilities</h3>
                    <p className="text-neutral-500 leading-relaxed font-medium">Inspecting hives manually takes time and relies on proficiency in detecting signs of disease.</p>
                </motion.div>
                
                <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }} className="bg-white p-10 rounded-2xl border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-amber-200 transition-all duration-300 group">
                    <div className="w-14 h-14 bg-amber-50 text-amber-700 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                        <Activity className="h-7 w-7" />
                    </div>
                    <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Low detection rate</h3>
                    <p className="text-neutral-500 leading-relaxed font-medium">Bee diseases are often detected too late, which hinders effective treatment.</p>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 }} className="bg-white p-10 rounded-2xl border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-violet-200 transition-all duration-300 group">
                    <div className="w-14 h-14 bg-violet-50 text-violet-600 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                        <Bug className="h-7 w-7" />
                    </div>
                    <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Rising threat</h3>
                    <p className="text-neutral-500 leading-relaxed font-medium">Incidence of foulbrood, varroosis, and nosemosis is growing consistently.</p>
                </motion.div>
            </div>
                </div>
            </section>

            {/* ── 3. THE SOLUTION ───────────────────────────────────────────── */}
          {/* TURNING NATURE INTO INTELLIGENCE: BIOLOGICAL INTELLIGENCE FOUNDATION */}
      <section className="py-16 sm:py-24 bg-white relative overflow-hidden border-b border-neutral-100">
          <div className="container mx-auto px-4 relative z-10">
              <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 max-w-6xl mx-auto mb-16 items-stretch">
                  {/* Left Column: Resilient Agriculture Starts With Healthier Bees */}
                  <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      className="space-y-6"
                  >
                      <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider mb-2 inline-block">
                          BeeYield × Apisense Field Mission
                      </Badge>
                      <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 leading-tight">
                        The future of resilient agriculture starts with{" "}
                        <span className="text-beeyield-green">healthier bees.</span>
                      </h2>
                      <p className="text-base sm:text-lg text-muted-foreground leading-relaxed pt-2">
                        <strong className="text-neutral-900">BeeYield</strong> deploys <strong className="text-neutral-900">Apisense</strong> technology in the field as part of our partnership to tackle the real challenges beekeepers face every day, from protecting colony health to understanding what is happening deep inside the hive. Together, we bring Apisense&apos;s biological signals, environmental data, and AI into clear digital tools that turn complex hive data into timely action for bees.
                      </p>
                      <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                        This helps beekeepers and pollination teams understand what is happening earlier, detect risks before problems become visible, and make better-informed decisions.
                      </p>
                      <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                        Healthy, strong colonies are fundamental to effective pollination, and pollination is fundamental to agriculture and food production. Through our partnership with Apisense, BeeYield deploys this technology to both <strong className="text-neutral-900">understand colony health</strong> and <strong className="text-neutral-900">measure pollination performance</strong>.
                      </p>
                  </motion.div>
 
                  {/* Right Column: Biological Intelligence Foundation */}
                  <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.1 }}
                      className="space-y-6 bg-neutral-50 p-8 sm:p-10 rounded-2xl border border-neutral-100 h-full flex flex-col justify-center"
                  >
                      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 text-amber-700 text-xs font-bold uppercase tracking-wider w-fit">
                          <Brain className="h-3.5 w-3.5" />
                          Technology Foundation
                      </div>
                      <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 leading-tight">
                          Biological Intelligence, <br />
                          <span className="text-beeyield-green">powered by Apisense, deployed by BeeYield</span>
                      </h3>
                      <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                          <strong className="text-neutral-900">Biological Intelligence</strong> is Apisense&apos;s technology layer that connects living systems with data and AI. As part of our partnership, <strong className="text-neutral-900">BeeYield</strong> deploys Apisense&apos;s in-hive sensing alongside biological, acoustic, environmental, geospatial, and satellite-derived data, creating a continuously evolving picture of how honey bee colonies behave and thrive.
                      </p>
                      <div className="bg-white p-5 rounded-2xl border border-emerald-200/80 shadow-sm">
                          <p className="font-bold text-neutral-900 leading-relaxed flex items-start gap-3">
                              <Sparkles className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
                              <span>Biological Intelligence tells you why, what happens next, and what to do about it.</span>
                          </p>
                      </div>
                      <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                          Built on Apisense&apos;s foundation and deployed across BeeYield&apos;s apiaries as part of our partnership, <strong className="text-neutral-900">Colony Health Intelligence</strong> and <strong className="text-neutral-900">Pollination Intelligence</strong> translate this capability into real-world protection for bees and harvests.
                      </p>
                      
                      <div className="pt-2 flex flex-col sm:flex-row gap-3">
                          <Button size="lg" className="flex-1 bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-xl shadow-beeyield-green/20 transition-all rounded-xl font-bold" onClick={() => document.getElementById('partnership')?.scrollIntoView({ behavior: 'smooth' })}>
                              See VitalSensor & Ceba AI <ArrowRight className="ml-2 h-4 w-4" />
                          </Button>
                      </div>
                  </motion.div>
              </div>

              {/* FROM INTELLIGENCE TO IMPACT: TWO APPLICATIONS */}
              <div className="max-w-6xl mx-auto mb-12 sm:mb-20">
                  <div className="text-center mb-10">
                      <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider mb-3">
                          From Intelligence to Impact
                      </Badge>
                      <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 tracking-tight">
                          Two Real-World Applications Built on <span className="text-beeyield-green">Biological Intelligence</span>
                      </h3>
                  </div>
                  <div className="grid md:grid-cols-2 gap-6 sm:gap-8">
                      <motion.div
                          initial={{ opacity: 0, y: 20 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true }}
                          className="bg-gradient-to-br from-emerald-50/80 via-white to-white p-6 sm:p-10 rounded-[2rem] border border-emerald-200/70 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-6"
                      >
                          <div className="space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                  <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 bg-emerald-100/80 px-3 py-1 rounded-full">
                                      Protect Colony Health
                                  </span>
                                  <HeartPulse className="h-6 w-6 text-beeyield-green" />
                              </div>
                              <h4 className="text-2xl font-bold text-neutral-900 tracking-tight">Colony Health Intelligence</h4>
                              <p className="text-neutral-600 leading-relaxed">
                                  Through our official partnership with <strong className="text-neutral-900">Apisense</strong>, in-hive VitalSensor IoT devices monitor pheromone-related hive signals, air chemistry, brood microclimate, and colony acoustics around the clock, flagging early risk patterns of Foulbrood, Nosema, and Varroa before visible symptoms appear.
                              </p>
                          </div>
                          <div>
                              <Link
                                  to="/partners"
                                  className="inline-flex items-center gap-2 font-bold text-sm text-beeyield-green hover:text-emerald-700 transition-colors"
                              >
                                  Explore Our Apisense Partnership <ArrowRight className="h-4 w-4" />
                              </Link>
                          </div>
                      </motion.div>

                      <motion.div
                          initial={{ opacity: 0, y: 20 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true }}
                          transition={{ delay: 0.1 }}
                          className="bg-gradient-to-br from-amber-50/70 via-white to-white p-6 sm:p-10 rounded-[2rem] border border-amber-200/70 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-6"
                      >
                          <div className="space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                  <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800 bg-amber-100/80 px-3 py-1 rounded-full">
                                      Measure Pollination Performance
                                  </span>
                                  <Layers className="h-6 w-6 text-amber-600" />
                              </div>
                              <h4 className="text-2xl font-bold text-neutral-900 tracking-tight">In-Land Pollination (PLIP)</h4>
                              <p className="text-neutral-600 leading-relaxed">
                                  BeeYield&apos;s in-land <strong className="text-neutral-900">PLIP</strong> platform measures real-time bee foraging activity in partner orchards alongside bloom timing and local weather, connecting strong colonies to stronger harvests.
                              </p>
                          </div>
                          <div>
                              <Link
                                  to="/in-land-pollination"
                                  className="inline-flex items-center gap-2 font-bold text-sm text-amber-700 hover:text-amber-800 transition-colors"
                              >
                                  Explore BeeYield In-Land PLIP <ArrowRight className="h-4 w-4" />
                              </Link>
                          </div>
                      </motion.div>
                  </div>
              </div>
          </div>
      </section>

            {/* COLONY HEALTH OVERVIEW: VITALSENSOR & CEBA AI (REAL FIELD MEDIA) */}
            <section id="vitalsensor-overview" className="py-20 bg-[#FAFAF8] border-b border-neutral-200/80 relative overflow-hidden">
                <div className="container mx-auto px-4 max-w-6xl relative z-10">
                    <div className="grid lg:grid-cols-12 gap-8 items-stretch">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="lg:col-span-7 bg-white p-8 sm:p-10 rounded-2xl border border-neutral-200/80 shadow-sm flex flex-col justify-between gap-6"
                        >
                            <div className="space-y-5">
                                <h2 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                                    Understand colony health{" "}
                                    <span className="text-beeyield-green">before problems become visible</span>
                                </h2>
                                <p className="text-base text-neutral-700 leading-relaxed">
                                    <strong className="text-neutral-900">Apisense VitalSensor with Ceba AI</strong>, deployed by BeeYield, is an intelligent hive monitoring system built to help beekeepers detect threats before they spread through the apiary. It supports early recognition of risk patterns associated with serious colony threats, including <strong className="text-neutral-900">foulbrood, Nosema and Varroa</strong>, giving the beekeeper time to react when it matters most.
                                </p>
                                <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                                    Installed directly in the hive, <strong className="text-neutral-900">VitalSensor</strong> monitors key signals from the colony and its environment without unnecessary disturbance. <strong className="text-neutral-900">Ceba AI</strong> combines pheromone-related hive signals, bioacoustic data, satellite data, inspection photos and beekeeper notes as well as AI analysis in one clear view of colony condition.
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2">
                                {[
                                    { label: "Pheromone-related hive signals", icon: Layers },
                                    { label: "Bioacoustic data", icon: Mic },
                                    { label: "Satellite data", icon: Satellite },
                                    { label: "Inspection photos & notes", icon: Camera },
                                    { label: "Ceba AI analysis", icon: Brain },
                                ].map((sig) => (
                                    <span
                                        key={sig.label}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-50 border border-neutral-200/80 text-xs font-semibold text-neutral-700"
                                    >
                                        <sig.icon className="h-3.5 w-3.5 text-beeyield-green" />
                                        {sig.label}
                                    </span>
                                ))}
                            </div>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="lg:col-span-5 flex flex-col justify-between gap-6"
                        >
                            {/* Accuracy Metrics */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-white p-6 rounded-2xl border border-neutral-200/80 shadow-sm">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                        Lab Validation · Up to
                                    </span>
                                    <div className="text-4xl sm:text-5xl font-bold text-beeyield-green tracking-tighter mb-2">
                                        95%
                                    </div>
                                    <p className="text-xs sm:text-sm font-semibold text-neutral-700 leading-snug">
                                        disease recognition (Stasiowska et al., <em>Sensors</em> 2026; Makueni 2026 field trials ongoing)
                                    </p>
                                </div>
                                <div className="bg-white p-6 rounded-2xl border border-neutral-200/80 shadow-sm">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                        Lab Validation · Up to
                                    </span>
                                    <div className="text-4xl sm:text-5xl font-bold text-amber-500 tracking-tighter mb-2">
                                        85%
                                    </div>
                                    <p className="text-xs sm:text-sm font-semibold text-neutral-700 leading-snug">
                                        spread prediction (Stasiowska et al., <em>Sensors</em> 2026; Tier 1 screening aid)
                                    </p>
                                </div>
                            </div>

                            {/* Real BeeYield Field Device Photo */}
                            <figure className="rounded-2xl overflow-hidden border border-neutral-200/80 shadow-md bg-white flex flex-col flex-1">
                                <div className="flex-1 min-h-[220px] overflow-hidden bg-neutral-100">
                                    <img
                                        src={REAL_DEVICE_FIELD_PHOTO}
                                        alt="Real in-hive VitalSensor device deployed inside a live Kenyan bee colony in BeeYield's apiary"
                                        width={1024}
                                        height={461}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover object-center"
                                    />
                                </div>
                                <figcaption className="bg-white border-t border-neutral-200/80 p-4">
                                    <p className="text-xs sm:text-sm font-medium text-neutral-700 leading-relaxed">
                                        Real BeeYield field deployment: in-hive VitalSensor monitoring an active African honeybee colony without disturbance.
                                    </p>
                                </figcaption>
                            </figure>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* BEE DISEASE MONITORING AI: FOUR-LAYER EARLY DETECTION STACK */}
            <section id="ai-disease-monitoring-techniques" className="py-16 sm:py-24 bg-[#F9F7F2] border-b border-neutral-200/80">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="max-w-3xl mb-12">
                        <Badge className="mb-4 bg-beeyield-green/10 text-beeyield-green border border-beeyield-green/20 px-4 py-1.5 font-semibold text-xs rounded-full">
                            <Cpu className="h-3.5 w-3.5 mr-1.5" />
                            Multi-Modal Colony Diagnostics • Kibwezi, Makueni
                        </Badge>
                        <h2 className="text-3xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight mb-4">
                            Bee Disease Monitoring AI: <span className="text-beeyield-green">Four-Layer Early Detection Stack</span>
                        </h2>
                        <p className="text-base text-neutral-700 leading-relaxed">
                            Kenyan beekeepers lose an estimated <strong className="text-neutral-900">27.2% of honey bee colonies each season</strong> (<em>icipe</em> 2023/24; 21.3% across 9 Sub-Saharan African countries, <em>PLOS ONE</em> 2022/23) because mites, brood pathogens, and queen failure escalate unseen inside the hive. Across <strong className="text-neutral-900">140+ active managed Langstroth hives</strong> and <strong className="text-neutral-900">21 live IoT units</strong> deployed since June 2026, BeeYield combines four complementary bee disease monitoring AI layers to catch colony stress early and guide synthetic-miticide-free organic IPM.
                        </p>
                    </div>

                    {/* 4-Layer Architecture Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-4"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-beeyield-green/10 text-beeyield-green">
                                        <Camera className="h-5 w-5" />
                                    </div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-neutral-100 text-neutral-700">
                                        Layer 1 • Computer Vision
                                    </span>
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                                    Smartphone Computer Vision (BeeVision v3.0 / FrameSense v2)
                                </h3>
                                <p className="text-sm text-neutral-700 leading-relaxed">
                                    Standard smartphone brood-frame photos run through BeeYield&apos;s <strong className="text-neutral-900">3-pass 4.9 mm <em>Apis mellifera scutellata</em> comb scoring</strong> pipeline. The model flags visible <em>Varroa</em> mites on adult bees, spotty or perforated brood patterns, deformed wings, and chalkbrood anomalies directly at the apiary.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-100">
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">4.9 mm African comb geometry</span>
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">Varroa &amp; brood pattern triage</span>
                            </div>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.05 }}
                            className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-4"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-amber-500/10 text-amber-700">
                                        <Mic className="h-5 w-5" />
                                    </div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-50 text-amber-800">
                                        Layer 2 • Edge Bioacoustics
                                    </span>
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                                    Edge Bioacoustics (BeeSound Edge Acoustics v5.0)
                                </h3>
                                <p className="text-sm text-neutral-700 leading-relaxed">
                                    A non-invasive <strong className="text-neutral-900">10-second phone audio check</strong> (powered by browser runtime v3.0) filters ambient wind, birds, and human voices to isolate colony buzz harmonics—flagging <strong className="text-neutral-900">queenless roaring, swarm piping, and acute agitation</strong> without opening the brood box.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-100">
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">10-second audio check</span>
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">Wind &amp; voice noise filtering</span>
                            </div>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-4"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-beeyield-green/10 text-beeyield-green">
                                        <Thermometer className="h-5 w-5" />
                                    </div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-neutral-100 text-neutral-700">
                                        Layer 3 • Continuous In-Hive IoT
                                    </span>
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                                    In-Hive Gas, Thermal &amp; Weight Telemetry (VitalSensor + PLIP)
                                </h3>
                                <p className="text-sm text-neutral-700 leading-relaxed">
                                    <strong className="text-neutral-900">20 Apisense VitalSensors</strong> track hive VOC/gas profiles, <strong className="text-neutral-900">34–36 °C brood temperature</strong>, humidity, acoustics, and GPS/theft alerts, paired with BeeYield&apos;s <strong className="text-neutral-900">PLIP solar IP66 cellular station</strong> (LTE-M/NB-IoT with offline buffering) and <strong className="text-neutral-900">2 Intelligent Hives</strong> load-cell scales (up to 150 kg at 0.1 kg precision, 25-hr Meikle detrending). Lab validation (Stasiowska et al., <em>Sensors</em> 2026) reported up to 95% recognition and 85% spread prediction, complemented by BeeYield&apos;s ongoing 2026 Makueni field trials.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-100">
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">Brood 34–36 °C &amp; VOC gas</span>
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">0.1 kg load-cell scale detrending</span>
                            </div>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.15 }}
                            className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between gap-4"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-amber-500/10 text-amber-700">
                                        <Layers className="h-5 w-5" />
                                    </div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-50 text-amber-800">
                                        Layer 4 • Multi-Modal Fusion
                                    </span>
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                                    4-Modality Colony Fusion + Ceba AI WhatsApp Copilot
                                </h3>
                                <p className="text-sm text-neutral-700 leading-relaxed">
                                    Rather than relying on a single noisy sensor, BeeYield&apos;s <strong className="text-neutral-900">4-Modality Colony Fusion</strong> cross-checks vision, bioacoustics, hive air/thermal telemetry, and weight curves—calibrated with Pan-African 7-AEZ Subspecies baselines—to suppress false alarms and deliver plain-language <strong className="text-neutral-900">English &amp; Kiswahili (EN/SW) COLOSS organic IPM steps via WhatsApp</strong>.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-100">
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">Eliminates single-sensor false alarms</span>
                                <span className="text-xs font-medium text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-full px-2.5 py-1">EN/SW WhatsApp IPM guidance</span>
                            </div>
                        </motion.div>
                    </div>

                    {/* Tier 1 vs Tier 2 Clinical Diagnostic Governance Callout */}
                    <div className="bg-white rounded-2xl border-2 border-beeyield-green/25 p-6 sm:p-8 shadow-sm mb-10">
                        <div className="flex flex-col md:flex-row md:items-start gap-5">
                            <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-beeyield-green/10 text-beeyield-green shrink-0">
                                <Microscope className="h-6 w-6" />
                            </div>
                            <div className="flex-1">
                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-beeyield-green/10 text-beeyield-green">
                                        Clinical Disclosure &amp; Field Protocol
                                    </span>
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-3">
                                    Tier 1 AI Screening vs. Tier 2 COLOSS BEEBOOK Confirmatory Physical Inspection
                                </h3>
                                <div className="grid md:grid-cols-2 gap-4 text-sm text-neutral-700 leading-relaxed">
                                    <div className="rounded-xl bg-[#FAFAF8] border border-neutral-200/80 p-4">
                                        <div className="flex items-center gap-2 font-bold text-neutral-900 mb-1.5">
                                            <ShieldCheck className="h-4 w-4 text-beeyield-green shrink-0" />
                                            Tier 1: Non-Invasive AI Screening Aids
                                        </div>
                                        <p>
                                            <strong>BeeVision v3.0, FrameSense v2, BeeSound v5.0, and Apisense VitalSensor</strong> provide continuous, low-disturbance risk triage so beekeepers know <em>which</em> hives need immediate attention first—without opening healthy brood chambers unnecessarily.
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-amber-50/60 border border-amber-200/80 p-4">
                                        <div className="flex items-center gap-2 font-bold text-neutral-900 mb-1.5">
                                            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                                            Tier 2: Mandatory COLOSS Physical Confirmation
                                        </div>
                                        <p>
                                            Tier 1 AI tools <strong>complement and never replace</strong> hands-on COLOSS BEEBOOK diagnostics. Before applying any organic IPM intervention, beekeepers confirm thresholds via a <strong>300-bee alcohol/soap wash</strong>, <strong>matchstick ropiness test or veterinary microscopy</strong>, and <strong>refractometer</strong> moisture checks.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Deep-Dive Research Articles Strip */}
                    <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                            <div className="flex items-center gap-2.5">
                                <BookOpen className="h-5 w-5 text-beeyield-green" />
                                <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                    Deep-Dive Research Articles
                                </h3>
                            </div>
                            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                                BeeYield Field Journal
                            </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {[
                                {
                                    to: "/blogs/understanding-bee-diseases-and-prevention",
                                    tag: "Organic IPM Guide",
                                    title: "Understanding Bee Diseases & Honey-Flow-Safe Prevention",
                                    summary: "Field symptoms, seasonal risk calendars, and synthetic-miticide-free prevention for East African apiaries.",
                                },
                                {
                                    to: "/blogs/bee-disease-monitoring-ai-computer-vision-bioacoustics-voc-sensors",
                                    tag: "AI Diagnostics",
                                    title: "Bee Disease Monitoring AI: Vision, Bioacoustics & VOC Sensors",
                                    summary: "How smartphone comb scoring, 10-second audio checks, and in-hive gas telemetry detect colony stress early.",
                                },
                                {
                                    to: "/blogs/multimodal-ai-whatsapp-copilots-reducing-kenya-colony-losses",
                                    tag: "Field Operations",
                                    title: "Multi-Modal AI & WhatsApp Copilots Cutting Kenya Colony Losses",
                                    summary: "Combining 4-modality sensor fusion with EN/SW Ceba AI guidance to fight Kenya's 27.2% seasonal colony loss.",
                                },
                            ].map((article) => (
                                <Link
                                    key={article.to}
                                    to={article.to}
                                    className="group rounded-xl border border-neutral-200/80 bg-[#FAFAF8] p-5 hover:bg-white hover:border-beeyield-green/40 hover:shadow-md transition-all flex flex-col justify-between gap-3"
                                >
                                    <div>
                                        <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-beeyield-green mb-2">
                                            {article.tag}
                                        </span>
                                        <h4 className="text-sm sm:text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug mb-2">
                                            {article.title}
                                        </h4>
                                        <p className="text-xs text-neutral-600 leading-relaxed">
                                            {article.summary}
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-beeyield-green">
                                        Read article
                                        <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                                    </span>
                                </Link>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* HOW BEEYIELD BEE HEALTH WORKS */}
            <section className="py-16 sm:py-24 bg-neutral-50/50 border-y border-neutral-100 relative">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-[0.02] pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-12 sm:mb-16">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            BeeYield Colony Health Stack
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">How Does BeeYield Protect Bees?</h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                            BeeYield connects living bee colonies with real-time biological sensing, satellite data, and Ceba AI, turning unseen hive signals into timely colony protection.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                        {howItWorks.map((item, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="bg-white p-6 sm:p-8 rounded-2xl border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_60px_rgba(0,0,0,0.08)] hover:border-beeyield-green/20 transition-all duration-500 group"
                            >
                                <div className="mb-6 inline-flex items-center justify-center p-4 bg-neutral-50 rounded-2xl group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green">
                                    {item.icon}
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-3 tracking-tight">{item.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {item.description}
                                </p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* HOW MUCH YOU SHOULD LOVE BEES • HIVE HEALTH & MONITORING SHOWCASE */}
            <section className="py-16 sm:py-24 bg-white border-b border-neutral-100">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-300 text-amber-700 text-xs font-bold uppercase tracking-wider mb-4">
                            <HeartPulse className="w-3.5 h-3.5 text-amber-600" />
                            Colony Devotion & Care
                        </div>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                            How Much You Should <span className="text-beeyield-green">Love Bees</span>
                        </h2>
                        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                            True devotion to honeybee survival means round-the-clock stewardship. Our Hive Health &amp; Colony Monitoring system provides full-spectrum diagnostic visibility, tracking brood temperatures, internal humidity, colony weight, acoustic disease markers, and East African apiary threats—including <em>Varroa destructor</em>, small hive beetle (<em>Aethina tumida</em>), wax moth (<em>Galleria mellonella</em>), <em>Dorylus</em> safari ants, and honey badgers—in real time.
                        </p>
                    </div>

                    {/* Screenshot Container */}
                    <div className="relative mx-auto max-w-5xl mb-14">
                        <div className="rounded-2xl overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white p-2 sm:p-4">
                            <div className="rounded-2xl overflow-hidden border border-neutral-100 bg-[#FAF9F5]">
                                <img
                                    src="/images/dashboard/dashboard-hive-telemetry.png"
                                    alt="Hive Health and Colony Monitoring dashboard showing active hive biometrics, acoustic audits, and Varroa guard"
                                    width={1024}
                                    height={353}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-auto object-contain"
                                />
                            </div>
                        </div>

                        {/* Floating badges */}
                        <div className="hidden sm:flex absolute -top-3 -right-3 bg-white rounded-2xl shadow-xl border border-neutral-100 px-4 py-2.5 items-center gap-2">
                            <CheckCircle className="h-4 w-4 text-beeyield-green" />
                            <span className="text-xs font-bold text-neutral-900">Verified Apiary • Kibwezi</span>
                        </div>
                        <div className="hidden sm:flex absolute -bottom-3 -left-3 bg-white rounded-2xl shadow-xl border border-neutral-100 px-4 py-2.5 items-center gap-2">
                            <Activity className="h-4 w-4 text-beeyield-green" />
                            <span className="text-xs font-bold text-neutral-900">Acoustic Audits & Varroa Guard</span>
                        </div>
                    </div>

                    {/* 4 Pillars of Colony Care */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-5xl mx-auto">
                        {[
                          {
                            title: "Physical IoT Data",
                            desc: "Brood chamber thermal stability, in-hive humidity, and sub-gram colony weight scale tracking.",
                            icon: Thermometer,
                          },
                          {
                            title: "Acoustic Pathogen Audits",
                            desc: "Continuous acoustic frequency inspection detecting Varroa stress harmonics before colony collapse.",
                            icon: Activity,
                          },
                          {
                            title: "East African Pest & Predator Defense",
                            desc: "Acoustic, weight-drop, and trunk-barrier protection against Aethina tumida (SHB), Galleria mellonella (wax moth), Dorylus safari ants, and honey badgers.",
                            icon: Shield,
                          },
                          {
                            title: "VitalSensor Wireless Link",
                            desc: "Zero-disturbance Bluetooth data keeping beekeepers informed without unsealing the brood box.",
                            icon: CheckCircle2,
                          },
                        ].map((pillar, idx) => (
                            <div
                                key={idx}
                                className="p-6 rounded-2xl bg-neutral-50 border border-neutral-100 space-y-2.5 hover:border-beeyield-green/30 transition-all"
                            >
                                <div className="w-9 h-9 rounded-xl bg-beeyield-green/10 flex items-center justify-center text-beeyield-green mb-3">
                                    <pillar.icon className="w-5 h-5" />
                                </div>
                                <h3 className="font-bold text-neutral-900 text-sm">{pillar.title}</h3>
                                <p className="text-xs text-muted-foreground leading-relaxed">{pillar.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── 4. PROOF IT WORKS ───────────────────────────────────────────── */}
            {/* ═══════════════════════════════════════════════════════════════
                HIGH EFFICIENCY PROVEN BY RESEARCH
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 border-y border-neutral-200/80 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-12">
                        <div className="md:w-1/3">
                            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-neutral-900">
                                Lab validation &amp; <br />
                                <span className="text-beeyield-green">Makueni field trials:</span>
                            </h2>
                            <p className="text-xs text-neutral-500 mt-3 leading-relaxed">
                                Peer-reviewed laboratory benchmarks (Stasiowska et al., <em>Sensors</em> 2026; doi:10.3390/s26227162), paired with BeeYield&apos;s ongoing 2026 Makueni field trials and mandatory Tier 2 COLOSS physical confirmation.
                            </p>
                        </div>
                        <div className="md:w-2/3 grid grid-cols-1 sm:grid-cols-2 gap-10 border-t md:border-t-0 md:border-l border-neutral-200 pt-10 md:pt-0 md:pl-12">
                            <div>
                                <span className="text-xs font-bold uppercase tracking-wide text-neutral-500 block mb-1">Lab Validation · Up to</span>
                                <h3 className="text-6xl lg:text-7xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-beeyield-green to-emerald-700 mb-4 tracking-tighter">95%</h3>
                                <h4 className="text-lg font-bold text-neutral-900 mb-2">Disease recognition in laboratory validation</h4>
                                <p className="text-neutral-600 text-sm leading-relaxed">Early Tier 1 screening of risk patterns associated with foulbrood, Nosema, and Varroa across pheromone-related hive signals, bioacoustics, and inspection records (Stasiowska et al., <em>Sensors</em> 2026).</p>
                            </div>
                            <div>
                                <span className="text-xs font-bold uppercase tracking-wide text-neutral-500 block mb-1">Lab Validation · Up to</span>
                                <h3 className="text-6xl lg:text-7xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-beeyield-green to-emerald-700 mb-4 tracking-tighter">85%</h3>
                                <h4 className="text-lg font-bold text-neutral-900 mb-2">Spread prediction in laboratory validation</h4>
                                <p className="text-neutral-600 text-sm leading-relaxed">Proactive risk forecasting helps field teams prioritize COLOSS 300-bee washes and physical brood checks before a threat spreads across the apiary.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Real BeeYield Field Media: In-Hive Disease Sensors, Gateways & Protected Farms */}
      
            {/* AI CAPABILITIES: What the Algorithms Do */}
            <section className="py-24 bg-white border-b border-neutral-100">
                <div className="container mx-auto px-4">
                    <div className="grid lg:grid-cols-2 gap-20 items-center max-w-6xl mx-auto">
                        <div>
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-8 px-4 py-1.5 font-semibold text-xs">
                                Instant Alerts & Guidance
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-8">
                                AI-Powered <span className="text-beeyield-green">Decision Making</span>
                            </h2>
                            <p className="text-lg text-muted-foreground leading-relaxed mb-10">
                                When Apisense VitalSensor and Ceba AI detect a risk in the hive, you immediately receive a notification with a clear diagnosis and actionable recommendations to protect the colony and prevent spread across the apiary.
                            </p>
                            <div className="space-y-5">
                                {aiCapabilities.map((cap, index) => (
                                    <motion.div
                                        key={index}
                                        initial={{ opacity: 0, x: -15 }}
                                        whileInView={{ opacity: 1, x: 0 }}
                                        viewport={{ once: true }}
                                        transition={{ delay: index * 0.08 }}
                                        className="flex items-start gap-4 group"
                                    >
                                        <CheckCircle2 className="h-5 w-5 text-beeyield-green mt-0.5 shrink-0" />
                                        <p className="text-neutral-600 font-medium leading-relaxed text-sm">{cap}</p>
                                    </motion.div>
                                ))}
                            </div>
                            <div className="mt-8 pt-6 border-t border-neutral-100 flex flex-wrap items-center gap-3">
                                <Button
                                    size="lg"
                                    className="h-12 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-xl"
                                    asChild
                                >
                                    <Link to="/whatsapp">
                                        <MessageCircle className="mr-2 h-4 w-4" />
                                        Get Alerts via Ceba AI on WhatsApp
                                        <ArrowRight className="ml-2 h-4 w-4" />
                                    </Link>
                                </Button>
                                <Button
                                    size="lg"
                                    variant="outline"
                                    className="h-12 border-neutral-300 text-neutral-900 hover:bg-neutral-50 font-semibold rounded-xl"
                                    asChild
                                >
                                    <Link to="/technology">Explore Full Tech Stack</Link>
                                </Button>
                            </div>
                        </div>

                        <motion.div
                            initial={{ opacity: 0, x: 30 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            className="space-y-6"
                        >
                            {/* App Screen Tab Selector */}
                            <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
                                {REAL_APP_SCREENS.map((screen, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => setActiveAppScreenIdx(idx)}
                                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                                            activeAppScreenIdx === idx
                                                ? "bg-beeyield-green text-white shadow-md shadow-beeyield-green/20"
                                                : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                                        }`}
                                    >
                                        {screen.tabLabel}
                                    </button>
                                ))}
                            </div>

                            {/* Desktop Platform Frame Container */}
                            <div className="relative mx-auto w-full">
                                <div className="rounded-2xl overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white">
                                    <div className="px-4 py-2.5 bg-neutral-100/80 border-b border-neutral-200/70 flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-beeyield-orange/80" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                                        </div>
                                        <div className="text-[11px] font-mono text-neutral-500 font-medium truncate max-w-[220px]">
                                            app.beeyield.com/pathology
                                        </div>
                                        <Badge className="bg-beeyield-green/15 text-beeyield-green border-none text-[11px] font-bold px-2 py-0.5">
                                            Live Platform
                                        </Badge>
                                    </div>
                                    <div className="relative overflow-hidden bg-[#FAF9F5] p-2 sm:p-3 flex items-center justify-center">
                                        <motion.img
                                            key={activeAppScreenIdx}
                                            initial={{ opacity: 0, scale: 0.98 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            transition={{ duration: 0.3 }}
                                            src={REAL_APP_SCREENS[activeAppScreenIdx].src}
                                            alt={REAL_APP_SCREENS[activeAppScreenIdx].title}
                                            width={REAL_APP_SCREENS[activeAppScreenIdx].width}
                                            height={REAL_APP_SCREENS[activeAppScreenIdx].height}
                                            loading="lazy"
                                            decoding="async"
                                            className="w-full h-auto object-contain rounded-xl"
                                        />
                                    </div>
                                </div>

                                {/* Active Screen Info Card Overlay */}
                                <div className="mt-4 p-4 rounded-2xl bg-neutral-50 border border-neutral-200 shadow-sm">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                        <Badge className="bg-beeyield-green/10 text-beeyield-green text-[11px] font-bold px-2 py-0.5">
                                            {REAL_APP_SCREENS[activeAppScreenIdx].badge}
                                        </Badge>
                                        <span className="text-xs text-neutral-400 font-mono">Live Data</span>
                                    </div>
                                    <h3 className="font-bold text-neutral-900 text-sm">
                                        {REAL_APP_SCREENS[activeAppScreenIdx].title}
                                    </h3>
                                    <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                                        {REAL_APP_SCREENS[activeAppScreenIdx].detail}
                                    </p>
                                </div>

                                {/* Floating badges */}
                                <div className="absolute -top-3 -right-3 bg-white rounded-2xl shadow-xl border border-neutral-100 px-3.5 py-2 flex items-center gap-2">
                                    <CheckCircle className="h-4 w-4 text-beeyield-green" />
                                    <span className="text-xs font-bold text-neutral-900">Live 2026 Data</span>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* SATELLITE DATA MONITORING: Split Layout */}
            <section className="py-32 bg-neutral-50 relative overflow-hidden border-b border-neutral-200">
                <div className="absolute top-0 right-0 w-1/3 h-full bg-beeyield-green/[0.03] -skew-x-12 translate-x-20 pointer-events-none" />
                
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center gap-16">
                        <div className="lg:w-1/2 space-y-8">
                            <div>
                                <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                                    Satellite Data Monitoring
                                </Badge>
                                <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                                    Environmental Risk <span className="text-beeyield-green">Mapping</span>
                                </h2>
                                <p className="text-lg text-muted-foreground leading-relaxed">
                                    BeeYield harnesses real-time satellite data to provide comprehensive insights into the macro-environmental conditions surrounding apiaries across the <strong className="text-neutral-900">Kibwezi-Makueni agricultural corridor</strong>.
                                </p>
                            </div>
                            
                            <div className="space-y-6">
                                <div className="bg-white p-6 hover:p-7 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_20px_40px_rgb(0,0,0,0.08)] border border-neutral-100 hover:border-amber-200 transition-all duration-300 flex flex-col sm:flex-row gap-5 group">
                                    <div className="w-14 h-14 bg-amber-50 group-hover:bg-amber-100 transition-colors text-amber-500 rounded-xl flex items-center justify-center flex-shrink-0">
                                        <MapPin className="h-6 w-6" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-neutral-900 mb-2">Forage & Threat Overlay</h3>
                                        <p className="text-sm text-muted-foreground leading-relaxed">By cross-referencing precise hive coordinates with satellite data on local flora blooms and agricultural chemical drift, BeeYield dynamically generates heatmaps of potential environmental risks unique to the Kenyan climate.</p>
                                    </div>
                                </div>
                                <div className="bg-white p-6 hover:p-7 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_20px_40px_rgb(0,0,0,0.08)] border border-neutral-100 hover:border-beeyield-green/30 transition-all duration-300 flex flex-col sm:flex-row gap-5 group">
                                    <div className="w-14 h-14 bg-beeyield-green/10 group-hover:bg-beeyield-green/20 transition-colors text-beeyield-green rounded-xl flex items-center justify-center flex-shrink-0">
                                        <Satellite className="h-6 w-6" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-neutral-900 mb-2">Predictive Deployment</h3>
                                        <p className="text-sm text-muted-foreground leading-relaxed">This interactive spatial visualization allows BeeYield field technicians to optimize hive placement routes safely across Makueni County, preventing unnecessary exposure to extreme weather or resource-scarce zones.</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="lg:w-1/2 w-full h-[400px] md:h-[500px]">
                            <motion.div 
                                initial={{ opacity: 0, scale: 0.95 }}
                                whileInView={{ opacity: 1, scale: 1 }}
                                viewport={{ once: true }}
                                transition={{ duration: 0.6 }}
                                className="relative rounded-2xl overflow-hidden shadow-[0_40px_80px_rgba(0,0,0,0.15)] border-8 border-white bg-neutral-200 h-full w-full group isolate"
                            >
                                <MapContainer
                                    preferCanvas
                                    center={[-2.4167, 37.9667]}
                                    zoom={12}
                                    scrollWheelZoom={false}
                                    style={{ height: '100%', width: '100%', zIndex: 1 }}
                                    zoomControl={false}
                                >
                                    <TileLayer
                                        attribution='&copy; <a href="https://carto.com/attributions">CARTO</a>'
                                        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                                        updateWhenZooming={false}
                                        updateWhenIdle={true}
                                        keepBuffer={2}
                                    />
                                    
                                    {/* Central Heat Zone indicating cluster coverage */}
                                    <Circle 
                                        center={[kibweziHub.lat, kibweziHub.lng]} 
                                        radius={6500} 
                                        pathOptions={{ 
                                            fillColor: '#f59e0b', 
                                            fillOpacity: 0.1, 
                                            color: '#f59e0b',
                                            weight: 1,
                                            dashArray: '4,4'
                                        }} 
                                    />

                                    {/* Telemetry Polylines connecting Satellites to Hub */}
                                    {satellites.map((sat, idx) => (
                                        <Polyline 
                                            key={`line-${idx}`} 
                                            positions={[[kibweziHub.lat, kibweziHub.lng], [sat.lat, sat.lng]]} 
                                            pathOptions={{ color: '#10b981', weight: 1.5, dashArray: '4,6', opacity: 0.6 }} 
                                        />
                                    ))}

                                    {/* Satellite Node Markers */}
                                    {satellites.map((sat, idx) => (
                                        <Marker key={`sat-${idx}`} position={[sat.lat, sat.lng]} icon={getSatIcon(sat.status)}>
                                            <Popup className="rounded-xl font-sans" autoClose={false}>
                                                <div className="text-center p-1">
                                                    <strong className="block text-xs mb-1 text-neutral-900">Device {sat.id}</strong>
                                                    <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">Status: <span className={sat.status === 'Active' ? 'text-beeyield-green' : 'text-amber-500'}>{sat.status}</span></span>
                                                </div>
                                            </Popup>
                                        </Marker>
                                    ))}

                                    {/* Central HQ Marker */}
                                    <Marker position={[kibweziHub.lat, kibweziHub.lng]} icon={getHubIcon()}>
                                        <Tooltip 
                                            permanent 
                                            direction="top" 
                                            offset={[0, -12]}
                                            className="bg-white/90 backdrop-blur-sm border-none shadow-sm rounded-full px-3 py-1 text-neutral-900 font-bold text-xs"
                                        >
                                            {kibweziHub.name}
                                        </Tooltip>
                                    </Marker>
                                </MapContainer>
                                
                                {/* Overlay status bar overlaying the map securely above z-index */}
                                <div className="absolute bottom-6 left-6 right-6 pointer-events-none z-[1000] opacity-0 group-hover:opacity-100 transition-all duration-500 translate-y-4 group-hover:translate-y-0">
                                    <div className="bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-white/20 pointer-events-auto">
                                        <div className="flex items-center gap-3">
                                            <div className="w-2.5 h-2.5 rounded-full bg-beeyield-green shadow-[0_0_8px_rgba(74,222,128,0.8)] animate-pulse" />
                                            <span className="text-sm font-bold text-neutral-900">Live API Uplink Active</span>
                                        </div>
                                        <span className="text-[11px] font-mono font-medium tracking-wider text-muted-foreground bg-neutral-100 px-3 py-1.5 rounded-full">HQ: Kibwezi</span>
                                    </div>
                                </div>
                            </motion.div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── 5. WHY IT MATTERS ───────────────────────────────────────────── */}
            {/* ═══════════════════════════════════════════════════════════════
                WHY THIS MATTERS FOR PRECISION POLLINATION
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-white relative overflow-hidden">
                <div className="container mx-auto px-4">
                    <div className="text-center mb-20 max-w-3xl mx-auto">
                        <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Precision Agriculture
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                            Why This Matters for <span className="text-beeyield-green">Precision Pollination</span>
                        </h2>
                        <p className="text-lg text-muted-foreground leading-relaxed">
                            In precision agriculture, the health of the hive directly correlates to the quality of the pollination and the ultimate crop yield. BeeYield's Colony Health Intelligence delivers crucial advantages for both honey bee colonies and the growers who depend on them.
                        </p>
                    </div>

                    <div className="space-y-8 max-w-5xl mx-auto">
                        {pollinationAdvantages.map((adv, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, x: index % 2 === 0 ? -30 : 30 }}
                                whileInView={{ opacity: 1, x: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="flex flex-col md:flex-row gap-8 p-10 bg-neutral-50 rounded-2xl border border-neutral-100 hover:border-beeyield-green/20 hover:shadow-[0_20px_60px_rgba(0,0,0,0.06)] transition-all duration-500 group"
                            >
                                <div className="shrink-0 flex flex-col items-center md:items-start gap-4">
                                    <div className="h-16 w-16 rounded-2xl bg-white border border-neutral-100 flex items-center justify-center text-beeyield-green group-hover:bg-beeyield-green group-hover:text-white group-hover:border-beeyield-green transition-all shadow-sm">
                                        {adv.icon}
                                    </div>
                                    <Badge className="bg-beeyield-green/10 text-beeyield-green border-none text-[11px] font-bold px-3 py-1 rounded-lg whitespace-nowrap">
                                        {adv.badge}
                                    </Badge>
                                </div>
                                <div>
                                    <h3 className="text-2xl font-bold text-neutral-900 tracking-tight mb-4">
                                        <span className="text-beeyield-green mr-2">{index + 1}.</span>{adv.title}
                                    </h3>
                                    <p className="text-neutral-500 font-medium leading-relaxed">{adv.description}</p>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ADVANTAGE TABLE: BeeYield Colony Health */}
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 border-b border-neutral-200/80 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-16 max-w-3xl mx-auto">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Technology × Pollination
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-4 text-neutral-900">
                            The BeeYield <span className="text-beeyield-green">Bee Health Advantage</span>
                        </h2>
                    </div>

                    <div className="max-w-6xl mx-auto space-y-4">
                        {/* Table Header */}
                        <div className="hidden md:grid md:grid-cols-3 gap-4 px-8 pb-4 border-b border-neutral-200">
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">Feature</span>
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">Technology (Apisense + Ceba AI)</span>
                            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">BeeYield Pollination Benefit</span>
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
                                    <div className="h-10 w-10 shrink-0 rounded-xl bg-beeyield-green/10 flex items-center justify-center text-beeyield-green">
                                        {row.icon}
                                    </div>
                                    <span className="font-bold text-sm text-neutral-900">{row.feature}</span>
                                </div>
                                <p className="text-neutral-600 text-sm leading-relaxed">{row.technology}</p>
                                <p className="text-emerald-700 text-sm leading-relaxed font-semibold">{row.benefit}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* BENEFITS GRID: 8 Benefits */}
            <section className="py-16 sm:py-24 bg-neutral-50/50 border-b border-neutral-100">
                <div className="container mx-auto px-4">
                    <div className="text-center mb-12 sm:mb-16">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Operational Benefits
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">
                            Discover All the Benefits
                        </h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-muted-foreground text-sm max-w-xl mx-auto">Why BeeYield Colony Health Intelligence delivers unmatched protection for your bees and pollination operations</p>
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
                        {benefits.map((benefit, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.06 }}
                                className="bg-white p-8 rounded-2xl border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_60px_rgba(0,0,0,0.08)] hover:border-beeyield-green/20 transition-all duration-500 group relative overflow-hidden"
                            >
                                {/* Numbered corner badge */}
                                <div className="absolute top-5 right-5 w-8 h-8 rounded-full bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-beeyield-green/10 group-hover:border-beeyield-green/20 transition-all">
                                    <span className="text-xs font-bold text-neutral-300 group-hover:text-beeyield-green transition-colors">{String(index + 1).padStart(2, '0')}</span>
                                </div>
                                <div className={`mb-6 inline-flex items-center justify-center p-4 rounded-2xl transition-colors ${benefit.accent}`}>
                                    {benefit.icon}
                                </div>
                                <h3 className="text-lg font-bold text-neutral-900 mb-3 tracking-tight">{benefit.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {benefit.description}
                                </p>
                                {/* Bottom accent line */}
                                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-beeyield-green/0 to-transparent group-hover:via-beeyield-green/40 transition-all duration-700" />
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* MAJOR HONEY BEE THREATS & AUTHORITATIVE REFERENCES */}
            <section id="threats-comparison" className="py-16 sm:py-24 bg-white border-b border-neutral-200/80">
                <div className="container mx-auto px-4 max-w-6xl space-y-10">
                    <ComparisonTable
                        id="bee-threats-table"
                        caption="Major Honey Bee Threats & Pests: Detection & COLOSS-Aligned Action"
                        subtext="Reference guide covering the primary East African honey bee diseases and pests monitored by BeeYield apiary teams. All Tier 1 AI alerts require Tier 2 COLOSS confirmation."
                        columns={["Threat / Pest", "Symptoms", "Tier 1 / Tier 2 Detection", "COLOSS-Aligned Action"]}
                        rows={[
                            {
                                feature: "Varroa Mite (Varroa destructor)",
                                values: [
                                    "Deformed wings, patchy brood, weakened nurse bees, and sudden dry-season collapse",
                                    "Tier 1: BeeVision v3.0 / FrameSense v2 + BeeSound v5.0; Tier 2: COLOSS 300-bee alcohol/soap wash (>3% threshold)",
                                    "Apply threshold-based organic IPM (oxalic or formic acid, thymol) outside active honey supers",
                                ],
                            },
                            {
                                feature: "American Foulbrood (AFB)",
                                values: [
                                    "Sunken perforated cappings, ropy brown larval remains, dark scale glued to cell wall, and foul odor",
                                    "Tier 1: Apisense VitalSensor VOC/thermal anomaly; Tier 2: matchstick ropiness test & veterinary lab confirmation",
                                    "Quarantine apiary immediately, notify veterinary authority, and destroy contaminated frames per biosecurity rules",
                                ],
                            },
                            {
                                feature: "European Foulbrood (EFB)",
                                values: [
                                    "Twisted yellowish or brown unsealed larvae, irregular brood pattern, and sour vinegar-like scent",
                                    "Tier 1: brood VOC drift, thermal instability (34 to 36 °C), FrameSense v2; Tier 2: visual C-shape larval exam",
                                    "Isolate affected combs, improve colony nutrition, requeen with hygienic stock, and rotate old brood wax",
                                ],
                            },
                            {
                                feature: "Small Hive Beetle & Wax Moth (Aethina tumida / Galleria mellonella)",
                                values: [
                                    "Fermenting slimed comb (SHB) or silken tunnels, dark frass, and bald brood (wax moth) in weakened hives",
                                    "Tier 1: Apisense VOC fermentation cues & FrameSense v2 webbing flags; Tier 2: visual top-bar and bottom-board inspection",
                                    "Deploy oil traps, move to full sun, freeze infested comb, tighten bee-to-comb ratio, and remove excess empty supers",
                                ],
                            },
                            {
                                feature: "Safari Ants & Honey Badger (Dorylus spp. / Mellivora capensis)",
                                values: [
                                    "Sudden night-time raiding, hive absconding, smashed lids/boxes, or mass guard-bee losses",
                                    "Tier 1: PLIP / Intelligent Hives scale weight-drop & BeeSound agitation alerts; Tier 2: physical perimeter inspection",
                                    "Maintain greased/moated elevated hive stands (>1 m), galvanized trunk predator guards, and ratchet-strapped lids",
                                ],
                            },
                            {
                                feature: "Nosema & Chalkbrood (Nosema ceranae / Ascosphaera apis)",
                                values: [
                                    "Silent forager dwindling without dysentery (N. ceranae) or hard white/grey mummified larvae (Chalkbrood)",
                                    "Tier 1: weight stagnation, high humidity (>75%), chilled brood (<32 °C); Tier 2: microscopy/PCR & bottom-board mummy check",
                                    "Raise hives into full sun with dry airflow, provide clean water & diverse pollen forage, and rotate old dark combs",
                                ],
                            },
                        ]}
                    />

                    <ExpertQuoteBlock
                        quote="Regular standardized monitoring of Varroa levels, brood vitality, and environmental stressors is the single most effective defense against avoidable honey bee colony losses."
                        author="USDA Agricultural Research Service"
                        role="Bee Research & Colony Health Programs"
                        organization="USDA ARS"
                        sourceUrl="https://www.ars.usda.gov/"
                        sourceLabel="USDA ARS Research"
                    />

                    <AuthoritativeSourcesStrip
                        id="diseases-authoritative-sources"
                        heading="Colony Health Standards & Scientific References"
                        subheading="International research networks and agricultural institutions informing BeeYield's early disease detection and honey-flow-safe organic IPM protocols."
                        sources={[
                            BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
                            BEEYIELD_AUTHORITATIVE_SOURCES.USDA_ARS,
                            BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
                            BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
                        ]}
                    />
                </div>
            </section>

            {/* FAQ + CONTACT */}
            <section id="faq" className="py-16 sm:py-24 lg:py-32 bg-neutral-50 border-t border-neutral-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-1/3 h-full bg-beeyield-green/[0.01] -skew-x-12 translate-x-32 pointer-events-none" />
                <div className="container mx-auto px-4">
                    <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-start">

                        {/* FAQ */}
                        <div>
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                                Questions & Answers
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-8">We Answer Your Questions</h2>
                            <Accordion type="single" collapsible className="w-full space-y-3">
                                {pageFaqs.map((faq, index) => (
                                    <AccordionItem key={index} value={`item-${index}`} className="border border-neutral-100 rounded-2xl px-5 sm:px-6 overflow-hidden bg-white shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
                                        <AccordionTrigger className="text-left font-bold text-sm sm:text-[15px] text-neutral-900 py-4 sm:py-5 hover:no-underline">
                                            {faq.question}
                                        </AccordionTrigger>
                                        <AccordionContent className="text-neutral-600 leading-relaxed font-medium text-sm pb-5">
                                            {faq.answer}
                                        </AccordionContent>
                                    </AccordionItem>
                                ))}
                            </Accordion>
                        </div>

                        {/* Contact Form */}
                        <div id="contact">
                            <div className={`${FORM_CARD_CLASS} p-8 sm:p-10 relative`}>
                                <div className="relative z-10">
                                    {submitted ? (
                                        <FormSuccessState
                                            title="Inquiry Sent!"
                                            description="Thank you for reaching out about BeeYield colony health and disease detection. Our team will respond shortly."
                                            actionLabel="Send Another Inquiry"
                                            onReset={() => setSubmitted(false)}
                                        />
                                    ) : (
                                        <>
                                            <h3 className="text-2xl font-bold text-neutral-900 tracking-tight mb-2">Contact Us</h3>
                                            <p className="text-sm text-neutral-600 font-normal mb-6">Interested in disease detection or the 2026 research program? Get in touch.</p>
                                            <form onSubmit={handleSubmit} className="space-y-4">
                                                <div className="grid md:grid-cols-2 gap-4">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="name" className={FORM_LABEL_CLASS}>Name &amp; Surname *</Label>
                                                        <Input
                                                            id="name"
                                                            name="name"
                                                            placeholder="Amina Mwangi"
                                                            value={formData.name}
                                                            onChange={handleInputChange}
                                                            required
                                                            className={FORM_INPUT_CLASS}
                                                        />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="email" className={FORM_LABEL_CLASS}>Email *</Label>
                                                        <Input
                                                            id="email"
                                                            name="email"
                                                            type="email"
                                                            placeholder="amina@example.com"
                                                            value={formData.email}
                                                            onChange={handleInputChange}
                                                            required
                                                            className={FORM_INPUT_CLASS}
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="phone" className={FORM_LABEL_CLASS}>Mobile (optional)</Label>
                                                    <Input
                                                        id="phone"
                                                        name="phone"
                                                        type="tel"
                                                        placeholder="+254 700 000 000"
                                                        value={formData.phone}
                                                        onChange={handleInputChange}
                                                        className={FORM_INPUT_CLASS}
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="message" className={FORM_LABEL_CLASS}>Message *</Label>
                                                    <Textarea
                                                        id="message"
                                                        name="message"
                                                        placeholder="Tell us about your apiary, pollination needs, or interest in the 2026 research program..."
                                                        className={FORM_TEXTAREA_CLASS}
                                                        value={formData.message}
                                                        onChange={handleInputChange}
                                                        required
                                                    />
                                                </div>
                                                <Button
                                                    type="submit"
                                                    className={FORM_SUBMIT_BUTTON_CLASS}
                                                    disabled={loading}
                                                >
                                                    {loading ? "Sending..." : "Send Inquiry"}
                                                </Button>
                                            </form>
                                        </>
                                    )}

                                    <div className="mt-8 pt-6 border-t border-neutral-100 text-center">
                                        <p className="text-xs text-neutral-500">
                                            <a href="/privacy" className="hover:text-beeyield-green transition-colors">Privacy Policy</a> • <a href="/terms" className="hover:text-beeyield-green transition-colors">Terms of Service</a>
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>
            </section>
        </BeeYieldPageShell>
    );
};

export default Diseases;
