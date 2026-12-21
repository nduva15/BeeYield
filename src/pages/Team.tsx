import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Code,
  Mail,
  Cpu,
  Sparkles,
  ArrowRight,
  Leaf,
  Bug,
  Microscope,
  Binary,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Camera
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const Linkedin = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/></svg>
);
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { cn } from "@/lib/utils";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { useLiveDailyDataPoints } from "@/hooks/useLiveDailyDataPoints";

import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import LOGO from "@/assets/Logo.png";
import { ApiaryGallerySection } from "@/components/beeyield/ApiaryGallerySection";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";

const TEAM_IMAGE_DIMS: Record<string, [number, number]> = {
  "/images/apiary/beeyield-apiary-01.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-02.jpg": [768, 1024],
  "/images/apiary/beeyield-apiary-04.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-06.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-25.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-29.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-41.jpg": [768, 1024],
  "/images/team/timothy-beekeeper-suit.jpg": [1024, 768],
};

function getTeamImageDims(src: string): [number, number] {
  return TEAM_IMAGE_DIMS[src] ?? [1024, 768];
}

const PAGE_FAQS: SEOFaqItem[] = [
    {
        question: "Who leads BeeYield?",
        answer:
            "BeeYield is led by three co-founders: Timothy Nduva (Chief AI Officer, CEO & Co-Founder), Carole Mumbe (Co-Founder & Chief Operating Officer), and Agatha Ndinda (Co-Founder & Chief Technology Officer). Together they guide a multidisciplinary team of beekeepers, engineers, data scientists, programmers, researchers, and agriculturalists advancing East African pollination AI alongside in-hive Biological Intelligence partner Apisense.",
    },
    {
        question: "How did BeeYield start in Kibwezi, Makueni County?",
        answer:
            "Timothy Nduva started BeeYield in December 2020 with 4 traditional log hives inherited from his father in Kibwezi, Makueni County. His sisters Agatha Ndinda and Carole Mumbe joined in 2022, and the team has since expanded to 140+ active managed hives, 21 live IoT units (20 Apisense VitalSensors + 1 PLIP station), and 105+ pollinated acres across Makueni County.",
    },
    {
        question: "What does the BeeYield Kibwezi field team do?",
        answer:
            "The Kibwezi field team handles frontline apiary stewardship using protective gear tailored for African honeybees (Apis mellifera scutellata). They inspect colony health, maintain predator barriers and anti-termite stands, operate modern Langstroth hives with IoT sensors, and manage ethical honey harvesting.",
    },
    {
        question: "How can I partner with or join the BeeYield team?",
        answer:
            "You can connect with BeeYield leadership via LinkedIn or email (timothy@beeyield.com for executive inquiries), explore partnership opportunities on our Partners page, or apply for open roles in Kenya directly on the Careers page.",
    },
    {
        question: "What is Carole Mumbe's role at BeeYield?",
        answer:
            "Carole Mumbe is Co-Founder and Chief Operating Officer (COO), bringing finance and project management training to oversee partner operations, logistics systems, and smallholder farmer networks.",
    },
    {
        question: "What is Agatha Ndinda's role at BeeYield?",
        answer:
            "Agatha Ndinda is Co-Founder and Chief Technology Officer (CTO), leading engineering, data integrity, protocol design, and IT systems across BeeYield's digital platform.",
    },
    {
        question: "How does BeeYield protect its hives from honey badgers and safari ants?",
        answer:
            "Our field team mounts Langstroth hives on raised anti-termite stands and wraps corrugated metal predator guards around acacia trunks supporting canopy log hives, preventing honey badgers and ants from reaching active colonies.",
    },
    {
        question: "What disciplines collaborate inside the BeeYield workforce?",
        answer:
            "BeeYield brings together six specialist disciplines: beekeepers, hardware engineers, data scientists, programmers, researchers, and agriculturalists working side by side across software and Kenyan apiary operations.",
    },
];

