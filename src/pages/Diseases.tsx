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
    Globe,
    Zap,
    Smartphone,
    Wifi,
    Thermometer,
    Cpu,
    Mic,
    Scale,
    Radio,
    HelpCircle,
    Mail,
    Phone,
    LayoutDashboard,
    MapPin,
    AlertTriangle,
    BarChart3,
    BellRing,
    Satellite,
    ShieldCheck,
    Target,
    HeartPulse,
    Microscope,
    FlaskConical,
    Handshake,
    Bug,
    TrendingDown,
    Eye,
    BookOpen,
    Expand,
    BadgeDollarSign,
    ChevronLeft,
    ChevronRight,
    Play,
    Pause,
    ExternalLink,
    Camera,
    Brain,
    Layers
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";

import { submitContactForm } from "@/services/contactService";
import { useToast } from "@/hooks/use-toast";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { CebaAISection } from "@/components/ceba/CebaAISection";
import { ThreePhotoSlideshow, SlideItem } from "@/components/ThreePhotoSlideshow";
import { ApiaryGallerySection } from "@/components/beeyield/ApiaryGallerySection";

import LOGO from "@/assets/Logo.png";

// Apisense partnership & real field inspection images (public/images/diseases/)
const HIVE_INSPECTION_1 = "/images/diseases/hive-inspection-1.png";
const HIVE_INSPECTION_2 = "/images/diseases/hive-inspection-2.png";
const HIVE_INSPECTION_3 = "/images/diseases/hive-inspection-3.png";
const HIVE_INSPECTION_4 = "/images/diseases/hive-inspection-4.png";
const HIVE_INSPECTION_5 = "/images/diseases/hive-inspection-5.png";
const APISENSE_APP = "/images/diseases/apisense-app.png";
const APISENSE_SENSOR_LANDSCAPE = "/images/diseases/apisense-sensor-landscape.png";
const SATELLITE_HEATMAP = "/images/diseases/satellite-heatmap.jpg";
const APISENSE_BEE_HEALTH_URL = "https://apisense.ai/bee-health-intelligence";

const APISENSE_WORKFLOW_STEPS = [
    {
        step: "01",
        title: "1. Install Apisense in the hive",
        shortTitle: "Install in the hive",
        summary: "The device is placed inside the hive and works continuously, without interfering with the natural rhythm of the colony.",
        detail: "Apisense VitalSensor installs directly inside the hive between brood frames in minutes—no wiring, no calibration, and no disturbance to colony behavior. Field-validated across BeeYield's Kenyan apiaries.",
        image: "/images/diseases/hive-inspection-1.png",
        badge: "VitalSensor Deployment",
        signalLabel: "Zero-Disturbance Fit"
    },
    {
        step: "02",
        title: "2. Collect real hive data",
        shortTitle: "Collect real hive data",
        summary: "Monitor pheromone-related hive signals, bioacoustic data, brood microclimate, and surrounding satellite telemetry around the clock.",
        detail: "Every colony leaves traces of its condition in the air inside the hive, in its sound, and in the environment around the apiary. VitalSensor streams continuous biological, acoustic, environmental, and geospatial data.",
        image: "/images/story/apisense-bees-closeup-2.png",
        badge: "Biological Signals",
        signalLabel: "Pheromone + Bioacoustic + Satellite"
    },
    {
        step: "03",
        title: "3. Photograph frames during inspection",
        shortTitle: "Photograph frames",
        summary: "Capture brood comb photos and log beekeeper notes directly inside Apisense Pro AI during routine inspections.",
        detail: "Combining frame photography and field observations with continuous in-hive telemetry creates a complete, evolving record of each colony's biological state over time.",
        image: "/images/diseases/hive-comb-inspection-7.png",
        badge: "Visual & Field Context",
        signalLabel: "Inspection Photos + Notes"
    },
    {
        step: "04",
        title: "4. Analyze disease risk",
        shortTitle: "Analyze disease risk",
        summary: "Apisense Pro AI analyzes pheromone-related signals, sounds, photos, notes, and satellite data to detect risk patterns early.",
        detail: "Built on Apisense Biological Intelligence, Pro AI identifies early warning patterns associated with serious colony threats—including Foulbrood, Nosema, and Varroa—with up to 95% accuracy in disease recognition.",
        image: "/images/diseases/apisense-app.png",
        badge: "Apisense Pro AI",
        signalLabel: "Up to 95% Recognition"
    },
    {
        step: "05",
        title: "5. Receive alerts and recommendations",
        shortTitle: "Alerts & guidance",
        summary: "Turn complex biological data into clear notifications, colony diagnostics, and practical recommendations.",
        detail: "Biological Intelligence tells you why a shift is occurring, what happens next, and what to do about it—delivering actionable guidance for verification, feeding, treatment, or harvesting.",
        image: "/images/dashboard/dashboard-hive-telemetry.png",
        badge: "Actionable Insights",
        signalLabel: "Instant Risk Alerts"
    },
    {
        step: "06",
        title: "6. Act before the problem spreads",
        shortTitle: "Act early",
        summary: "Verify and intervene at the affected colony before disease spreads through the apiary or weakens pollination performance.",
        detail: "With up to 85% accuracy in disease spread prediction, BeeYield field teams contain threats at the source hive—reducing chemical intervention and keeping pollination colonies strong.",
        image: "/images/diseases/hive-inspection-5.png",
        badge: "Apiary Defense",
        signalLabel: "Up to 85% Spread Prediction"
    }
];