const Team = () => {
    const [selectedMember, setSelectedMember] = useState<any | null>(null);
    const [memberPhotoTab, setMemberPhotoTab] = useState<"executive" | "field">("executive");
    const [activeStoryPhotoIdx, setActiveStoryPhotoIdx] = useState(0);

    const originPhotos = [
        {
            src: "/images/apiary/beeyield-apiary-01.jpg",
            title: "Ancestral Acacia Canopy Apiary",
            subtitle: "Mature acacia tree with traditional log hives in canopy",
            badge: "Kibwezi Roots • Dec 2020",
            location: "Kibwezi, Makueni County",
            description: "Where our journey started: 4 traditional log hives received from our father, suspended high in the branches of savannah acacia trees safe from ground pests and sun."
        },
        {
            src: "/images/apiary/beeyield-apiary-41.jpg",
            title: "Field Operations & Protected Stand",
            subtitle: "Frontline inspection of yellow Langstroth hives on anti-termite stand",
            badge: "Hands-On Leadership",
            location: "Kibwezi Apiary Site",
            description: "Hands-on beekeeping in the Kibwezi bush: inspecting yellow Langstroth hives on anti-termite poles with official protective veil and gear."
        },
        {
            src: "/images/apiary/beeyield-apiary-02.jpg",
            title: "Protective Apiary Gear",
            subtitle: "Official suit and mesh veil for twilight colony inspection",
            badge: "Colony Health",
            location: "Makueni Demonstration Yard",
            description: "Field gear prepared for dusk assessments when African honeybees settle for the night, checking queen vitality and cluster strength."
        },
        {
            src: "/images/apiary/beeyield-apiary-04.jpg",
            title: "Suspended Savannah Log Hive",
            subtitle: "Traditional Kamba hive hanging by wire",
            badge: "Heritage Craft",
            location: "Savannah Shrubland",
            description: "Suspended high in acacia branches to protect the colony against termites, army ants, and honey badgers, continuing an ancient tradition enhanced with modern data."
        },
        {
            src: "/images/apiary/beeyield-apiary-29.jpg",
            title: "Modern Yellow Langstroth Apiary Row",
            subtitle: "Sheltered Langstroth hives on raised anti-termite frames",
            badge: "Modern Scale",
            location: "Central Apiary Hub",
            description: "Today's apiary with yellow Langstroth hives on anti-termite stands operating under acacia shade alongside smart IoT monitoring units and digital load scales."
        },
        {
            src: "/images/apiary/beeyield-apiary-25.jpg",
            title: "Fence Line Apiary Array",
            subtitle: "Three hand-carved hives strung along protected perimeter",
            badge: "Perimeter Stewardship",
            location: "Kibwezi Perimeter",
            description: "Frontline perimeter hives maintained by local apiary stewards creating natural pollinator corridors and farm protection."
        }
    ];

    const fieldOperationHighlights = [
        {
            image: "/images/apiary/beeyield-apiary-41.jpg",
            title: "Frontline Apiary Stewardship",
            role: "Timothy Nduva (Chief AI Officer, CEO & Founder)",
            badge: "Field Leadership",
            desc: "Leadership rooted in the dirt and the smoke. Timothy regularly leads hive inspections, testing new sensors directly in active colonies."
        },
        {
            image: "/images/apiary/beeyield-apiary-01.jpg",
            title: "The Kibwezi Acacia Canopy",
            role: "Family Apiary Origins",
            badge: "Ancestral Heritage",
            desc: "The sacred acacia trees where BeeYield's first four hives were hung in December 2020. These mature canopies continue to house thriving colonies today."
        },
        {
            image: "/images/apiary/beeyield-apiary-02.jpg",
            title: "Protective Gear & Stewardship",
            role: "Beekeeping Specialists",
            badge: "Biological Integrity",
            desc: "African honeybees (Apis mellifera scutellata) are fierce defenders. Protective gear ensures thorough, gentle inspections without stressing the colony."
        },
        {
            image: "/images/apiary/beeyield-apiary-06.jpg",
            title: "Tree Trunk Predator Barrier",
            role: "Biosecurity Engineering",
            badge: "Predator Protection",
            desc: "Corrugated metal sheets wrapped around tree trunks prevent climbing honey badgers and safari ants from reaching colonies high in the canopy."
        },
        {
            image: "/images/apiary/beeyield-apiary-29.jpg",
            title: "Langstroth Fleet at 140+ Hives",
            role: "Modern Scaling",
            badge: "IoT Integration",
            desc: "From 4 inherited hives to a fleet of 140+ modern Langstroth hives equipped with solar data, microclimate IoT devices, and precision scales."
        }
    ];

    const founders = [
        {
            name: "Timothy Nduva",
            role: "Chief AI Officer, CEO & Co-Founder",
            department: "Executive, AI & Directorate",
            description: "As Chief AI Officer, CEO, and Co-Founder at BeeYield, Timothy leads the company's East African apiculture AI stack (Ceba AI, BeeVision v3.0, FrameSense v2, BeeSound v5.0, and PLIP) while co-advancing Biological Intelligence in the field with in-hive partner Apisense. A Strathmore University Finance, Marketing, and IT graduate, he bridges software architecture and frontline beekeeping in Kibwezi.",
            image: TIMOTHY_PHOTO,
            fieldImage: "/images/team/timothy-beekeeper-suit.jpg",
            fieldCaption: "Timothy inspecting hives in Kibwezi apiary wearing custom BeeYield protective gear at dusk",
            linkedin: "https://linkedin.com/in/timothynduva",
            email: "timothy@beeyield.com",
            achievements: ["Chief AI Officer", "CEO & Co-Founder", "Pollination AI", "Field Beekeeper"]
        },
        {
            name: "Carole Mumbe",
            role: "Co-Founder & Chief Operating Officer (COO)",
            department: "Operations & Partnerships",
            description: "Strathmore University Finance graduate bringing Project Management, Sales, and Finance leadership to oversee partner operations, logistics systems, and smallholder farmer networks across Kenya.",
            image: undefined as string | undefined,
            linkedin: "https://linkedin.com/company/beeyield",
            email: undefined as string | undefined,
            achievements: ["Ops Scalability", "Partner Systems", "Logistics Core", "Smallholder Network"]
        },
        {
            name: "Agatha Ndinda",
            role: "Co-Founder & Chief Technology Officer (CTO)",
            department: "Engineering & IT Systems",
            description: "Strathmore University IT graduate leading engineering, data integrity, protocol design, and IT systems across BeeYield's digital platform and HoneyTrace verification infrastructure.",
            image: undefined as string | undefined,
            linkedin: "https://www.linkedin.com/in/agatha-ndinda-11843b3b6/",
            email: undefined as string | undefined,
            achievements: ["System Integrity", "Data Security", "Protocol Lead", "Data Architecture"]
        },
    ];

    const liveDaily = useLiveDailyDataPoints();
    const specialistRoles = [
        { title: "Beekeepers", icon: Bug, desc: "Field experts maintaining colony health and biological integrity." },
        { title: "Engineers", icon: Cpu, desc: "Building the hardware and low-latency sensors that power our hives." },
        { title: "Data Scientists", icon: Binary, desc: `Extracting actionable insights from ${liveDaily.formattedDailyCount} live environmental, satellite, and hive data points daily and growing.` },
        { title: "Programmers", icon: Code, desc: "Architecting the distributed OS and AI models that drive pollination." },
        { title: "Researchers", icon: Microscope, desc: "Advancing the frontiers of apicultural science and biodiversity." },
        { title: "Agriculturalists", icon: Leaf, desc: "Bridging the gap between bee health and industrial crop yields." },
    ];

    return (
        <BeeYieldPageShell className="bg-background text-foreground overflow-x-clip">
            <SEO 
                title="Meet Our Agronomists & Apiary Team"
                description="Meet the team behind BeeYield, your partner in pollination: co-founders Timothy Nduva, Carole Mumbe, Agatha Ndinda, and our Kibwezi apiary stewards."
                keywords="protecting bees, precision pollination, apiary, BeeYield team, Timothy Nduva, Carole Mumbe, Agatha Ndinda, Kenya agriculture experts"
                url="/team"
                modifiedTime="2026-12-21"
                faqs={PAGE_FAQS}
                breadcrumbs={[
                    { name: "Home", path: "/" },
                    { name: "About BeeYield", path: "/about" },
                    { name: "Team", path: "/team" },
                ]}
                schema={{
                    "@context": "https://schema.org",
                    "@type": "ProfilePage",
                    "name": "BeeYield Leadership & Apiary Team",
                    "url": "https://www.beeyield.com/team",
                    "mainEntity": {
                        "@type": "Organization",
                        "name": "BeeYield",
                        "url": "https://www.beeyield.com",
                        "founder": [
                            {
                                "@type": "Person",
                                "name": "Timothy Nduva",
                                "jobTitle": "Chief AI Officer, CEO & Co-Founder",
                                "url": "https://www.beeyield.com/team",
                                "sameAs": ["https://linkedin.com/in/timothynduva"],
                                "worksFor": { "@type": "Organization", "name": "BeeYield" }
                            },
                            {
                                "@type": "Person",
                                "name": "Carole Mumbe",
                                "alternateName": "Carole Nduva",
                                "jobTitle": "Chief Operating Officer (COO) & Co-Founder",
                                "url": "https://www.beeyield.com/team",
                                "worksFor": { "@type": "Organization", "name": "BeeYield" }
                            },
                            {
                                "@type": "Person",
                                "name": "Agatha Ndinda",
                                "alternateName": "Agatha Nduva",
                                "jobTitle": "Chief Technology Officer (CTO) & Co-Founder",
                                "url": "https://www.beeyield.com/team",
                                "sameAs": ["https://www.linkedin.com/in/agatha-ndinda-11843b3b6/"],
                                "worksFor": { "@type": "Organization", "name": "BeeYield" }
                            }
                        ]
                    }
                }}
            />
            {/* HERO SECTION */}
            <section className="relative pt-24 pb-16 sm:pt-32 sm:pb-24 lg:pt-40 lg:pb-28 overflow-hidden border-b border-neutral-100">
                <StoryHeroBackground />
                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    <Breadcrumbs
                        items={[
                            { name: "Home", path: "/" },
                            { name: "About BeeYield", path: "/about" },
                            { name: "Team", path: "/team" },
                        ]}
                        className="mb-6 max-w-4xl mx-auto justify-center"
                    />
                    <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
                        <motion.img
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            src={LOGO}
                            alt="BeeYield official company logo"
                            width={500}
                            height={500}
                            loading="eager"
                            fetchPriority="high"
                            decoding="async"
                            className="h-20 sm:h-28 md:h-36 w-auto mb-8 sm:mb-12 drop-shadow-md"
                        />
                        <Badge className="mb-6 bg-beeyield-green/10 text-beeyield-green border-beeyield-green/20 px-5 py-2 font-semibold text-xs rounded-full backdrop-blur-sm">
                            The BeeYield Workforce
                        </Badge>
                        <motion.h1
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 sm:mb-8 tracking-tight text-neutral-900"
                        >
                            Meet the <br />
                            <span className="text-beeyield-green">BeeYield Team</span>
                        </motion.h1>
                        <motion.p
                            data-aeo-summary="true"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2 }}
                            className="text-base sm:text-xl text-muted-foreground leading-relaxed mb-8 sm:mb-10 max-w-2xl mx-auto"
                        >
                            BeeYield is led by co-founders Timothy Nduva (Chief AI Officer &amp; CEO), Carole Mumbe (COO), and Agatha Ndinda (CTO), uniting Kenyan apiculture stewardship, software engineering, and precision agronomy across 140+ hives and 21 live IoT units.
                        </motion.p>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.3 }}
                            className="flex flex-col sm:flex-row gap-3 justify-center w-full sm:w-auto"
                        >
                            <Button
                                type="button"
                                size="lg"
                                className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20"
                                onClick={() => document.getElementById('workforce')?.scrollIntoView({ behavior: 'smooth' })}
                            >
                                Technical Specialists <ArrowRight className="h-4 w-4" />
                            </Button>
                            <Button
                                type="button"
                                size="lg"
                                variant="outline"
                                className="w-full sm:w-auto sm:min-w-[200px] bg-white border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                                asChild
                            >
                                <Link to="/careers">View Careers</Link>
                            </Button>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* CORE MISSION: Match Diseases "Intelligent Protection" layout */}
            <section className="py-24 bg-white relative overflow-hidden border-b border-neutral-100">
                <div className="container mx-auto px-4 relative z-10">
                    <div className="grid lg:grid-cols-2 gap-16 max-w-6xl mx-auto items-stretch">
                        <motion.div 
                            initial={{ opacity: 0, x: -20 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            className="space-y-6"
                        >
                            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider mb-2 inline-block">
                                Organizational Purpose
                            </Badge>
                            <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 leading-tight">
                                Who is <br />
                                <span className="text-beeyield-green">BeeYield?</span>
                            </h2>
                            <p className="text-lg text-muted-foreground leading-relaxed pt-2">
                                <strong className="text-neutral-900">BeeYield’s</strong> three founders guide a team of beekeepers, engineers, data scientists, programmers, researchers, agriculturalists, and more who are committed to applying their diverse expertise to help secure the future of the world's food supply.
                            </p>
                            <p className="text-lg text-muted-foreground leading-relaxed">
                                By bringing the power of data science to bear on the critical role played by pollination in agriculture, BeeYield is working tirelessly to ensure the well-being of all pollinators.
                            </p>
                        </motion.div>

                        <motion.div 
                            initial={{ opacity: 0, x: 20 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.1 }}
                            className="space-y-6 bg-neutral-50 p-10 rounded-2xl border border-neutral-100 h-full flex flex-col justify-center group pointer-events-none"
                        >
                            <img src={LOGO} alt="BeeYield Mission" width={500} height={500} loading="lazy" decoding="async" className="h-40 w-auto opacity-10 grayscale mx-auto mb-4 group-hover:grayscale-0 transition-all" />
                            <div className="bg-white p-5 rounded-xl border border-neutral-100 shadow-sm">
                                <p className="font-bold text-neutral-900 leading-relaxed text-center">
                                    Guided by decades of cross-industrial experience.
                                </p>
                            </div>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* SPECIALIST GRID: Match Diseases "How it Works" layout */}
            <section id="workforce" className="py-32 bg-neutral-50/50 border-y border-neutral-100 relative">
                <div className="container mx-auto px-4 relative z-10">
                    <div className="text-center mb-24">
                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            The Workforce
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight mb-4">Technical Specialists</h2>
                        <div className="h-1 w-20 bg-beeyield-green mx-auto mb-6 rounded-full" />
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
                        {specialistRoles.map((role, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: i * 0.1 }}
                                className="bg-white p-10 rounded-2xl border border-neutral-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)] hover:shadow-xl transition-all duration-500 group"
                            >
                                <div className="mb-8 inline-flex items-center justify-center p-6 bg-neutral-50 rounded-2xl text-beeyield-green">
                                    <role.icon className="h-7 w-7" />
                                </div>
                                <h3 className="text-xl font-bold text-neutral-900 mb-4 tracking-tight">{role.title}</h3>
                                <p className="text-sm text-neutral-500 leading-relaxed font-medium">
                                    {role.desc}
                                </p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* FIELD OPERATIONS: Frontline Beekeepers & Living Apiary */}
            <section className="py-24 bg-white border-b border-neutral-100 relative overflow-hidden">
                <div className="container mx-auto px-4 relative z-10">
                    <div className="max-w-3xl mx-auto text-center mb-16">
                        <Badge className="bg-amber-500/10 text-amber-700 border-none mb-4 px-5 py-2 font-semibold text-xs rounded-full uppercase tracking-wider">
                            <Camera className="w-3.5 h-3.5 inline mr-1.5" />
                            Frontline Workforce in Action
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mb-4">
                            Stewardship <span className="text-beeyield-green">in the Field</span>
                        </h2>
                        <p className="text-neutral-500 text-base max-w-2xl mx-auto leading-relaxed">
                            Behind every line of code, IoT data stream, and pollination report is sweat and passion in the Kenyan bush. Meet the reality of our apiary operations.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
                        {fieldOperationHighlights.map((item, idx) => (
                            <motion.figure
                                key={idx}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: idx * 0.1 }}
                                className={cn(
                                    "group rounded-2xl overflow-hidden border border-neutral-200 bg-white shadow-sm hover:shadow-lg transition-all duration-300 flex flex-col justify-between",
                                    idx === 0 ? "md:col-span-2 lg:col-span-1" : ""
                                )}
                            >
                                <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                                    <img
                                        src={item.image}
                                        alt={`${item.title}: ${item.role} in Makueni County, Kenya`}
                                        width={getTeamImageDims(item.image)[0]}
                                        height={getTeamImageDims(item.image)[1]}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                    />
                                    <div className="absolute top-3 left-3">
                                        <Badge className="bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm font-bold text-xs tracking-wide px-3 py-1">
                                            {item.badge}
                                        </Badge>
                                    </div>
                                </div>
                                <figcaption className="p-5 sm:p-6 bg-white border-t border-neutral-200 flex-1 flex flex-col justify-between space-y-2">
                                    <div>
                                        <p className="text-xs font-semibold text-beeyield-green uppercase tracking-wider">{item.role}</p>
                                        <h3 className="text-lg font-bold leading-snug text-neutral-900 mt-1">{item.title}</h3>
                                    </div>
                                    <p className="text-sm text-neutral-700 leading-relaxed">
                                        {item.desc}
                                    </p>
                                </figcaption>
                            </motion.figure>
                        ))}
                    </div>
                </div>
            </section>

            {/* OUR STORY: Family Origins & Interactive Photo Archive */}
            <section className="py-16 sm:py-24 bg-[#FAFAF8] relative overflow-hidden border-b border-neutral-100">
                <div className="container mx-auto px-4 sm:px-6 relative z-10">
                    <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 max-w-6xl mx-auto items-center">
                        
                        {/* Interactive Photo Showcase Column */}
                        <div className="lg:col-span-7 space-y-4">
                            <motion.figure 
                                key={activeStoryPhotoIdx}
                                initial={{ opacity: 0, scale: 0.98 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.35 }}
                                className="rounded-2xl overflow-hidden bg-white border border-neutral-200 shadow-sm group"
                            >
                                <div className="relative aspect-[4/3] bg-neutral-100 overflow-hidden">
                                    <img 
                                        src={originPhotos[activeStoryPhotoIdx].src} 
                                        alt={`${originPhotos[activeStoryPhotoIdx].title}: ${originPhotos[activeStoryPhotoIdx].subtitle} in ${originPhotos[activeStoryPhotoIdx].location}`} 
                                        width={getTeamImageDims(originPhotos[activeStoryPhotoIdx].src)[0]}
                                        height={getTeamImageDims(originPhotos[activeStoryPhotoIdx].src)[1]}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" 
                                    />
                                    
                                    <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                                        <Badge className="bg-white/95 text-beeyield-green border border-neutral-200 font-bold text-xs uppercase tracking-wider px-3 py-1 shadow-sm">
                                            {originPhotos[activeStoryPhotoIdx].badge}
                                        </Badge>
                                        <div className="bg-white/95 text-neutral-900 border border-neutral-200 px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 shadow-sm">
                                            <MapPin className="w-3 h-3 text-beeyield-green" />
                                            {originPhotos[activeStoryPhotoIdx].location}
                                        </div>
                                    </div>

                                    {/* Arrow controls */}
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-2">
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveStoryPhotoIdx((prev) => (prev - 1 + originPhotos.length) % originPhotos.length);
                                            }}
                                            className="w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-neutral-200 text-neutral-900 flex items-center justify-center shadow-sm transition-transform active:scale-95"
                                            aria-label="Previous photo"
                                        >
                                            <ChevronLeft className="w-5 h-5" />
                                        </button>
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveStoryPhotoIdx((prev) => (prev + 1) % originPhotos.length);
                                            }}
                                            className="w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-neutral-200 text-neutral-900 flex items-center justify-center shadow-sm transition-transform active:scale-95"
                                            aria-label="Next photo"
                                        >
                                            <ChevronRight className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>

                                <figcaption className="p-4 sm:p-6 bg-white border-t border-neutral-200 space-y-1.5">
                                    <p className="text-xs text-beeyield-green font-bold uppercase tracking-wider">
                                        Photo {activeStoryPhotoIdx + 1} of {originPhotos.length} • {originPhotos[activeStoryPhotoIdx].subtitle}
                                    </p>
                                    <h4 className="text-lg sm:text-xl font-bold tracking-tight text-neutral-900">
                                        {originPhotos[activeStoryPhotoIdx].title}
                                    </h4>
                                    <p className="text-sm text-neutral-700 leading-relaxed max-w-xl">
                                        {originPhotos[activeStoryPhotoIdx].description}
                                    </p>
                                </figcaption>
                            </motion.figure>

                            {/* Thumbnail Selector Strip */}
                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                                {originPhotos.map((photo, i) => (
                                    <button
                                        key={i}
                                        type="button"
                                        onClick={() => setActiveStoryPhotoIdx(i)}
                                        aria-label={`View photo ${i + 1}: ${photo.title}`}
                                        className={cn(
                                            "relative aspect-square rounded-xl overflow-hidden border-2 transition-all bg-white",
                                            activeStoryPhotoIdx === i 
                                                ? "border-beeyield-green ring-2 ring-beeyield-green/30 shadow-md" 
                                                : "border-neutral-200 opacity-75 hover:opacity-100"
                                        )}
                                    >
                                        <img src={photo.src} alt={`${photo.title} thumbnail`} width={getTeamImageDims(photo.src)[0]} height={getTeamImageDims(photo.src)[1]} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Narrative Column */}
                        <div className="lg:col-span-5 space-y-6">
                            <Badge className="bg-amber-500/10 text-amber-700 border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider inline-block">
                                The Genesis • Our Full Story
                            </Badge>
                            <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                                A Pandemic Spark, <br />
                                <span className="text-beeyield-green">A Family Mission</span>
                            </h2>
                            <div className="space-y-4 text-neutral-600 text-sm leading-relaxed">
                                <p>
                                    In <strong className="text-neutral-900">December 2020</strong>, <strong className="text-neutral-900">Timothy Nduva</strong> founded BeeYield with 4 traditional log hives inherited from his father in Kibwezi, Makueni County. What began as a half-acre family inheritance became the crucible for a modern agricultural mission, leading to BeeYield formally incorporating and repositioning as an IoT precision pollination company in <strong className="text-neutral-900">July 2026</strong>.
                                </p>
                                <p>
                                    <strong className="text-neutral-900">Timothy</strong> was on a mission to save the bees and protect the honey they make. In <strong className="text-neutral-900">2022</strong>, his sisters <strong className="text-neutral-900">Agatha Ndinda</strong> and <strong className="text-neutral-900">Carole Mumbe</strong> joined that mission, and BeeYield became a family effort.
                                </p>
                                <p>
                                    When pesticide drift threatened local colonies in 2025, Timothy quit his job to protect the bees full-time. The team pivoted to precision pollination, expanding from traditional log hives to <strong className="text-neutral-900">140+ modern hives</strong>, deploying <strong className="text-neutral-900">21 live IoT units</strong> (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 load-cell weight scales), and serving <strong className="text-neutral-900">105+ acres</strong> across Kenya.
                                </p>
                            </div>

                            <div className="pt-2 flex flex-wrap gap-3">
                                <div className="px-4 py-2 bg-white rounded-2xl border border-neutral-200 shadow-sm">
                                    <p className="text-lg font-bold text-beeyield-green">4 → 140+</p>
                                    <p className="text-xs uppercase font-bold text-neutral-500">Hive Growth</p>
                                </div>
                                <div className="px-4 py-2 bg-white rounded-2xl border border-neutral-200 shadow-sm">
                                    <p className="text-lg font-bold text-neutral-900">21 IoT</p>
                                    <p className="text-xs uppercase font-bold text-neutral-500">Live Units</p>
                                </div>
                                <div className="px-4 py-2 bg-white rounded-2xl border border-neutral-200 shadow-sm">
                                    <p className="text-lg font-bold text-amber-600">105+</p>
                                    <p className="text-xs uppercase font-bold text-neutral-500">Acres Served</p>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* ACHIEVEMENTS: Data Points (Matching Diseases Efficiency Section) */}
            <section className="py-24 bg-[#FAFAF8] text-neutral-900 relative overflow-hidden border-y border-neutral-200/60">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5" />
                <div className="container mx-auto px-4 relative z-10 text-center">
                    <div className="max-w-3xl mx-auto mb-16">
                        <Badge className="bg-beeyield-green/15 text-emerald-800 border-none mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Our Impact
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">Achievements So Far</h2>
                    </div>

                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 max-w-6xl mx-auto">
                        {[
                            { number: "140+", label: "Beehives", desc: "Active Managed Colonies" },
                            { number: "2.4M+", label: "Honey Bees Protected", desc: "Pollinator Population" },
                            { number: "2,500+", label: "Trees", desc: "Panda Miti Restoration" },
                            { number: "105+", label: "Acres", desc: "Pollinated & Counting" },
                        ].map((stat, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: i * 0.1 }}
                                className="p-8 rounded-3xl bg-white border border-neutral-200/80 shadow-sm"
                            >
                                <h3 className="text-4xl font-bold text-beeyield-green mb-2">{stat.number}</h3>
                                <p className="text-lg font-bold mb-1 text-neutral-900">{stat.label}</p>
                                <p className="text-xs text-neutral-500 uppercase tracking-wide font-bold">{stat.desc}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* DIRECTORATE */}
            <section className="py-20 sm:py-28 bg-neutral-50/70 relative border-t border-neutral-200">
                <div className="container mx-auto px-4 sm:px-6 max-w-7xl">
                    <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-20">
                        <Badge className="bg-amber-50 text-amber-800 border border-amber-200 font-bold px-4 py-1.5 text-xs rounded-full uppercase tracking-wider">
                            <Sparkles className="w-3.5 h-3.5 mr-1.5 inline text-amber-600" />
                            The Directorate
                        </Badge>
                        <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight mt-4">
                            Our Leadership
                        </h2>
                        <p className="mt-4 text-base text-neutral-700 leading-relaxed">
                            Building practical precision apiculture, live hive health monitoring, and fair smallholder agricultural partnerships across Kenya.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-10">
                        {founders.map((member, i) => (
                            <motion.div 
                                key={i}
                                initial={{ opacity: 0, y: 24 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: i * 0.12, duration: 0.6 }}
                                onClick={() => setSelectedMember(member)}
                                className="group cursor-pointer flex flex-col h-full bg-white rounded-2xl border border-neutral-200 hover:border-beeyield-green/50 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 overflow-hidden"
                            >
                                {/* Media / Portrait View */}
                                <figure className="m-3.5 mb-0 space-y-2">
                                    <div className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-neutral-100 border border-neutral-200">
                                        {member.image ? (
                                            <img 
                                                src={member.image} 
                                                alt={`${member.name}, ${member.role} at BeeYield`} 
                                                width={member.image === LOGO ? 500 : 1024}
                                                height={member.image === LOGO ? 500 : 768}
                                                loading="lazy"
                                                decoding="async"
                                                className={cn(
                                                    "w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105",
                                                    member.image === LOGO ? "opacity-10 p-12" : ""
                                                )}
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 via-[#F9F7F2] to-amber-50 border border-neutral-200">
                                                <span className="text-6xl font-bold text-beeyield-green">
                                                    {member.name.split(" ").map((n: string) => n[0]).join("")}
                                                </span>
                                            </div>
                                        )}

                                        {/* Top Corner Pill Badges */}
                                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                                            <Badge className="bg-white/95 text-neutral-900 border border-neutral-200 font-bold text-xs tracking-wide px-3 py-1 rounded-full shadow-sm">
                                                {member.department}
                                            </Badge>
                                        </div>
                                    </div>
                                    <figcaption className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-neutral-600">
                                        <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-800">
                                            <span className="w-1.5 h-1.5 rounded-full bg-beeyield-green" />
                                            Active Co-Founder
                                        </span>
                                        <span className="font-medium text-neutral-600">Kibwezi, Kenya</span>
                                    </figcaption>
                                </figure>

                                {/* Content Details Section Below Portrait */}
                                <div className="p-5 sm:p-6 pt-3 flex flex-col flex-1 justify-between">
                                    <div>
                                        <p className="text-xs font-bold text-beeyield-green uppercase tracking-wide mb-1.5">
                                            {member.role}
                                        </p>

                                        <h3 className="text-2xl font-bold text-neutral-900 tracking-tight group-hover:text-beeyield-green transition-colors flex items-center justify-between">
                                            <span>{member.name}</span>
                                            <ArrowRight className="w-4 h-4 text-beeyield-green opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                                        </h3>

                                        <p className="mt-2.5 text-sm text-neutral-700 leading-relaxed line-clamp-2">
                                            {member.description}
                                        </p>

                                        {/* Key Focus Tags */}
                                        <div className="flex flex-wrap gap-1.5 mt-4">
                                            {member.achievements?.slice(0, 3).map((ach) => (
                                                <Badge
                                                    key={ach}
                                                    variant="secondary"
                                                    className="text-xs font-semibold py-0.5 px-2.5 rounded-lg bg-neutral-100 text-neutral-700 border border-neutral-200"
                                                >
                                                    {ach}
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Action Bar */}
                                    <div className="mt-6 pt-4 border-t border-neutral-200 flex items-center justify-between">
                                        <span className="text-xs font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors flex items-center gap-1.5">
                                            <span>View Executive Bio</span>
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </span>

                                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                            {member.linkedin && member.linkedin !== "#" && (
                                                <a
                                                    href={member.linkedin}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    aria-label={`${member.name} LinkedIn`}
                                                    className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-[#0077B5] hover:text-white text-neutral-700 flex items-center justify-center transition-colors border border-neutral-200"
                                                >
                                                    <Linkedin className="w-4 h-4" />
                                                </a>
                                            )}
                                            {member.email && (
                                                <a
                                                    href={`mailto:${member.email}`}
                                                    aria-label={`Email ${member.name}`}
                                                    className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-beeyield-green hover:text-white text-neutral-700 flex items-center justify-center transition-colors border border-neutral-200"
                                                >
                                                    <Mail className="w-4 h-4" />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                    <div className="mt-12 max-w-4xl mx-auto">
                        <ExpertQuoteBlock
                            quote="Every sensor model and pollination recommendation we ship is tested first inside our own Kibwezi hives alongside the beekeepers and growers who depend on healthy colonies."
                            author="Timothy Nduva"
                            role="Chief AI Officer, CEO & Co-Founder"
                            organization="BeeYield"
                        />
                    </div>
                </div>
            </section>

            {/* VISION IN MOTION */}
            <section className="py-20 sm:py-28 bg-white relative border-t border-neutral-100">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
                    <div className="text-center mb-12 sm:mb-16">
                        <Badge className="bg-neutral-100 text-neutral-700 border border-neutral-200 mb-6 px-5 py-2 font-semibold text-xs rounded-full">
                            Vision In Motion
                        </Badge>
                        <h2 className="text-3xl lg:text-4xl font-bold text-neutral-900 tracking-tight">Field Operations</h2>
                    </div>

                    <div className="grid lg:grid-cols-2 gap-8 sm:gap-12">
                        <div className="bg-[#FAFAF8] p-5 sm:p-8 rounded-2xl border border-neutral-200 shadow-sm">
                            <YouTubeEmbed title="About BeeYield" wrapperClassName="aspect-video rounded-2xl overflow-hidden shadow-sm mb-6" />
                            <h3 className="text-xl font-bold text-neutral-900 mb-2">Our Vision</h3>
                            <figure className="border-l-4 border-beeyield-green/40 pl-4">
                                <blockquote className="text-sm text-neutral-700 font-medium italic leading-relaxed">
                                    Building practical pollination and hive health infrastructure in Kenya.
                                </blockquote>
                                <figcaption className="mt-1.5 text-xs text-neutral-600">
                                    <cite className="not-italic font-semibold text-neutral-800">BeeYield Leadership Team</cite>
                                </figcaption>
                            </figure>
                        </div>
                        <div className="bg-[#FAFAF8] p-5 sm:p-8 rounded-2xl border border-neutral-200 shadow-sm">
                            <YouTubeEmbed title="BeeYield Video" wrapperClassName="aspect-video rounded-2xl overflow-hidden shadow-sm mb-6" />
                            <h3 className="text-xl font-bold text-neutral-900 mb-2">Field Reality</h3>
                            <figure className="border-l-4 border-beeyield-green/40 pl-4">
                                <blockquote className="text-sm text-neutral-700 font-medium italic leading-relaxed">
                                    Active hive deployments across Makueni County.
                                </blockquote>
                                <figcaption className="mt-1.5 text-xs text-neutral-600">
                                    <cite className="not-italic font-semibold text-neutral-800">Kibwezi Apiary Operations</cite>
                                </figcaption>
                            </figure>
                        </div>
                    </div>
                </div>
            </section>

            {/* REAL APIARY GALLERY ARCHIVE */}
            <ApiaryGallerySection 
                initialCategory="team" 
                title="Team Apiary Operations & Field Stewardship Archive" 
                subtitle="Authentic photography from our field yards in Makueni and Kibwezi: traditional Kamba canopy beekeeping, frontline inspections, predator defenses, and modern Langstroth stations." 
                limit={8}
            />

            {/* FINAL CTA */}
            <section className="bg-[#F9F7F2] py-16 sm:py-24 border-t border-neutral-200 text-center">
                <div className="container mx-auto px-4 sm:px-6">
                    <h2 className="text-3xl font-bold text-neutral-900 mb-6 tracking-tight">Join the Mission</h2>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20" asChild>
                            <Link to="/contact">
                                Contact the Directorate <ArrowRight className="h-4 w-4" />
                            </Link>
                        </Button>
                        <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[200px] bg-white border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green" asChild>
                            <Link to="/careers">Explore Open Roles</Link>
                        </Button>
                    </div>
                </div>
            </section>

            {/* Member Modal */}
            <Dialog open={!!selectedMember} onOpenChange={() => setSelectedMember(null)}>
                <DialogContent className="max-w-[800px] p-0 overflow-hidden border border-neutral-200 rounded-2xl shadow-2xl bg-white">
                    <AnimatePresence>
                        {selectedMember && (
                            <div className="flex flex-col md:flex-row bg-white">
                                <figure className="md:w-5/12 flex flex-col bg-[#FAFAF8] border-b md:border-b-0 md:border-r border-neutral-200 shrink-0 overflow-hidden">
                                    <div className="relative aspect-[4/5] bg-neutral-100 overflow-hidden">
                                        {selectedMember.image || (selectedMember.fieldImage && memberPhotoTab === "field") ? (
                                            <img 
                                                src={selectedMember.fieldImage && memberPhotoTab === "field" ? selectedMember.fieldImage : selectedMember.image} 
                                                alt={`${selectedMember.name}, ${selectedMember.role}${memberPhotoTab === "field" ? " in BeeYield apiary protective suit" : " executive portrait"}`} 
                                                width={selectedMember.image === LOGO && memberPhotoTab !== "field" ? 500 : 1024}
                                                height={selectedMember.image === LOGO && memberPhotoTab !== "field" ? 500 : 768}
                                                loading="lazy"
                                                decoding="async"
                                                className={cn(
                                                    "w-full h-full object-cover object-top transition-all duration-500",
                                                    selectedMember.image === LOGO ? "opacity-10 p-12" : ""
                                                )}
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 via-[#F9F7F2] to-amber-50">
                                                <span className="text-7xl font-bold text-beeyield-green">
                                                    {selectedMember.name.split(" ").map((n: string) => n[0]).join("")}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    
                                    {selectedMember.fieldImage && (
                                        <figcaption className="p-3 bg-white border-t border-neutral-200 flex flex-col gap-2">
                                            {memberPhotoTab === "field" && (
                                                <p className="text-xs text-neutral-700 leading-snug">
                                                    {selectedMember.fieldCaption}
                                                </p>
                                            )}
                                            <div className="flex bg-neutral-100 border border-neutral-200 p-1 rounded-xl self-start gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => setMemberPhotoTab("executive")}
                                                    className={cn(
                                                        "px-3 py-1 text-xs font-bold rounded-lg transition-all",
                                                        memberPhotoTab === "executive" ? "bg-white text-neutral-900 shadow-sm border border-neutral-200" : "text-neutral-600 hover:text-neutral-900"
                                                    )}
                                                >
                                                    Executive
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setMemberPhotoTab("field")}
                                                    className={cn(
                                                        "px-3 py-1 text-xs font-bold rounded-lg transition-all",
                                                        memberPhotoTab === "field" ? "bg-beeyield-green text-white shadow-sm" : "text-neutral-600 hover:text-neutral-900"
                                                    )}
                                                >
                                                    In Apiary Suit
                                                </button>
                                            </div>
                                        </figcaption>
                                    )}
                                </figure>

                                <div className="md:w-7/12 p-6 sm:p-10 md:p-12 flex flex-col justify-center text-left">
                                    <div className="mb-5">
                                        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-4 py-1 font-semibold text-xs tracking-wider uppercase rounded-full">
                                            {selectedMember.department}
                                        </Badge>
                                        <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight leading-tight">{selectedMember.name}</h3>
                                        <h4 className="text-base sm:text-lg font-bold text-beeyield-green mt-2">{selectedMember.role}</h4>
                                    </div>

                                    <figure className="mb-6 border-l-4 border-beeyield-green/30 pl-4">
                                        <blockquote className="text-sm sm:text-base text-neutral-700 leading-relaxed italic">
                                            &ldquo;{selectedMember.description}&rdquo;
                                        </blockquote>
                                        <figcaption className="mt-2 text-xs text-neutral-600">
                                            <cite className="not-italic font-semibold text-neutral-900">{selectedMember.name}</cite>
                                        </figcaption>
                                    </figure>
                                    
                                    <div className="flex flex-wrap gap-2 mb-8">
                                        {selectedMember.achievements.map((ach: string, i: number) => (
                                            <span key={i} className="px-3.5 py-1.5 bg-[#FAFAF8] border border-neutral-200 rounded-full text-xs font-bold text-neutral-700 uppercase tracking-wider">{ach}</span>
                                        ))}
                                    </div>

                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                        <Button asChild size="lg" className="w-full sm:w-auto sm:min-w-[160px] bg-beeyield-green text-white hover:bg-beeyield-green/90 shadow-sm">
                                            <a href={selectedMember.linkedin} target="_blank" rel="noopener noreferrer">Connect on LinkedIn</a>
                                        </Button>
                                        {selectedMember.email && (
                                            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto border-neutral-300 text-neutral-900 hover:bg-neutral-50 gap-2">
                                                <a href={`mailto:${selectedMember.email}`} aria-label={`Email ${selectedMember.name}`}>
                                                    <Mail className="w-4 h-4" /> Email
                                                </a>
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </AnimatePresence>
                </DialogContent>
            </Dialog>
            <section className="py-12 sm:py-16 bg-white border-t border-neutral-200">
                <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
                    <AuthoritativeSourcesStrip
                        id="team-sources"
                        sources={[
                            BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
                            BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
                            BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
                        ]}
                    />
                </div>
            </section>
            <PageFaqSection faqs={PAGE_FAQS} />
        </BeeYieldPageShell>
    );
};

export default Team;