const FIELD_INSPECTION_PHOTOS = [
    {
        src: "/images/diseases/hive-inspection-1.png",
        title: "In-Hive Sensor Deployment",
        subtitle: "Apisense IoT device installed vertically between brood frames",
        tag: "Active Telemetry",
        detail: "Real-time gas & acoustic sampling probe monitoring hive environment without disturbing colony routine."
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
        subtitle: "Natural wax comb drawn seamlessly along frame proximity",
        tag: "Biocompatible Design",
        detail: "Food-grade, non-reactive sensor housing preserves colony hygiene and propolis integrity."
    },
    {
        src: "/images/diseases/hive-inspection-5.png",
        title: "2026 Global Field Research",
        subtitle: "BeeYield × Apisense precision pollination and disease research",
        tag: "Field Validated",
        detail: "Field-tested under real East African climatic conditions for resilient colony management."
    },
    {
        src: "/images/diseases/gateway-solar-node.png",
        title: "Autonomous Solar IoT Gateway",
        subtitle: "High-gain dual antenna LTE gateway with integrated solar harvest panel",
        tag: "Solar IoT Gateway",
        detail: "Off-grid transmission hub powering up to 100 sensor nodes across a commercial apiary with zero grid dependency."
    },
    {
        src: "/images/diseases/hive-scale-loadcell.png",
        title: "Precision Under-Hive Scale",
        subtitle: "Industrial load cell mounted below wooden hive floor for continuous weight tracking",
        tag: "Weight Telemetry",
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
        tabLabel: "In-Hive Telemetry",
        title: "Active Colony Biometrics & Telemetry",
        subtitle: "Acoustic Audits • Varroa Sensor • Asian Hornet Guard",
        badge: "Biometric Guard",
        detail: "Real-time acoustic health index, brood chamber temperature and humidity sensors, colony weight scales, and automated hornet alerts."
    },
    {
        src: "/images/dashboard/dashboard-beeyield-ai.png",
        tabLabel: "BeeYield AI",
        title: "BeeYield AI Disease & Diagnostic Assistant",
        subtitle: "Global Apiculture Knowledge System",
        badge: "AI Pathogen Engine",
        detail: "Trained on thousands of apicultural studies for immediate diagnosis of Varroa destructor, Colony Collapse Disorder, foulbrood, and treatment protocols."
    },
    {
        src: "/images/dashboard/dashboard-microclimate-forecast.png",
        tabLabel: "Microclimate",
        title: "Hourly Microclimate & 5-Day Forecast",
        subtitle: "Hyper-Local Brood & Flight Conditions",
        badge: "Weather Curves",
        detail: "Hourly microclimate monitoring with 5-day predictive forecasts to identify optimal foraging windows and prevent thermal stress."
    },
    {
        src: "/images/dashboard/dashboard-hive-directory.png",
        tabLabel: "Hive Directory",
        title: "Apiary Colony Registry & FrameSense",
        subtitle: "Frame Counts • Harvest Ledgers • Syrup Feeds",
        badge: "Field Operations",
        detail: "Live registry of Langstroth hives tracking honey batches harvested (16 kg / 8 batches), frame counts, syrup feeding, and FrameSense AI."
    },
    {
        src: "/images/dashboard/dashboard-apiary-tasks.png",
        tabLabel: "Field Tasks",
        title: "Apiary Field Tasks & Scheduled Workflows",
        subtitle: "Colony Feeding • Mite Treatments • Super Rotations",
        badge: "Task Automation",
        detail: "Priority-queued field tasks for scheduling colony feedings, scheduled mite treatments, super box additions, and routine apiary care."
    },
    {
        src: "/images/dashboard/dashboard-commerce-integrations.png",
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
    const color = status === 'Warning' ? '#ef4444' : '#f59e0b'; // Amber for standard to match the screenshot vibe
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

const Diseases = () => {
    const { toast } = useToast();
    const [loading, setLoading] = useState(false);
    const [activePhotoIdx, setActivePhotoIdx] = useState(0);
    const [activeAppScreenIdx, setActiveAppScreenIdx] = useState(0);
    const [activeWorkflowStep, setActiveWorkflowStep] = useState(0);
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
                topic: "Disease Detection & Apisense Partnership Inquiry",
                message: formData.message
            });

            toast({
                title: "✅ Inquiry Sent!",
                description: response?.message || "We've received your message and will get back to you soon.",
            });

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
            description: "Apisense VitalSensor continuously analyzes pheromone-related signals and air composition inside the hive, tracking volatile organic compounds (VOCs), CO₂, and NOx without disturbing the colony.",
            icon: <Thermometer className="h-7 w-7" />,
        },
        {
            title: "Bioacoustic & Hive Data",
            description: "Integrated bioacoustic microphones decode colony sounds to reveal behavioral shifts and stress early, while hive scales monitor honey yield and external conditions.",
            icon: <Mic className="h-7 w-7" />,
        },
        {
            title: "Geospatial & Satellite Data",
            description: "Apisense fuses hive telemetry with environmental, geospatial, and satellite-derived data to map temperature, humidity, weather shifts, and local forage availability.",
            icon: <Satellite className="h-7 w-7" />,
        },
        {
            title: "Apisense Pro AI Analytics",
            description: "Biological Intelligence combines in-hive signals, satellite data, frame inspection photos, and beekeeper notes into one clear view—detecting Foulbrood, Nosema, and Varroa early.",
            icon: <Cpu className="h-7 w-7" />,
        },
    ];

    const pollinationAdvantages = [
        {
            title: "Strategic & Safe Hive Placement",
            description: "By leveraging Apisense's satellite data analysis and interactive risk maps, BeeYield gains a precise understanding of the environmental conditions surrounding each apiary. This enables field teams to place hives in locations with the lowest disease risk and highest forage potential — a direct upgrade to BeeYield's precision pollination model.",
            icon: <MapPin className="h-7 w-7" />,
            badge: "Precision Placement",
        },
        {
            title: "Reduced Chemical Intervention",
            description: "Because Apisense detects diseases at their absolute earliest stages, BeeYield can drastically reduce the need for heavy chemical treatments. This not only lowers apiary management costs but also ensures that the pollination process remains as natural and safe as possible for the surrounding agricultural ecosystem.",
            icon: <Droplets className="h-7 w-7" />,
            badge: "Natural Pollination",
        },
        {
            title: "Instant Alerts & Actionable Guidance",
            description: "BeeYield's apiary managers receive instant mobile notifications the moment a risk is detected. The Apisense system provides a clear diagnosis and actionable treatment recommendations — enabling rapid response against threats like Foulbrood, Nosema, or Varroa, protecting the entire apiary.",
            icon: <BellRing className="h-7 w-7" />,
            badge: "Real-Time Response",
        }
    ];

    const advantageTable = [
        {
            feature: "VitalSensor Bio-Signals",
            technology: "Monitors pheromone-related hive signals (VOCs, CO₂, NOx) and bioacoustics to detect early signs of Foulbrood, Varroa, and Nosema with up to 95% recognition accuracy.",
            benefit: "Ensures only strong, healthy colonies are deployed to partner farms, maximizing pollination performance.",
            icon: <Wifi className="h-5 w-5" />,
        },
        {
            feature: "Geospatial & Satellite Data",
            technology: "Combines environmental, geospatial, and satellite-derived telemetry to monitor weather shifts and forage availability.",
            benefit: "Guides BeeYield's precision hive placement, avoiding high-risk zones and optimizing field coverage.",
            icon: <Satellite className="h-5 w-5" />,
        },
        {
            feature: "Disease Spread Prediction",
            technology: "Apisense Pro AI models pathogen spread risk across apiaries with up to 85% accuracy before symptoms become visible.",
            benefit: "Protects the overall pollination workforce; affected hives are verified and treated before impacting neighboring colonies or crops.",
            icon: <BarChart3 className="h-5 w-5" />,
        },
        {
            feature: "Pro AI Alerts & Guidance",
            technology: "Fuses in-hive signals, inspection photos, and beekeeper notes into clear diagnostics and treatment recommendations.",
            benefit: "Tells field teams why, what happens next, and what to do—reducing chemical use and operational downtime.",
            icon: <Target className="h-5 w-5" />,
        },
    ];

    const benefits = [
        {
            title: "Healthy Bees",
            description: "Detect the earliest warning signs of colony stress through real-time gas and acoustic analysis — enabling intervention well before symptoms become visible to the naked eye.",
            icon: <HeartPulse className="h-7 w-7" />,
            accent: "bg-rose-500/10 text-rose-600",
        },
        {
            title: "Safe Apiary",
            description: "Contain disease outbreaks at the source hive by leveraging predictive spread modeling, preventing cascading losses across the entire apiary operation.",
            icon: <ShieldCheck className="h-7 w-7" />,
            accent: "bg-emerald-500/10 text-emerald-600",
        },
        {
            title: "Knowledge & Guidance",
            description: "Receive AI-generated treatment protocols and step-by-step response plans whenever a threat is identified — turning complex diagnostics into clear, actionable decisions.",
            icon: <BookOpen className="h-7 w-7" />,
            accent: "bg-violet-500/10 text-violet-600",
        },
        {
            title: "Continuous Monitoring",
            description: "Access live colony telemetry from any device, at any time. Track VOC levels, temperature, humidity, and hive weight around the clock without physically opening a single hive.",
            icon: <Eye className="h-7 w-7" />,
            accent: "bg-sky-500/10 text-sky-600",
        },
        {
            title: "Ease of Use",
            description: "Compact, non-invasive sensors clip directly onto the frame — no wiring, no calibration, no disruption to the colony. Installation takes minutes, not hours.",
            icon: <Sparkles className="h-7 w-7" />,
            accent: "bg-amber-500/10 text-amber-600",
        },
        {
            title: "Scalability",
            description: "A single LTE gateway supports up to 100 sensor devices within a 30-meter range. Whether managing 5 hives or 500, the system scales effortlessly with your operation.",
            icon: <Expand className="h-7 w-7" />,
            accent: "bg-indigo-500/10 text-indigo-600",
        },
        {
            title: "Reduced Chemical Use",
            description: "Pinpoint disease at its inception and apply targeted, minimal treatments instead of blanket chemical protocols — preserving the natural pollination ecosystem.",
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

    const appFeatures = [
        {
            title: "Manage your apiary",
            description: "Add and organize apiaries and individual hives."
        },
        {
            title: "Analyze data in real time",
            description: "Track weight charts, monitor environmental conditions, and compare results across hives."
        },
        {
            title: "Detect diseases",
            description: "Receive alerts about threats along with a ready-to-follow action plan."
        },
        {
            title: "Keep notes and inspections",
            description: "Record information about each bee colony, plan your work, and access the complete history of every hive."
        }
    ];

    const hardwareFeatures = [
        {
            title: "Gas Sensors",
            description: "Monitoring conditions inside the hive and enabling early disease detection.",
            icon: <Thermometer className="h-6 w-6" />,
        },
        {
            title: "Microphones",
            description: "Analyzing hive sounds to assess the mood and condition of the colony.",
            icon: <Mic className="h-6 w-6" />,
        },
        {
            title: "Hive Scales",
            description: "Providing continuous monitoring of honey yield and tracking external hive conditions.",
            icon: <Scale className="h-6 w-6" />,
        },
        {
            title: "LTE Gateway with GPS Module",
            description: "Enabling the transmission of data from up to 100 measuring devices to the server. With a range of 30 m, a single gateway supports the entire apiary.",
            icon: <Radio className="h-6 w-6" />,
        }
    ];

    const aiCapabilities = [
        "Disease detection — analysis of hive signals and data allows early identification of diseases and rapid response",
        "Disease spread modeling — forecasts and risk maps",
        "Advanced data analytics — uncovering patterns and anomalies",
        "Action recommendations — suggestions regarding feeding, treatment, or honey harvesting",
        "Summaries and reports — automatically generated overviews based on hive data and observations",
    ];

    const faqs = [
        {
            question: "What is Apisense and Biological Intelligence?",
            answer: "Apisense is a Biological Intelligence company combining advanced in-hive sensing (VitalSensor), bioacoustics, environmental and satellite data, and Apisense Pro AI to understand what is happening inside pollination systems before problems become visible. BeeYield is an official partner in the 2026 Apisense Global Field Research program."
        },
        {
            question: "What is the difference between Apisense VitalSensor and Apisense Pro AI?",
            answer: "Apisense VitalSensor is installed directly inside the hive to continuously monitor pheromone-related signals, bioacoustic soundscapes, and microclimate conditions without unnecessary disturbance. Apisense Pro AI brings together those in-hive signals, satellite data, frame inspection photos, and beekeeper notes in one clear view—providing early disease risk detection and actionable recommendations."
        },
        {
            question: "How accurate is Apisense in detecting bee diseases and predicting spread?",
            answer: "Apisense VitalSensor and Pro AI support early recognition of risk patterns associated with serious colony threats—including Foulbrood, Nosema, and Varroa—achieving up to 95% accuracy in disease recognition and up to 85% accuracy in disease spread prediction."
        },
        {
            question: "How does BeeYield's partnership with Apisense benefit precision pollination?",
            answer: "Healthy, strong colonies are fundamental to effective pollination, and pollination is fundamental to resilient agriculture. By integrating Apisense's Bee Health Intelligence and Pollination Intelligence into BeeYield's field operations, our teams detect threats earlier, place hives strategically using environmental risk maps, and deploy only vigorous colonies to partner farms."
        },
        {
            question: "Is the Apisense system resistant to harsh weather conditions?",
            answer: "When installed according to instructions, Apisense sensors are engineered for demanding field environments—resistant to moisture, rain, heat, and extreme temperatures across both European and East African climates."
        },
        {
            question: "Can I test Apisense before deciding on full implementation?",
            answer: "Yes. Through BeeYield's participation in the 2026 Apisense Global Field Research program, select commercial apiaries and partner farms can experience VitalSensor and Pro AI in live operations and help shape next-generation bee health tools."
        },
        {
            question: "Why does the system combine in-hive signals with satellite data and inspection photos?",
            answer: "Every colony leaves traces of its condition in the air inside the hive (pheromone-related signals and VOCs), in its sound, on its brood frames, and in the surrounding environment. Combining in-hive sensors, frame inspection photos, beekeeper notes, and satellite-derived weather and forage data tells you why something is happening, what happens next, and what to do about it."
        },
    ];

    return (
        <BeeYieldPageShell className="bg-background text-foreground">
            <SEO
                title="Bee Health Intelligence & Disease Detection | BeeYield × Apisense"
                description="Turning nature into intelligence. BeeYield partners with Apisense to combine VitalSensor, Pro AI, pheromone-related hive signals, bioacoustics, and satellite data for early detection of Foulbrood, Nosema, and Varroa."
                keywords="Apisense, Biological Intelligence, Bee Health Intelligence, Pollination Intelligence, Apisense VitalSensor, Apisense Pro AI, protecting bees, bee disease detection, Varroa monitoring, foulbrood, Nosema, precision pollination"
                url="/diseases"
                image="/images/diseases/hive-inspection-1.png"
            />

            {/* ═══════════════════════════════════════════════════════════════
                HERO SECTION — BeeYield × Apisense Partnership
            ═══════════════════════════════════════════════════════════════ */}
            <section className="relative pt-32 pb-24 lg:pt-40 lg:pb-32 overflow-hidden border-b border-neutral-100">
                {/* Hero background image */}
                <div className="absolute inset-0">
                    <img src={HIVE_INSPECTION_1} alt="Live in-hive inspection" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-b from-white/90 via-white/82 to-white/95" />
                </div>
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
                        <motion.img
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            src={LOGO}
                            alt="BeeYield Logo"
                            className="h-24 md:h-32 w-auto mb-10 drop-shadow-2xl"
                        />
                        <Badge className="mb-6 bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-[11px] rounded-full backdrop-blur-sm">
                            Official BeeYield × Apisense Partnership • 2026 Global Field Research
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
                            Understanding biology before the outcome is visible.
                        </motion.p>
                        <motion.p
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2 }}
                            className="text-base md:text-xl text-muted-foreground leading-relaxed mb-10 max-w-3xl mx-auto"
                        >
                            Through BeeYield&apos;s partnership with <strong className="text-neutral-900">Apisense</strong>, we combine in-hive biological signals, environmental and satellite data with AI to understand what is happening inside pollination systems, predict what comes next, and help beekeepers act earlier.
                        </motion.p>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.3 }}
                            className="flex flex-col sm:flex-row flex-wrap gap-4 justify-center mb-12"
                        >
                            <Button
                                size="lg"
                                className="h-14 px-8 bg-beeyield-green text-neutral-950 font-bold text-xs rounded-2xl hover:bg-emerald-600 hover:text-white transition-all shadow-xl shadow-beeyield-green/25"
                                onClick={() => document.getElementById('partnership')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Explore Our Partnership <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                            <Button
                                asChild
                                size="lg"
                                variant="outline"
                                className="h-14 px-8 border-emerald-200 bg-white/85 text-emerald-900 font-bold text-xs rounded-2xl hover:bg-emerald-50 transition-all backdrop-blur-sm"
                            >
                                <a href={APISENSE_BEE_HEALTH_URL} target="_blank" rel="noopener noreferrer">
                                    Explore Bee Health Intelligence <ExternalLink className="ml-2 h-4 w-4" />
                                </a>
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                className="h-14 px-8 border-neutral-200 bg-white/80 text-neutral-900 font-bold text-xs rounded-2xl hover:bg-neutral-50 transition-all backdrop-blur-sm"
                                onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Join 2026 Field Research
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
                                { value: "Up to 95%", label: "Disease recognition accuracy" },
                                { value: "Up to 85%", label: "Spread prediction accuracy" },
                                { value: "VitalSensor", label: "In-hive biological & acoustic sensing" },
                                { value: "Pro AI", label: "Satellite, photo & signal intelligence" },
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

      {/* ═══════════════════════════════════════════════════════════════
          TURNING NATURE INTO INTELLIGENCE — BIOLOGICAL INTELLIGENCE FOUNDATION
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-white relative overflow-hidden border-b border-neutral-100">
          <div className="container mx-auto px-4 relative z-10">
              <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 max-w-6xl mx-auto mb-16 items-stretch">
                  {/* Left Column — Resilient Agriculture Starts With Healthier Bees */}
                  <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      className="space-y-6"
                  >
                      <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider mb-2 inline-block">
                          BeeYield × Apisense Mission
                      </Badge>
                      <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 leading-tight">
                        The future of resilient agriculture starts with{" "}
                        <span className="text-beeyield-green">healthier bees.</span>
                      </h2>
                      <p className="text-lg text-muted-foreground leading-relaxed pt-2">
                        <strong className="text-neutral-900">Apisense</strong> was born from the real challenges beekeepers face every day &mdash; from protecting colony health to understanding what is happening inside the hive. Together with BeeYield in the field, we deploy smart, accessible technology that combines biological signals, environmental data, and AI with easy-to-use digital tools, turning complex data into clear, actionable insights.
                      </p>
                      <p className="text-lg text-muted-foreground leading-relaxed">
                        This helps beekeepers and pollination teams understand what is happening earlier, detect risks before problems become visible, and make better-informed decisions.
                      </p>
                      <p className="text-lg text-muted-foreground leading-relaxed">
                        Healthy, strong colonies are fundamental to effective pollination, and pollination is fundamental to agriculture and food production. Today, our partnership applies this technology to both <strong className="text-neutral-900">understanding bee health</strong> and <strong className="text-neutral-900">measuring pollination performance</strong>.
                      </p>
                  </motion.div>
 
                  {/* Right Column — Biological Intelligence Foundation */}
                  <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.1 }}
                      className="space-y-6 bg-neutral-50 p-8 sm:p-10 rounded-[2.5rem] border border-neutral-100 h-full flex flex-col justify-center"
                  >
                      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 text-amber-700 text-[10px] font-bold uppercase tracking-wider w-fit">
                          <Brain className="h-3.5 w-3.5" />
                          Technology Foundation
                      </div>
                      <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 leading-tight">
                          Biological Intelligence, <br />
                          <span className="text-beeyield-green">the foundation behind Apisense</span>
                      </h3>
                      <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                          <strong className="text-neutral-900">Biological Intelligence</strong> is the technology layer that connects living systems with data and AI. Apisense combines advanced sensing with biological, acoustic, environmental, geospatial, and satellite-derived data, creating a continuously evolving picture of how biological systems behave and change.
                      </p>
                      <div className="bg-white p-5 rounded-2xl border border-emerald-200/80 shadow-sm">
                          <p className="font-bold text-neutral-900 leading-relaxed flex items-start gap-3">
                              <Sparkles className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
                              <span>Biological Intelligence tells you why, what happens next, and what to do about it.</span>
                          </p>
                      </div>
                      <p className="text-sm text-neutral-600 leading-relaxed font-medium">
                          Built on this foundation, <strong className="text-neutral-900">Bee Health Intelligence</strong> and <strong className="text-neutral-900">Pollination Intelligence</strong> translate the same technological capability into two real-world applications powering BeeYield&apos;s apiaries.
                      </p>
                      
                      <div className="pt-2 flex flex-col sm:flex-row gap-3">
                          <Button size="lg" className="flex-1 bg-beeyield-green hover:bg-emerald-600 text-neutral-950 hover:text-white shadow-xl shadow-beeyield-green/20 transition-all rounded-xl font-bold" onClick={() => document.getElementById('vitalsensor-workflow')?.scrollIntoView({ behavior: 'smooth' })}>
                              See VitalSensor & Pro AI <ArrowRight className="ml-2 h-4 w-4" />
                          </Button>
                          <Button asChild size="lg" variant="outline" className="rounded-xl font-bold border-neutral-200 hover:bg-white">
                              <a href={APISENSE_BEE_HEALTH_URL} target="_blank" rel="noopener noreferrer">
                                  apisense.ai <ExternalLink className="ml-2 h-4 w-4" />
                              </a>
                          </Button>
                      </div>
                  </motion.div>
              </div>

              {/* FROM INTELLIGENCE TO IMPACT — TWO APPLICATIONS */}
              <div className="max-w-6xl mx-auto mb-20">
                  <div className="text-center mb-10">
                      <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider mb-3">
                          From Intelligence to Impact
                      </Badge>
                      <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 tracking-tight">
                          Two Real-World Applications Built on <span className="text-beeyield-green">Biological Intelligence</span>
                      </h3>
                  </div>
                  <div className="grid md:grid-cols-2 gap-8">
                      <motion.div
                          initial={{ opacity: 0, y: 20 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true }}
                          className="bg-gradient-to-br from-emerald-50/80 via-white to-white p-8 sm:p-10 rounded-[2.25rem] border border-emerald-200/70 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-6"
                      >
                          <div className="space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                  <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-700 bg-emerald-100/80 px-3 py-1 rounded-full">
                                      Protect Bee Health
                                  </span>
                                  <HeartPulse className="h-6 w-6 text-beeyield-green" />
                              </div>
                              <h4 className="text-2xl font-bold text-neutral-900 tracking-tight">Bee Health Intelligence</h4>
                              <p className="text-neutral-600 leading-relaxed">
                                  Understand, monitor, and predict colony health before visible symptoms appear &mdash; combining Apisense VitalSensor, Pro AI, pheromone-related signals, bioacoustics, and inspection records to detect Foulbrood, Nosema, and Varroa early.
                              </p>
                          </div>
                          <div>
                              <a
                                  href={APISENSE_BEE_HEALTH_URL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 font-bold text-sm text-beeyield-green hover:text-emerald-700 transition-colors"
                              >
                                  Explore Bee Health Intelligence <ExternalLink className="h-4 w-4" />
                              </a>
                          </div>
                      </motion.div>

                      <motion.div
                          initial={{ opacity: 0, y: 20 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true }}
                          transition={{ delay: 0.1 }}
                          className="bg-gradient-to-br from-amber-50/70 via-white to-white p-8 sm:p-10 rounded-[2.25rem] border border-amber-200/70 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-6"
                      >
                          <div className="space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                  <span className="text-[11px] font-bold uppercase tracking-widest text-amber-800 bg-amber-100/80 px-3 py-1 rounded-full">
                                      Measure Pollination Performance
                                  </span>
                                  <Layers className="h-6 w-6 text-amber-600" />
                              </div>
                              <h4 className="text-2xl font-bold text-neutral-900 tracking-tight">Pollination Intelligence</h4>
                              <p className="text-neutral-600 leading-relaxed">
                                  Apply the same Biological Intelligence foundation across BeeYield&apos;s partner orchards to measure colony vigor, foraging density, and environmental conditions &mdash; advancing resilient agriculture from stronger colonies to stronger harvests.
                              </p>
                          </div>
                          <div>
                              <Link
                                  to="/precision-pollination"
                                  className="inline-flex items-center gap-2 font-bold text-sm text-amber-700 hover:text-amber-800 transition-colors"
                              >
                                  Explore BeeYield Precision Pollination <ArrowRight className="h-4 w-4" />
                              </Link>
                          </div>
                      </motion.div>
                  </div>
              </div>

              {/* THREAT CARDS */}
              <div className="grid md:grid-cols-3 gap-8 max-w-6xl mx-auto">
                  <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="bg-white p-10 rounded-[2rem] border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-amber-200 transition-all duration-300 group">
                      <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                          <AlertTriangle className="h-7 w-7" />
                      </div>
                      <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Limited possibilities</h3>
                      <p className="text-neutral-500 leading-relaxed font-medium">Inspecting hives manually takes time and relies on proficiency in detecting signs of disease.</p>
                  </motion.div>
                  
                  <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }} className="bg-white p-10 rounded-[2rem] border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-rose-200 transition-all duration-300 group">
                      <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                          <Activity className="h-7 w-7" />
                      </div>
                      <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Low detection rate</h3>
                      <p className="text-neutral-500 leading-relaxed font-medium">Bee diseases are often detected too late, which hinders effective treatment.</p>
                  </motion.div>

                  <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 }} className="bg-white p-10 rounded-[2rem] border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl hover:border-violet-200 transition-all duration-300 group">
                      <div className="w-14 h-14 bg-violet-50 text-violet-600 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform">
                          <Bug className="h-7 w-7" />
                      </div>
                      <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">Rising threat</h3>
                      <p className="text-neutral-500 leading-relaxed font-medium">Incidence of foulbrood, varroosis, and nosemosis is growing consistently.</p>
                  </motion.div>
              </div>
          </div>
      </section>

            {/* ═══════════════════════════════════════════════════════════════
                BEE HEALTH INTELLIGENCE — APISENSE VITALSENSOR & PRO AI
            ═══════════════════════════════════════════════════════════════ */}
            <section id="vitalsensor-workflow" className="py-24 lg:py-32 bg-[#FAFAF8] border-b border-neutral-200/80 relative overflow-hidden">
                <div className="container mx-auto px-4 max-w-6xl relative z-10 space-y-20">
                    {/* Intro — Translating the language of bees into clear data */}
                    <div className="text-center max-w-3xl mx-auto">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-5 py-2 font-semibold text-[10px] uppercase tracking-wider rounded-full">
                            Bee Health Intelligence · VitalSensor &amp; Pro AI
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-5 leading-tight">
                            Translating the language of bees into{" "}
                            <span className="text-beeyield-green">clear data</span>
                        </h2>
                        <p className="text-lg text-muted-foreground leading-relaxed">
                            We combine in-hive biological signals, satellite data and AI analysis to help beekeepers better understand their colonies&apos; condition.
                        </p>
                    </div>

                    {/* Understand colony health before problems become visible */}
                    <div className="grid lg:grid-cols-12 gap-10 items-stretch">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="lg:col-span-7 bg-white p-8 sm:p-10 rounded-[2.5rem] border border-neutral-200/80 shadow-sm flex flex-col justify-between gap-6"
                        >
                            <div className="space-y-5">
                                <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight leading-tight">
                                    Understand colony health{" "}
                                    <span className="text-beeyield-green">before problems become visible</span>
                                </h3>
                                <p className="text-base text-neutral-700 leading-relaxed">
                                    <strong className="text-neutral-900">Apisense VitalSensor and Pro AI</strong> is an intelligent hive monitoring system created to help beekeepers detect threats before they spread through the apiary. It supports early recognition of risk patterns associated with serious colony threats, including <strong className="text-neutral-900">foulbrood, Nosema and Varroa</strong>, giving the beekeeper time to react when it matters most.
                                </p>
                                <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                                    Installed directly in the hive, <strong className="text-neutral-900">Apisense VitalSensor</strong> monitors key signals from the colony and its environment without unnecessary disturbance. <strong className="text-neutral-900">Apisense Pro AI</strong> combines pheromone-related hive signals, bioacoustic data, satellite data, inspection photos and beekeeper notes as well as AI analysis in one clear view of colony condition.
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2">
                                {[
                                    { label: "Pheromone-related hive signals", icon: Layers },
                                    { label: "Bioacoustic data", icon: Mic },
                                    { label: "Satellite data", icon: Satellite },
                                    { label: "Inspection photos & notes", icon: Camera },
                                    { label: "Pro AI analysis", icon: Brain },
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
                                <div className="bg-white p-6 rounded-[2rem] border border-neutral-200/80 shadow-sm">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                        Up to
                                    </span>
                                    <div className="text-4xl sm:text-5xl font-black text-beeyield-green tracking-tighter mb-2">
                                        95%
                                    </div>
                                    <p className="text-xs sm:text-sm font-semibold text-neutral-700 leading-snug">
                                        accuracy in disease recognition
                                    </p>
                                </div>
                                <div className="bg-white p-6 rounded-[2rem] border border-neutral-200/80 shadow-sm">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                        Up to
                                    </span>
                                    <div className="text-4xl sm:text-5xl font-black text-amber-500 tracking-tighter mb-2">
                                        85%
                                    </div>
                                    <p className="text-xs sm:text-sm font-semibold text-neutral-700 leading-snug">
                                        accuracy in disease spread prediction
                                    </p>
                                </div>
                            </div>

                            {/* VitalSensor In-Hive Visual */}
                            <div className="relative rounded-[2rem] overflow-hidden border border-neutral-200/80 shadow-md flex-1 min-h-[220px]">
                                <img
                                    src={APISENSE_SENSOR_LANDSCAPE}
                                    alt="Apisense VitalSensor installed directly inside the hive without unnecessary disturbance"
                                    className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-5">
                                    <p className="text-xs font-semibold text-white/95 leading-relaxed">
                                        Apisense VitalSensor — installed directly inside the hive for continuous, disturbance-free colony monitoring.
                                    </p>
                                </div>
                            </div>
                        </motion.div>
                    </div>

                    {/* From hive signals to clear beekeeping decisions — 6-Step Interactive Tabs */}
                    <div className="space-y-10">
                        <div className="text-center max-w-3xl mx-auto">
                            <h3 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight mb-4">
                                From hive signals to{" "}
                                <span className="text-beeyield-green">clear beekeeping decisions</span>
                            </h3>
                            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                                Every colony leaves traces of its condition: in the air inside the hive, in its sound, and the environment around the apiary. Apisense collects in-hive signals and satellite data, analyzes them and turns them into practical information for the beekeeper.
                            </p>
                        </div>

                        <div className="grid lg:grid-cols-12 gap-8 items-start">
                            {/* 6-Step Selector List */}
                            <div className="lg:col-span-5 space-y-3" role="tablist" aria-label="Apisense 6-step workflow">
                                {APISENSE_WORKFLOW_STEPS.map((item, idx) => {
                                    const isActive = activeWorkflowStep === idx;
                                    return (
                                        <button
                                            key={item.step}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() => setActiveWorkflowStep(idx)}
                                            className={`w-full text-left p-5 rounded-2xl border transition-all duration-300 ${
                                                isActive
                                                    ? "bg-white border-beeyield-green shadow-lg shadow-beeyield-green/10"
                                                    : "bg-white/75 border-neutral-200/70 hover:bg-white hover:border-neutral-300"
                                            }`}
                                        >
                                            <div className="flex items-start gap-4">
                                                <span
                                                    className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center text-xs font-black transition-colors ${
                                                        isActive
                                                            ? "bg-beeyield-green text-white"
                                                            : "bg-neutral-100 text-neutral-500"
                                                    }`}
                                                >
                                                    {item.step}
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <h4 className={`font-bold text-sm sm:text-base leading-snug ${isActive ? "text-neutral-900" : "text-neutral-700"}`}>
                                                        {item.title}
                                                    </h4>
                                                    {isActive && (
                                                        <p className="text-xs sm:text-sm text-neutral-600 mt-2 leading-relaxed">
                                                            {item.summary}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Active Step Visual & Technical Detail Panel */}
                            <motion.div
                                key={activeWorkflowStep}
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.25 }}
                                className="lg:col-span-7 bg-white rounded-[2.5rem] border border-neutral-200/80 shadow-[0_24px_60px_rgba(0,0,0,0.06)] overflow-hidden"
                            >
                                <div className="relative h-64 sm:h-80 bg-neutral-100 overflow-hidden">
                                    <img
                                        src={APISENSE_WORKFLOW_STEPS[activeWorkflowStep].image}
                                        alt={APISENSE_WORKFLOW_STEPS[activeWorkflowStep].title}
                                        className="w-full h-full object-cover"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                                    <div className="absolute top-5 left-5 flex flex-wrap gap-2">
                                        <Badge className="bg-beeyield-green text-white border-none text-[10px] font-bold px-3 py-1 rounded-full">
                                            Step {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].step} of 06
                                        </Badge>
                                        <Badge className="bg-white/90 text-neutral-900 border-none text-[10px] font-bold px-3 py-1 rounded-full backdrop-blur-sm">
                                            {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].badge}
                                        </Badge>
                                    </div>
                                    <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-4">
                                        <span className="text-xs font-semibold text-white/95 bg-black/45 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-white/15">
                                            {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].signalLabel}
                                        </span>
                                    </div>
                                </div>

                                <div className="p-8 sm:p-10 space-y-5">
                                    <h4 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                                        {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].title}
                                    </h4>
                                    <p className="text-base text-neutral-700 font-medium leading-relaxed">
                                        {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].summary}
                                    </p>
                                    <p className="text-sm text-muted-foreground leading-relaxed">
                                        {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].detail}
                                    </p>

                                    <div className="pt-4 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-4">
                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="rounded-xl"
                                                onClick={() =>
                                                    setActiveWorkflowStep(
                                                        (prev) => (prev - 1 + APISENSE_WORKFLOW_STEPS.length) % APISENSE_WORKFLOW_STEPS.length
                                                    )
                                                }
                                                aria-label="Previous workflow step"
                                            >
                                                <ChevronLeft className="h-4 w-4 mr-1" /> Prev
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="rounded-xl bg-beeyield-green hover:bg-emerald-600 text-white"
                                                onClick={() =>
                                                    setActiveWorkflowStep((prev) => (prev + 1) % APISENSE_WORKFLOW_STEPS.length)
                                                }
                                                aria-label="Next workflow step"
                                            >
                                                Next <ChevronRight className="h-4 w-4 ml-1" />
                                            </Button>
                                        </div>

                                        <a
                                            href={`${APISENSE_BEE_HEALTH_URL}#w-tabs-0-data-w-pane-${activeWorkflowStep}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 text-xs font-bold text-beeyield-green hover:underline"
                                        >
                                            View step on apisense.ai <ExternalLink className="h-3.5 w-3.5" />
                                        </a>
                                    </div>
                                </div>
                            </motion.div>
                        </div>
                    </div>

                    {/* Two Core Value Callouts — Inside Out + Detect Disease Earlier */}
                    <div className="grid md:grid-cols-2 gap-8">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="bg-white p-8 sm:p-10 rounded-[2.25rem] border border-neutral-200/80 shadow-sm hover:shadow-lg hover:border-beeyield-green/30 transition-all space-y-4"
                        >
                            <div className="h-12 w-12 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                                <Layers className="h-6 w-6" />
                            </div>
                            <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">
                                Understand your bees from the inside out
                            </h3>
                            <p className="text-neutral-600 leading-relaxed">
                                Sensors placed inside the hive monitor pheromone-related signals and colony sounds, helping reveal changes that may not yet be visible during a regular inspection.
                            </p>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="bg-white p-8 sm:p-10 rounded-[2.25rem] border border-neutral-200/80 shadow-sm hover:shadow-lg hover:border-amber-300 transition-all space-y-4"
                        >
                            <div className="h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                                <ShieldCheck className="h-6 w-6" />
                            </div>
                            <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">
                                Detect disease earlier
                            </h3>
                            <p className="text-neutral-600 leading-relaxed">
                                Apisense helps identify the first signs of foulbrood, Nosema and Varroa, so the beekeeper can verify and act before the problem affects more colonies.
                            </p>
                        </motion.div>
                    </div>
                </div>
            </section>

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
                            <div className="relative rounded-[3rem] overflow-hidden shadow-[0_32px_64px_-16px_rgba(0,0,0,0.12)] aspect-square bg-neutral-100 group">
                                <img
                                    src={HIVE_INSPECTION_2}
                                    alt="Apisense IoT Sensor probe installed inside active beehive cluster"
                                    className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform"
                                    style={{ transitionDuration: '2000ms' }}
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-white/95 via-white/40 to-transparent" />
                                <div className="absolute bottom-6 left-6 right-6 sm:bottom-10 sm:left-10 sm:right-10 p-6 sm:p-8 bg-white/90 backdrop-blur-2xl rounded-[2rem] border border-neutral-200/80 shadow-xl">
                                    <div className="flex items-center gap-3 mb-4">
                                        <Quote className="w-5 h-5 text-emerald-600 shrink-0 fill-emerald-600/20" />
                                        <div className="h-0.5 w-10 bg-emerald-600" />
                                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700">Timothy Nduva • Founder & CEO</span>
                                    </div>
                                    <p className="text-neutral-900 text-base sm:text-lg md:text-xl font-bold leading-relaxed tracking-tight italic">
                                        “Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”
                                    </p>
                                    <div className="mt-4 flex items-center gap-3 pt-3 border-t border-neutral-200/60">
                                      <img src={TIMOTHY_PHOTO} alt="Timothy Nduva" className="w-9 h-9 rounded-full object-cover border-2 border-emerald-500 shadow-sm" />
                                      <div>
                                        <div className="font-bold text-neutral-900 text-sm flex items-center gap-2">
                                          Timothy Nduva
                                          <span className="inline-flex items-center text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold border border-emerald-300">Founder & CEO</span>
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
                                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider">
                                    The BeeYield × Apisense Partnership
                                </Badge>
                                <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                                    Translating the Language of Bees <br />
                                    <span className="text-beeyield-green">into Clear Data</span>
                                </h2>
                                <p className="text-lg text-muted-foreground leading-relaxed mb-5">
                                    At <strong className="text-neutral-900">BeeYield</strong>, our mission is to deliver precision pollination that boosts farm yields while safeguarding the world&apos;s most vital agricultural workforce: the bees.
                                </p>
                                <p className="text-lg text-muted-foreground leading-relaxed mb-5">
                                    As an official <strong className="text-neutral-900">Apisense 2026 Global Field Research Partner</strong>, BeeYield deploys <strong className="text-neutral-900">Apisense VitalSensor</strong> and <strong className="text-neutral-900">Apisense Pro AI</strong> across live East African apiaries (20 in-hive devices, 1 in-land monitoring station, and precision weight scales) — validating Biological Intelligence under real tropical and commercial orchard conditions.
                                </p>
                                <p className="text-base text-neutral-600 leading-relaxed font-medium">
                                    Together, we combine in-hive biological signals, satellite data, frame inspection photos, and AI analysis to detect threats before they spread through the apiary.
                                </p>
                            </div>

                            <div className="grid gap-6 pt-2">
                                <div className="flex items-start gap-5 group">
                                    <div className="h-14 w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-beeyield-green group-hover:border-beeyield-green transition-all shadow-sm">
                                        <Microscope className="w-6 h-6 text-beeyield-green group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h4 className="text-xl font-bold text-neutral-900 tracking-tight mb-2">Understand your bees from the inside out</h4>
                                        <p className="text-neutral-500 font-medium leading-relaxed">Sensors placed inside the hive monitor pheromone-related signals and colony sounds, helping reveal changes that may not yet be visible during a regular inspection.</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-5 group">
                                    <div className="h-14 w-14 shrink-0 rounded-2xl bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-amber-400 group-hover:border-amber-400 transition-all shadow-sm">
                                        <Shield className="w-6 h-6 text-amber-500 group-hover:text-white transition-colors" />
                                    </div>
                                    <div>
                                        <h4 className="text-xl font-bold text-neutral-900 tracking-tight mb-2">Detect disease earlier</h4>
                                        <p className="text-neutral-500 font-medium leading-relaxed">Apisense helps identify the first signs of foulbrood, Nosema, and Varroa, so the beekeeper can verify and act before the problem affects more colonies.</p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-2">
                                <a
                                    href={APISENSE_BEE_HEALTH_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-neutral-900 text-white hover:bg-beeyield-green hover:text-neutral-950 font-bold text-xs transition-all shadow-lg"
                                >
                                    Visit Apisense Bee Health Intelligence <ExternalLink className="w-4 h-4" />
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            
            {/* ───────────────────────────────────────────────────────────────
                EXECUTIVE VISION • TIMOTHY NDUVA STATEMENT ON BEE HEALTH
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
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-beeyield-green/10 border border-beeyield-green/20 text-beeyield-green text-[11px] font-bold uppercase tracking-widest mb-8">
                            <Quote className="w-3.5 h-3.5 fill-beeyield-green/20" />
                            Executive Vision • Colony Health & Conservation
                        </div>
                        <blockquote className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-snug sm:leading-tight text-neutral-900 mb-10 max-w-3xl mx-auto italic">
                            “Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”
                        </blockquote>
                        <div className="flex items-center justify-center gap-4">
                            <img
                                src={TIMOTHY_PHOTO}
                                alt="Timothy Nduva"
                                className="w-14 h-14 rounded-full object-cover border-2 border-beeyield-green shadow-xl"
                            />
                            <div className="text-left">
                                <div className="font-bold text-neutral-900 text-base sm:text-lg flex items-center gap-2">
                                    Timothy Nduva
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Founder & CEO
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

            {/* ─────────────────────────────────────────────────────────────
                HOW MUCH YOU SHOULD LOVE BEES • HIVE HEALTH & MONITORING SHOWCASE
            ───────────────────────────────────────────────────────────── */}
            <section className="py-24 bg-white border-b border-neutral-100">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="text-center max-w-3xl mx-auto mb-14">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-300 text-amber-700 text-xs font-bold uppercase tracking-wider mb-4">
                            <HeartPulse className="w-3.5 h-3.5 text-amber-600" />
                            Colony Devotion & Care
                        </div>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                            How Much You Should <span className="text-beeyield-green">Love Bees</span>
                        </h2>
                        <p className="text-lg text-muted-foreground leading-relaxed">
                            True devotion to honeybee survival means round-the-clock stewardship. Our Hive Health & Colony Monitoring system provides full-spectrum diagnostic visibility &mdash; tracking brood temperatures, internal humidity, colony weight, acoustic disease markers, and Asian hornet threats in real time.
                        </p>
                    </div>

                    {/* Screenshot Container */}
                    <div className="relative mx-auto max-w-5xl mb-14">
                        <div className="rounded-[2.5rem] overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white p-2 sm:p-4">
                            <div className="rounded-[2rem] overflow-hidden border border-neutral-100 bg-[#FAF9F5]">
                                <img
                                    src="/images/dashboard/dashboard-hive-telemetry.png"
                                    alt="Hive Health and Colony Monitoring dashboard showing active hive biometrics, acoustic audits, and Varroa guard"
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
                            title: "Physical IoT Telemetry",
                            desc: "Brood chamber thermal stability, in-hive humidity, and sub-gram colony weight scale tracking.",
                            icon: Thermometer,
                          },
                          {
                            title: "Acoustic Pathogen Audits",
                            desc: "Continuous acoustic frequency inspection detecting Varroa stress harmonics before colony collapse.",
                            icon: Activity,
                          },
                          {
                            title: "Asian Hornet Defense",
                            desc: "Real-time invasive hornet (Vespa velutina) sensor monitoring to shield entrance gates.",
                            icon: Shield,
                          },
                          {
                            title: "VitalSensor Wireless Link",
                            desc: "Zero-disturbance Bluetooth telemetry keeping beekeepers informed without unsealing the brood box.",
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
                                <h4 className="font-bold text-neutral-900 text-sm">{pillar.title}</h4>
                                <p className="text-xs text-muted-foreground leading-relaxed">{pillar.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

{/* ═══════════════════════════════════════════════════════════════
                APISENSE VITALSENSOR & PRO AI — 6-STEP BEE HEALTH WORKFLOW
            ═══════════════════════════════════════════════════════════════ */}
            <section id="vitalsensor-workflow" className="py-28 bg-neutral-50/70 border-y border-neutral-100 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-[0.02] pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    {/* VitalSensor & Pro AI Overview Card */}
                    <div className="max-w-6xl mx-auto mb-24 bg-white rounded-[2.75rem] border border-neutral-200/80 shadow-[0_24px_60px_rgba(0,0,0,0.05)] overflow-hidden">
                        <div className="grid lg:grid-cols-12 items-center">
                            <div className="lg:col-span-7 p-8 sm:p-12 lg:p-14 space-y-6">
                                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider">
                                    Apisense VitalSensor & Pro AI
                                </Badge>
                                <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                                    Understand colony health <span className="text-beeyield-green">before problems become visible</span>
                                </h2>
                                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                                    <strong className="text-neutral-900">Apisense VitalSensor and Pro AI</strong> is an intelligent hive monitoring system created to help beekeepers detect threats before they spread through the apiary. It supports early recognition of risk patterns associated with serious colony threats, including <strong className="text-neutral-900">foulbrood, Nosema, and Varroa</strong>, giving the beekeeper time to react when it matters most.
                                </p>
                                <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                                    Installed directly in the hive, <strong className="text-neutral-900">Apisense VitalSensor</strong> monitors key signals from the colony and its environment without unnecessary disturbance. <strong className="text-neutral-900">Apisense Pro AI</strong> combines pheromone-related hive signals, bioacoustic data, satellite data, inspection photos, and beekeeper notes as well as AI analysis in one clear view of colony condition.
                                </p>
                                <div className="grid sm:grid-cols-2 gap-4 pt-2">
                                    <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/70">
                                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Up to</div>
                                        <div className="text-3xl sm:text-4xl font-black text-beeyield-green tracking-tight">95%</div>
                                        <div className="text-xs font-semibold text-neutral-700 mt-1">Accuracy in disease recognition</div>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Up to</div>
                                        <div className="text-3xl sm:text-4xl font-black text-amber-600 tracking-tight">85%</div>
                                        <div className="text-xs font-semibold text-neutral-700 mt-1">Accuracy in disease spread prediction</div>
                                    </div>
                                </div>
                            </div>
                            <div className="lg:col-span-5 h-full bg-neutral-100 relative min-h-[300px] lg:min-h-[460px]">
                                <img
                                    src={APISENSE_SENSOR_LANDSCAPE}
                                    alt="Apisense VitalSensor in-hive monitoring hardware"
                                    className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/65 via-transparent to-transparent" />
                                <div className="absolute bottom-5 left-5 right-5 bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-lg border border-white/60">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-beeyield-green">Active in BeeYield Apiaries</span>
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-neutral-500">
                                            <Camera className="w-3 h-3 text-beeyield-green" /> VitalSensor + Pro AI
                                        </span>
                                    </div>
                                    <p className="text-xs font-semibold text-neutral-800">
                                        Pheromone-related signals • Bioacoustics • Satellite data • Frame inspection photos
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Interactive 6-Step Workflow — From hive signals to clear beekeeping decisions */}
                    <div className="max-w-6xl mx-auto mb-24">
                        <div className="text-center mb-14 max-w-3xl mx-auto">
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-5 py-2 font-semibold text-[10px] uppercase tracking-wider rounded-full">
                                End-to-End Colony Workflow
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">
                                From hive signals to <span className="text-beeyield-green">clear beekeeping decisions</span>
                            </h2>
                            <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                            <p className="text-muted-foreground leading-relaxed">
                                Every colony leaves traces of its condition: in the air inside the hive, in its sound, and the environment around the apiary. Apisense collects in-hive signals and satellite data, analyzes them, and turns them into practical information for the beekeeper.
                            </p>
                        </div>

                        <div className="grid lg:grid-cols-12 gap-8 items-start">
                            {/* Left: 6 Interactive Step Buttons */}
                            <div className="lg:col-span-5 space-y-3">
                                {APISENSE_WORKFLOW_STEPS.map((item, idx) => {
                                    const isSelected = activeWorkflowStep === idx;
                                    return (
                                        <button
                                            key={item.step}
                                            type="button"
                                            onClick={() => setActiveWorkflowStep(idx)}
                                            className={`w-full text-left p-4 sm:p-5 rounded-2xl border transition-all duration-300 ${
                                                isSelected
                                                    ? "bg-white border-beeyield-green shadow-[0_12px_32px_rgba(16,185,129,0.12)]"
                                                    : "bg-white/70 border-neutral-200/70 hover:bg-white hover:border-neutral-300"
                                            }`}
                                        >
                                            <div className="flex items-start gap-4">
                                                <div className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center font-extrabold text-xs transition-colors ${
                                                    isSelected
                                                        ? "bg-beeyield-green text-neutral-950"
                                                        : "bg-neutral-100 text-neutral-500"
                                                }`}>
                                                    {item.step}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className={`font-bold text-sm sm:text-base tracking-tight ${isSelected ? "text-neutral-900" : "text-neutral-700"}`}>
                                                        {item.title}
                                                    </div>
                                                    {isSelected && (
                                                        <p className="text-xs sm:text-sm text-neutral-600 mt-1.5 leading-relaxed">
                                                            {item.summary}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Right: Active Step Showcase Card */}
                            <div className="lg:col-span-7">
                                <motion.div
                                    key={activeWorkflowStep}
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.3 }}
                                    className="bg-white rounded-[2.5rem] border border-neutral-200/80 shadow-[0_24px_60px_rgba(0,0,0,0.06)] overflow-hidden"
                                >
                                    <div className="relative h-64 sm:h-80 bg-neutral-100 overflow-hidden">
                                        <img
                                            src={APISENSE_WORKFLOW_STEPS[activeWorkflowStep].image}
                                            alt={APISENSE_WORKFLOW_STEPS[activeWorkflowStep].title}
                                            className="w-full h-full object-cover"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-neutral-950/15 to-transparent" />
                                        <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2">
                                            <Badge className="bg-beeyield-green text-neutral-950 border-none font-bold text-[10px] px-3 py-1 rounded-full">
                                                Step {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].step} of 06
                                            </Badge>
                                            <Badge className="bg-white/90 text-neutral-900 border-none font-semibold text-[10px] px-3 py-1 rounded-full">
                                                {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].badge}
                                            </Badge>
                                        </div>
                                        <div className="absolute bottom-4 left-5 right-5 text-white">
                                            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                                                {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].signalLabel}
                                            </div>
                                            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
                                                {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].title}
                                            </h3>
                                        </div>
                                    </div>
                                    <div className="p-7 sm:p-9 space-y-5">
                                        <p className="text-base sm:text-lg font-semibold text-neutral-900 leading-relaxed">
                                            {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].summary}
                                        </p>
                                        <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                                            {APISENSE_WORKFLOW_STEPS[activeWorkflowStep].detail}
                                        </p>
                                        <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-4">
                                            <div className="flex items-center gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="rounded-xl"
                                                    onClick={() => setActiveWorkflowStep((prev) => (prev - 1 + APISENSE_WORKFLOW_STEPS.length) % APISENSE_WORKFLOW_STEPS.length)}
                                                >
                                                    <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="rounded-xl bg-beeyield-green text-neutral-950 hover:bg-emerald-600 hover:text-white font-bold"
                                                    onClick={() => setActiveWorkflowStep((prev) => (prev + 1) % APISENSE_WORKFLOW_STEPS.length)}
                                                >
                                                    Next Step <ChevronRight className="h-4 w-4 ml-1" />
                                                </Button>
                                            </div>
                                            <a
                                                href={APISENSE_BEE_HEALTH_URL}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-bold text-beeyield-green hover:text-emerald-700 transition-colors"
                                            >
                                                Explore on apisense.ai <ExternalLink className="h-3.5 w-3.5" />
                                            </a>
                                        </div>
                                    </div>
                                </motion.div>
                            </div>
                        </div>
                    </div>

                    {/* How Does Apisense Work — 4 Sensing & AI Pillars */}
                    <div className="text-center mb-16">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Apisense Technology Stack
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">How Does Apisense Work?</h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                            Apisense connects living bee colonies with real-time biological sensing, satellite telemetry, and AI—turning unseen hive signals into timely colony protection.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-12">
                        {howItWorks.map((item, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="bg-white p-12 rounded-[2.5rem] border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_60px_rgba(0,0,0,0.08)] hover:border-beeyield-green/20 transition-all duration-500 group"
                            >
                                <div className="mb-10 inline-flex items-center justify-center p-6 bg-neutral-50 rounded-3xl group-hover:bg-beeyield-green/10 transition-colors text-beeyield-green">
                                    {item.icon}
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-5 tracking-tight">{item.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {item.description}
                                </p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
                HIGH EFFICIENCY PROVEN BY RESEARCH
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 border-y border-neutral-200/80 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-12">
                        <div className="md:w-1/3">
                            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-neutral-900">
                                High efficiency <br />
                                <span className="text-beeyield-green">proven by research:</span>
                            </h2>
                        </div>
                        <div className="md:w-2/3 grid grid-cols-1 sm:grid-cols-2 gap-10 border-t md:border-t-0 md:border-l border-neutral-200 pt-10 md:pt-0 md:pl-12">
                            <div>
                                <span className="text-xs font-bold uppercase tracking-widest text-neutral-500 block mb-1">Up to</span>
                                <h3 className="text-6xl lg:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-br from-beeyield-green to-emerald-700 mb-4 tracking-tighter">95%</h3>
                                <h4 className="text-lg font-bold text-neutral-900 mb-2">Accuracy in disease recognition</h4>
                                <p className="text-neutral-600 text-sm leading-relaxed">Early recognition of risk patterns associated with foulbrood, Nosema, and Varroa across pheromone-related hive signals, bioacoustics, and inspection records.</p>
                            </div>
                            <div>
                                <span className="text-xs font-bold uppercase tracking-widest text-neutral-500 block mb-1">Up to</span>
                                <h3 className="text-6xl lg:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-br from-beeyield-green to-emerald-700 mb-4 tracking-tighter">85%</h3>
                                <h4 className="text-lg font-bold text-neutral-900 mb-2">Accuracy in disease spread prediction</h4>
                                <p className="text-neutral-600 text-sm leading-relaxed">Proactive spread forecasting and alerts help beekeepers verify and act before a threat affects more colonies across the apiary.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
                LIVE FIELD INSPECTION GALLERY — Multiple 3-Photo Slideshows
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-white text-neutral-900 border-b border-neutral-200/80 relative overflow-hidden">
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-16 max-w-3xl mx-auto">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-5 py-2 font-semibold text-[10px] uppercase tracking-wider rounded-full">
                            Real Hive Deployments
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold tracking-tight mb-4 text-neutral-900">
                            Live In-Hive <span className="text-beeyield-green">Sensor Inspections</span>
                        </h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-neutral-600 text-base leading-relaxed">
                            4 specialized 3-photo slideshows demonstrating early pathogen screening, autonomous field hardware, in-hive bio-sensors, and biocompatible comb integration.
                        </p>
                    </div>

                    {/* 4 Themed 3-Photo Slideshows Grid */}
                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
                        {/* Slideshow 1: In-Hive Disease Screening */}
                        <ThreePhotoSlideshow
                            slides={[
                                {
                                    image: "/images/diseases/hive-inspection-1.png",
                                    title: "In-Hive Sensor Deployment",
                                    subtitle: "Vertical probe between brood frames",
                                    badge: "Early Detection",
                                    description: "Gas & thermal gradient sensor tracking early Foulbrood and Varroa distress before visible comb symptoms appear."
                                },
                                {
                                    image: "/images/diseases/hive-inspection-3.png",
                                    title: "Brood Pathogen Screening",
                                    subtitle: "Microclimate thermal anomaly tracking",
                                    badge: "Thermal Profiling",
                                    description: "Monitors core brood nest thermoregulation stability within 0.1°C precision to detect fungal and viral stress."
                                },
                                {
                                    image: "/images/diseases/hive-comb-inspection-6.png",
                                    title: "Acoustic AI Diagnostic Sampling",
                                    subtitle: "High-fidelity bio-acoustic frequency analysis",
                                    badge: "Acoustic AI",
                                    description: "Continuous hive frequency FFT audio spectrum analysis detecting queenlessness and defensive agitation."
                                }
                            ]}
                            badge="Pathogen Defense"
                            title="Disease & Thermal Probes"
                            subtitle="In-hive VOC, acoustic & thermal sensors"
                            dark={false}
                        />

                        {/* Slideshow 2: Field Telemetry & Gateway */}
                        <ThreePhotoSlideshow
                            slides={[
                                {
                                    image: "/images/diseases/gateway-solar-node.png",
                                    title: "Autonomous Solar IoT Gateway",
                                    subtitle: "High-gain dual antenna LTE gateway",
                                    badge: "Solar Hub",
                                    description: "Off-grid transmission hub powering up to 100 sensor nodes across a commercial apiary."
                                },
                                {
                                    image: "/images/story/deployed-hive-antenna-1.png",
                                    title: "IoT Hive Stand Deployment",
                                    subtitle: "Solar antenna module on galvanized tin lid",
                                    badge: "22 Deployed Hives",
                                    description: "Autonomous transmission node standing on metal pole in Kenyan apiary during nighttime field check."
                                },
                                {
                                    image: "/images/story/deployed-hive-antenna-2.png",
                                    title: "Kenyan Top-Bar Hive Station",
                                    subtitle: "Anti-termite pole mount with solar transmission unit",
                                    badge: "45 Acres Served",
                                    description: "Field station deployed at orchard boundaries to monitor pollinator foraging density in real time."
                                }
                            ]}
                            badge="Field Hardware"
                            title="Solar Gateways & Stands"
                            subtitle="Autonomous field telemetry hubs"
                            dark={false}
                        />

                        {/* Slideshow 3: Bio-Sensor Interaction */}
                        <ThreePhotoSlideshow
                            slides={[
                                {
                                    image: "/images/story/apisense-bees-closeup-2.png",
                                    title: "Bee Interaction on ApiSense PCB",
                                    subtitle: "Live forager on non-toxic sensor board",
                                    badge: "Zero Rejection",
                                    description: "Direct observation of healthy worker bee landing on the ApiSense probe without distress signals."
                                },
                                {
                                    image: "/images/story/apisense-bees-cluster-1.png",
                                    title: "Active Colony Surrounding Probe",
                                    subtitle: "Hundreds of African honeybees on sensor",
                                    badge: "Bee Behavior",
                                    description: "Proves complete biological acceptance of the sensor probe inside the hive cavity."
                                },
                                {
                                    image: "/images/story/apisense-bees-closeup-1.png",
                                    title: "ApiSense Bio-Sensor Probe",
                                    subtitle: "Multi-sensor probe in traditional log cavity",
                                    badge: "Log Hive Validated",
                                    description: "Real-time acoustic and temperature tracking inside occupied traditional log hives."
                                }
                            ]}
                            badge="Biocompatibility"
                            title="ApiSense Bio-Sensors"
                            subtitle="Live bee interaction on PCB"
                            dark={false}
                        />

                        {/* Slideshow 4: Scales & Comb Wax */}
                        <ThreePhotoSlideshow
                            slides={[
                                {
                                    image: "/images/diseases/hive-scale-loadcell.png",
                                    title: "Under-Hive Continuous Scale",
                                    subtitle: "Sub-milligram load cell telemetry",
                                    badge: "Weight Telemetry",
                                    description: "Tracks daily honey accumulation, nectar flow dynamics, robbing events, and biomass departures."
                                },
                                {
                                    image: "/images/diseases/hive-comb-inspection-7.png",
                                    title: "Detect Bee Diseases & Brood Health",
                                    subtitle: "Early pathology detection on drawn brood frames",
                                    badge: "Disease Detection",
                                    description: "Visual and sensor-based screening of brood comb for American Foulbrood, chalkbrood, and Varroa-induced deformities."
                                },
                                {
                                    image: "/images/story/bee-colony-device-wide.jpg",
                                    title: "Thriving African Bee Cluster",
                                    subtitle: "Dense colony mass around sensor",
                                    badge: "Colony Vitality",
                                    description: "Full-depth cluster density confirms non-invasive sensor presence with zero colony disruption."
                                }
                            ]}
                            badge="Pathogen & Scales"
                            title="Scales & Disease Screening"
                            subtitle="Continuous scales & pathogen defense"
                            dark={false}
                        />
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
                SATELLITE DATA MONITORING — Split Layout
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-neutral-50 relative overflow-hidden border-b border-neutral-200">
                <div className="absolute top-0 right-0 w-1/3 h-full bg-beeyield-green/[0.03] -skew-x-12 translate-x-20 pointer-events-none" />
                
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center gap-16">
                        <div className="lg:w-1/2 space-y-8">
                            <div>
                                <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                                    Satellite Data Monitoring
                                </Badge>
                                <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                                    Environmental Risk <span className="text-beeyield-green">Mapping</span>
                                </h2>
                                <p className="text-lg text-muted-foreground leading-relaxed">
                                    The Apisense system harnesses real-time satellite telemetry to provide comprehensive insights into the macro-environmental conditions surrounding BeeYield apiaries in the <strong className="text-neutral-900">Kibwezi-Makueni agricultural corridor</strong>.
                                </p>
                            </div>
                            
                            <div className="space-y-6">
                                <div className="bg-white p-6 hover:p-7 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_20px_40px_rgb(0,0,0,0.08)] border border-neutral-100 hover:border-amber-200 transition-all duration-300 flex flex-col sm:flex-row gap-5 group">
                                    <div className="w-14 h-14 bg-amber-50 group-hover:bg-amber-100 transition-colors text-amber-500 rounded-xl flex items-center justify-center flex-shrink-0">
                                        <MapPin className="h-6 w-6" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-neutral-900 mb-2">Forage & Threat Overlay</h4>
                                        <p className="text-sm text-muted-foreground leading-relaxed">By cross-referencing precise hive coordinates with satellite data on local flora blooms and agricultural chemical drift, Apisense dynamically generates heatmaps of potential environmental risks unique to the Kenyan climate.</p>
                                    </div>
                                </div>
                                <div className="bg-white p-6 hover:p-7 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_20px_40px_rgb(0,0,0,0.08)] border border-neutral-100 hover:border-beeyield-green/30 transition-all duration-300 flex flex-col sm:flex-row gap-5 group">
                                    <div className="w-14 h-14 bg-beeyield-green/10 group-hover:bg-beeyield-green/20 transition-colors text-beeyield-green rounded-xl flex items-center justify-center flex-shrink-0">
                                        <Satellite className="h-6 w-6" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-neutral-900 mb-2">Predictive Deployment</h4>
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
                                className="relative rounded-[3rem] overflow-hidden shadow-[0_40px_80px_rgba(0,0,0,0.15)] border-8 border-white bg-neutral-200 h-full w-full group isolate"
                            >
                                <MapContainer 
                                    center={[-2.4167, 37.9667]} 
                                    zoom={12} 
                                    scrollWheelZoom={false}
                                    style={{ height: '100%', width: '100%', zIndex: 1 }}
                                    zoomControl={false}
                                >
                                    <TileLayer
                                        attribution='&copy; <a href="https://carto.com/attributions">CARTO</a>'
                                        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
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
                                                    <strong className="block text-xs mb-1 text-neutral-900">Node {sat.id}</strong>
                                                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Status: <span className={sat.status === 'Active' ? 'text-beeyield-green' : 'text-amber-500'}>{sat.status}</span></span>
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

            {/* ═══════════════════════════════════════════════════════════════
                WHY THIS MATTERS FOR PRECISION POLLINATION
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-white relative overflow-hidden">
                <div className="container mx-auto px-4">
                    <div className="text-center mb-20 max-w-3xl mx-auto">
                        <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Precision Agriculture
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-6">
                            Why This Matters for <span className="text-beeyield-green">Precision Pollination</span>
                        </h2>
                        <p className="text-lg text-muted-foreground leading-relaxed">
                            In precision agriculture, the health of the hive directly correlates to the quality of the pollination and the ultimate crop yield. The integration of Apisense into BeeYield's operations provides crucial advantages for both the bees and the growers.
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
                                className="flex flex-col md:flex-row gap-8 p-10 bg-neutral-50 rounded-[2rem] border border-neutral-100 hover:border-beeyield-green/20 hover:shadow-[0_20px_60px_rgba(0,0,0,0.06)] transition-all duration-500 group"
                            >
                                <div className="shrink-0 flex flex-col items-center md:items-start gap-4">
                                    <div className="h-16 w-16 rounded-2xl bg-white border border-neutral-100 flex items-center justify-center text-beeyield-green group-hover:bg-beeyield-green group-hover:text-white group-hover:border-beeyield-green transition-all shadow-sm">
                                        {adv.icon}
                                    </div>
                                    <Badge className="bg-beeyield-green/10 text-beeyield-green border-none text-[9px] font-bold px-3 py-1 rounded-lg whitespace-nowrap">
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

            {/* ═══════════════════════════════════════════════════════════════
                ADVANTAGE TABLE — BeeYield × Apisense
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 border-b border-neutral-200/80 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5 pointer-events-none" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-16 max-w-3xl mx-auto">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Technology × Pollination
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-4 text-neutral-900">
                            The BeeYield & Apisense <span className="text-beeyield-green">Advantage</span>
                        </h2>
                    </div>

                    <div className="max-w-6xl mx-auto space-y-4">
                        {/* Table Header */}
                        <div className="hidden md:grid md:grid-cols-3 gap-4 px-8 pb-4 border-b border-neutral-200">
                            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Feature</span>
                            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Apisense Technology</span>
                            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">BeeYield Pollination Benefit</span>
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

            {/* ═══════════════════════════════════════════════════════════════
                AI CAPABILITIES — What the Algorithms Do
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-24 bg-white border-b border-neutral-100">
                <div className="container mx-auto px-4">
                    <div className="grid lg:grid-cols-2 gap-20 items-center max-w-6xl mx-auto">
                        <div>
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-8 px-4 py-1.5 font-semibold text-[10px]">
                                Instant Alerts & Guidance
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-8">
                                AI-Powered <span className="text-beeyield-green">Decision Making</span>
                            </h2>
                            <p className="text-lg text-muted-foreground leading-relaxed mb-10">
                                When the Apisense system detects a risk in the hive, you immediately receive a notification with a diagnosis and recommendations for treating the colony and preventing the spread of disease within the apiary.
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
                                                ? "bg-beeyield-green text-neutral-950 shadow-md shadow-beeyield-green/20"
                                                : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                                        }`}
                                    >
                                        {screen.tabLabel}
                                    </button>
                                ))}
                            </div>

                            {/* Desktop Platform Frame Container */}
                            <div className="relative mx-auto w-full">
                                <div className="rounded-[2rem] overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.12)] border border-neutral-200/90 bg-white">
                                    <div className="px-4 py-2.5 bg-neutral-100/80 border-b border-neutral-200/70 flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-red-400/80" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                                        </div>
                                        <div className="text-[11px] font-mono text-neutral-500 font-medium truncate max-w-[220px]">
                                            app.beeyield.com/pathology
                                        </div>
                                        <Badge className="bg-beeyield-green/15 text-beeyield-green border-none text-[9px] font-bold px-2 py-0.5">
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
                                            className="w-full h-auto object-contain rounded-xl"
                                        />
                                    </div>
                                </div>

                                {/* Active Screen Info Card Overlay */}
                                <div className="mt-4 p-4 rounded-2xl bg-neutral-50 border border-neutral-200 shadow-sm">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                        <Badge className="bg-beeyield-green/10 text-beeyield-green text-[9px] font-bold px-2 py-0.5">
                                            {REAL_APP_SCREENS[activeAppScreenIdx].badge}
                                        </Badge>
                                        <span className="text-[10px] text-neutral-400 font-mono">Live Telemetry</span>
                                    </div>
                                    <h4 className="font-bold text-neutral-900 text-sm">
                                        {REAL_APP_SCREENS[activeAppScreenIdx].title}
                                    </h4>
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

            {/* ═══════════════════════════════════════════════════════════════
                BENEFITS GRID — 8 Benefits
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-neutral-50/50 border-b border-neutral-100">
                <div className="container mx-auto px-4">
                    <div className="text-center mb-24">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Operational Benefits
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">
                            Discover All the Benefits
                        </h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                        <p className="text-muted-foreground text-sm max-w-xl mx-auto">Why BeeYield's integration with Apisense delivers unmatched value for your apiary and pollination operations</p>
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
                        {benefits.map((benefit, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.06 }}
                                className="bg-white p-8 rounded-[2rem] border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_60px_rgba(0,0,0,0.08)] hover:border-beeyield-green/20 transition-all duration-500 group relative overflow-hidden"
                            >
                                {/* Numbered corner badge */}
                                <div className="absolute top-5 right-5 w-8 h-8 rounded-full bg-neutral-50 border border-neutral-100 flex items-center justify-center group-hover:bg-beeyield-green/10 group-hover:border-beeyield-green/20 transition-all">
                                    <span className="text-[10px] font-bold text-neutral-300 group-hover:text-beeyield-green transition-colors">{String(index + 1).padStart(2, '0')}</span>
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

            {/* ═══════════════════════════════════════════════════════════════
                SYSTEM APISENSE — App Features + Hardware
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-beeyield-green text-white relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-10" />
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-20 max-w-3xl mx-auto">
                        <Badge className="bg-white/20 text-white border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Apisense Pro AI & VitalSensor
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-6">Apisense Pro AI Platform</h2>
                        <p className="text-lg opacity-90 leading-relaxed mb-8">
                            Apisense Pro AI combines pheromone-related hive signals, bioacoustic data, satellite data, frame inspection photos, and beekeeper notes with Biological Intelligence AI in one clear view of colony condition.
                        </p>
                        <a
                            href={APISENSE_BEE_HEALTH_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-white text-neutral-900 hover:bg-amber-300 font-bold text-xs transition-all shadow-lg"
                        >
                            Explore Bee Health Intelligence on apisense.ai <ExternalLink className="w-4 h-4" />
                        </a>
                    </div>

                    <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto mb-20">
                        {appFeatures.map((feature, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, y: 15 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className="flex gap-5 items-start bg-white/10 p-6 rounded-2xl backdrop-blur-sm border border-white/10 hover:bg-white/20 transition-all"
                            >
                                <CheckCircle className="h-6 w-6 mt-1 flex-shrink-0 text-yellow-300" />
                                <div>
                                    <h4 className="font-bold text-lg mb-2">{feature.title}</h4>
                                    <p className="opacity-80 text-sm">{feature.description}</p>
                                </div>
                            </motion.div>
                        ))}
                    </div>

                    {/* Hardware Section */}
                    <div className="max-w-5xl mx-auto">
                        <div className="text-center mb-12">
                            <h3 className="text-2xl font-bold mb-4">What Does the Solution Consist Of?</h3>
                            <p className="opacity-80 max-w-2xl mx-auto text-sm">
                                The Apisense solution is built on modern monitoring devices that collect data from the hive in real time, combined with satellite data and weather forecasts.
                            </p>
                        </div>
                        {/* Sensor close-up image from field inspection */}
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            className="mb-12 rounded-[2rem] overflow-hidden shadow-[0_20px_40px_rgba(0,0,0,0.2)] border border-white/10"
                        >
                            <img
                                src={HIVE_INSPECTION_4}
                                alt="Apisense IoT sensor probe installed between comb frames with worker bees"
                                className="w-full h-56 md:h-80 object-cover"
                            />
                        </motion.div>
                        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                            {hardwareFeatures.map((hardware, index) => (
                                <motion.div
                                    key={index}
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    whileInView={{ opacity: 1, scale: 1 }}
                                    viewport={{ once: true }}
                                    transition={{ delay: index * 0.1 }}
                                    className="bg-white/10 backdrop-blur-sm p-8 rounded-2xl border border-white/10 text-center hover:bg-white/20 transition-all group"
                                >
                                    <div className="mb-5 inline-flex items-center justify-center p-4 bg-white/10 rounded-2xl group-hover:bg-white/20 transition-colors">
                                        {hardware.icon}
                                    </div>
                                    <h4 className="font-bold mb-3">{hardware.title}</h4>
                                    <p className="text-sm opacity-80">{hardware.description}</p>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
                2026 FIELD RESEARCH + PARTNERS
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 bg-white relative overflow-hidden">
                <div className="container mx-auto px-4">
                    {/* 2026 CTA */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        className="max-w-4xl mx-auto text-center mb-32 bg-gradient-to-br from-emerald-50 via-white to-neutral-50 p-12 sm:p-16 rounded-[3rem] shadow-[0_20px_50px_rgba(0,0,0,0.06)] border border-emerald-100/80 relative overflow-hidden"
                    >
                        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5 pointer-events-none" />
                        <div className="relative z-10">
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-8 px-5 py-2 font-semibold text-[10px] rounded-full">
                                Shaping the Future of Beekeeping
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-6">
                                Try Apisense in Your Apiary — <span className="text-beeyield-green">2026 & Beyond</span>
                            </h2>
                            <p className="text-neutral-600 mb-10 max-w-2xl mx-auto leading-relaxed font-medium">
                                BeeYield's participation in the 2026 Apisense Global Field Research is more than just a technological upgrade — it is a commitment to the future of global food security. You will gain early access to innovative solutions and have a real impact on their development.
                            </p>
                            <Button
                                size="lg"
                                className="h-16 px-12 bg-beeyield-green text-neutral-950 font-bold text-sm rounded-2xl hover:bg-emerald-600 hover:text-white shadow-[0_10px_30px_rgba(45,168,79,0.25)] transition-all hover:scale-[1.02] active:scale-95"
                                onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Join the 2026 Research Program <ArrowRight className="ml-2 h-5 w-5" />
                            </Button>
                        </div>
                    </motion.div>

                    {/* Global Partners */}
                    <div className="text-center max-w-4xl mx-auto">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-8 px-5 py-2 font-semibold text-[10px] rounded-full">
                            Strategic Ecosystem
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-6">
                            Building a Global <span className="text-beeyield-green">Network of Partners</span>
                        </h2>
                        <p className="text-muted-foreground max-w-2xl mx-auto mb-16 leading-relaxed">
                            BeeYield collaborates with leading partners worldwide, joining forces with beekeeping equipment manufacturers, industry organizations, and renowned universities. Apisense is supported by national and international beekeeping associations.
                        </p>

                        <div className="grid sm:grid-cols-4 gap-6 max-w-4xl mx-auto">
                            {[
                                { label: "Farmers", subtitle: "Community Orchards", icon: Globe },
                                { label: "Apisense", subtitle: "IoT Disease Partner", icon: Cpu },
                                { label: "Intelligent Hives", subtitle: "Telemetry & Bio-Sensors", icon: Activity },
                                { label: "Global Research", subtitle: "Universities & Labs", icon: Sparkles },
                            ].map((partner, i) => (
                                <motion.div
                                    key={i}
                                    initial={{ opacity: 0, y: 15 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={{ once: true }}
                                    transition={{ delay: i * 0.1 }}
                                    className="flex flex-col items-center gap-5 p-10 bg-neutral-50 rounded-[2.5rem] border border-neutral-100 hover:border-beeyield-green/20 hover:shadow-lg transition-all group"
                                >
                                    <div className="h-16 w-16 flex items-center justify-center bg-white rounded-2xl border border-neutral-100 text-beeyield-green shadow-sm group-hover:bg-beeyield-green group-hover:text-white group-hover:border-beeyield-green transition-all">
                                        <partner.icon className="h-7 w-7" />
                                    </div>
                                    <div className="text-center">
                                        <span className="font-bold text-lg text-neutral-900 block">{partner.label}</span>
                                        <span className="text-[10px] font-semibold text-neutral-400">{partner.subtitle}</span>
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════
                PEST, PREDATOR & FIELD BIOSECURITY ARCHIVE
            ═══════════════════════════════════════════════════════════════ */}
            <ApiaryGallerySection 
                initialCategory="diseases" 
                title="Pest, Predator & Colony Biosecurity Gallery" 
                subtitle="Field evidence of BeeYield's multi-layered defense: corrugated tree-trunk shields preventing honey badger attacks, anti-termite raised stands, and thermal log cavity regulation." 
                limit={8} 
            />

            {/* CEBA AI — disease & bee-health intelligence + the tech behind it */}
            <CebaAISection variant="health" />

            {/* ═══════════════════════════════════════════════════════════════
                FAQ + CONTACT
            ═══════════════════════════════════════════════════════════════ */}
            <section className="py-32 lg:py-48 bg-neutral-50 border-t border-neutral-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-1/3 h-full bg-beeyield-green/[0.01] -skew-x-12 translate-x-32 pointer-events-none" />
                <div className="container mx-auto px-4">
                    <div className="grid lg:grid-cols-2 gap-32 items-start">

                        {/* FAQ */}
                        <div>
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-8 px-5 py-2 font-semibold text-[10px] rounded-full">
                                Questions & Answers
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-10">We Answer Your Questions</h2>
                            <Accordion type="single" collapsible className="w-full space-y-3">
                                {faqs.map((faq, index) => (
                                    <AccordionItem key={index} value={`item-${index}`} className="border border-neutral-100 rounded-2xl px-6 overflow-hidden bg-white shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
                                        <AccordionTrigger className="text-left font-bold text-[15px] text-neutral-900 py-5 hover:no-underline">
                                            {faq.question}
                                        </AccordionTrigger>
                                        <AccordionContent className="text-neutral-500 leading-relaxed font-medium pb-5">
                                            {faq.answer}
                                        </AccordionContent>
                                    </AccordionItem>
                                ))}
                            </Accordion>
                        </div>

                        {/* Contact Form */}
                        <div id="contact">
                            <div className="bg-white p-12 lg:p-16 rounded-[3.5rem] border border-neutral-100 shadow-[0_4px_24px_rgba(0,0,0,0.03)] relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-48 h-48 bg-beeyield-green/[0.02] rounded-full -translate-x-20 -translate-y-20 border border-beeyield-green/5" />
                                <div className="relative z-10">
                                    <h3 className="text-2xl font-bold text-neutral-900 tracking-tight mb-3">Contact Us</h3>
                                    <p className="text-sm text-neutral-400 font-medium mb-10">Interested in disease detection or the 2026 research program? Get in touch.</p>
                                    <form onSubmit={handleSubmit} className="space-y-6">
                                        <div className="grid md:grid-cols-2 gap-6">
                                            <div className="space-y-3">
                                                <Label htmlFor="name" className="text-[10px] font-semibold text-neutral-400 ml-1">Name & Surname</Label>
                                                <Input
                                                    id="name"
                                                    name="name"
                                                    placeholder="John Doe"
                                                    value={formData.name}
                                                    onChange={handleInputChange}
                                                    required
                                                    className="h-14 rounded-2xl border-neutral-100 bg-neutral-50/50 focus:bg-white focus:ring-beeyield-green/20 focus:border-beeyield-green transition-all"
                                                />
                                            </div>
                                            <div className="space-y-3">
                                                <Label htmlFor="email" className="text-[10px] font-semibold text-neutral-400 ml-1">Email</Label>
                                                <Input
                                                    id="email"
                                                    name="email"
                                                    type="email"
                                                    placeholder="john@example.com"
                                                    value={formData.email}
                                                    onChange={handleInputChange}
                                                    required
                                                    className="h-14 rounded-2xl border-neutral-100 bg-neutral-50/50 focus:bg-white focus:ring-beeyield-green/20 focus:border-beeyield-green transition-all"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-3">
                                            <Label htmlFor="phone" className="text-[10px] font-semibold text-neutral-400 ml-1">Mobile (optional)</Label>
                                            <Input
                                                id="phone"
                                                name="phone"
                                                type="tel"
                                                placeholder="+254"
                                                value={formData.phone}
                                                onChange={handleInputChange}
                                                className="h-14 rounded-2xl border-neutral-100 bg-neutral-50/50 focus:bg-white focus:ring-beeyield-green/20 focus:border-beeyield-green transition-all"
                                            />
                                        </div>
                                        <div className="space-y-3">
                                            <Label htmlFor="message" className="text-[10px] font-semibold text-neutral-400 ml-1">Message</Label>
                                            <Textarea
                                                id="message"
                                                name="message"
                                                placeholder="Tell us about your apiary, pollination needs, or interest in the 2026 research program..."
                                                className="min-h-[140px] rounded-2xl border-neutral-100 bg-neutral-50/50 focus:bg-white focus:ring-beeyield-green/20 focus:border-beeyield-green transition-all p-5"
                                                value={formData.message}
                                                onChange={handleInputChange}
                                                required
                                            />
                                        </div>
                                        <Button
                                            type="submit"
                                            className="w-full h-16 rounded-2xl bg-beeyield-green text-neutral-950 hover:bg-emerald-600 hover:text-white font-bold text-xs shadow-2xl shadow-beeyield-green/30 hover:scale-[1.02] active:scale-95 transition-all"
                                            disabled={loading}
                                        >
                                            {loading ? "Sending..." : "Send Inquiry"}
                                        </Button>
                                    </form>

                                    <div className="mt-10 pt-8 border-t border-neutral-100 text-center">
                                        <p className="text-[11px] text-neutral-400">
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
