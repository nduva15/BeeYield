import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight, Activity, Sprout, BarChart3,
  Cpu, Wifi, Check, Shield, Globe,
  BookOpen, Heart, AlertTriangle, MapPin, Mail,
  ChevronLeft, ChevronRight, Play, Pause, ExternalLink, Handshake
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { submitContactForm } from "@/services/contactService";
import { useToast } from "@/hooks/use-toast";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { ThreePhotoSlideshow, SlideItem } from "@/components/ThreePhotoSlideshow";

/* ── 4 Curated 3-Photo Datasets (12 authentic field photos) ────────── */
const GATEWAY_STAND_SLIDES: SlideItem[] = [
  {
    image: '/images/pollination/gateway-solar-node.png',
    title: 'Solar LTE Gateway Hub',
    subtitle: 'High-gain dual cellular antennas with solar harvest panel',
    badge: 'Solar Hub',
    description: 'Relays telemetry data from all in-hive sensor nodes across the apiary yard directly to cloud servers with zero grid draw.',
  },
  {
    image: '/images/story/deployed-hive-antenna-1.png',
    title: 'Night Apiary Hive Stand Check',
    subtitle: 'Solar antenna module bolted on galvanized tin lid',
    badge: '22 Deployed Hives',
    description: 'Autonomous transmission station standing on anti-termite metal pole mount in active Kenyan apiary yard.',
  },
  {
    image: '/images/story/deployed-hive-antenna-2.png',
    title: 'Kenyan Top-Bar Hive Station',
    subtitle: 'Weatherproof antenna unit on commercial hive stand',
    badge: '45 Acres Served',
    description: 'Field station deployed at mango and citrus orchard boundaries to monitor pollinator foraging density in real time.',
  },
];

const SCALES_TELEMETRY_SLIDES: SlideItem[] = [
  {
    image: '/images/pollination/hive-scale-loadcell.png',
    title: 'Under-Hive Precision Scale',
    subtitle: 'Industrial continuous weighing bar below wooden floor',
    badge: 'Weight Telemetry',
    description: 'Measures sub-milligram daily weight gains during heavy nectar flow and alerts immediately upon swarming biomass departure.',
  },
  {
    image: '/images/pollination/hive-comb-inspection-8.png',
    title: 'Multi-Frame Brood Coverage',
    subtitle: 'Top-down commercial hive frame inspection',
    badge: 'Brood Strength',
    description: 'Full-depth inspection showing high colony population density and active brood comb across multiple frames in commercial hive boxes.',
  },
  {
    image: '/images/diseases/hive-inspection-1.png',
    title: 'In-Hive Sensor Probe Insertion',
    subtitle: 'Vertical telemetry probe between brood frames',
    badge: 'Brood Probe',
    description: 'Multi-sensor probe tracking internal brood temperature, relative humidity, and acoustic frequency non-invasively.',
  },
];

const APISENSE_BEE_SLIDES: SlideItem[] = [
  {
    image: '/images/story/apisense-bees-closeup-2.png',
    title: 'Forager Bee on Apisense PCB',
    subtitle: 'Live worker bee landed directly on sensor board',
    badge: 'Zero Rejection',
    description: 'Worker bees accept the electronic hardware immediately, navigating the sensor board without alarm pheromones.',
  },
  {
    image: '/images/story/apisense-bees-cluster-1.png',
    title: 'Active Colony Surrounding Probe',
    subtitle: 'Hundreds of African honeybees clustered on hardware',
    badge: 'Bee Behavior',
    description: 'Proves complete biological acceptance of the sensor probe inside the hive cavity, allowing uninterrupted brood rearing.',
  },
  {
    image: '/images/story/apisense-bees-closeup-1.png',
    title: 'Apisense Probe in Log Hive',
    subtitle: 'In-hive multi-sensor installed in log cavity',
    badge: 'Field Validated',
    description: 'Real-time telemetry unit measuring core brood temperature and acoustic vibration inside occupied Kenyan log hives.',
  },
];

const COMB_COLONY_SLIDES: SlideItem[] = [
  {
    image: '/images/pollination/hive-comb-inspection-7.png',
    title: 'Detect Bee Diseases & Brood Health',
    subtitle: 'Visual brood pathology screening on drawn comb',
    badge: 'Disease Detection',
    description: 'Sensor-equipped frames enable early identification of American Foulbrood, chalkbrood, and Varroa-related brood abnormalities directly on drawn comb.',
  },
  {
    image: '/images/story/bee-colony-device-wide.jpg',
    title: 'Thriving African Bee Colony',
    subtitle: 'Wide-angle view of massive colony cluster around probe',
    badge: '2.4M+ Bees Protected',
    description: 'Demonstrates vigorous colony health, high worker population density, and healthy brood rearing alongside telemetry equipment.',
  },
  {
    image: '/images/story/apisense-bees-cluster-2.png',
    title: 'Dense Bee Cluster Telemetry',
    subtitle: 'Workers clustered across vertical sensor node',
    badge: 'Colony Vitality',
    description: 'Full-depth cluster density confirms non-invasive sensor presence with zero colony disruption or propolizing of vents.',
  },
];

const InHiveHardwareSlideshow = () => {
  return (
    <section className="py-24 bg-[#FAFAF8] text-neutral-900 relative overflow-hidden border-y border-neutral-200/80">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-10 pointer-events-none" />
      <div className="container mx-auto px-4 relative z-10">
        <div className="text-center max-w-3xl mx-auto mb-14">
          <Badge className="bg-beeyield-green/20 text-beeyield-green border-none mb-4 px-4 py-1.5 font-semibold text-[10px] uppercase tracking-wider rounded-full">
            In-Hive Telemetry & Field Hardware
          </Badge>
          <h2 className="text-3xl lg:text-5xl font-bold tracking-tight mb-4 text-neutral-900">
            Deployed Devices <span className="text-beeyield-green">&amp; Active Colonies</span>
          </h2>
          <div className="h-1 w-20 bg-beeyield-green mx-auto mb-5 rounded-full" />
          <p className="text-neutral-600 text-sm md:text-base leading-relaxed">
            4 specialized 3-photo slideshows showing solar LTE gateways, continuous load-cell scales, in-hive Apisense sensors, and comb disease detection.
          </p>
        </div>

        {/* 4 Distinct 3-Photo Slideshows Grid (2x2 on Desktop) */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
          <ThreePhotoSlideshow
            slides={GATEWAY_STAND_SLIDES}
            badge="Hardware Grid"
            title="Solar Gateways & Stands"
            subtitle="Autonomous transmission hubs"
            dark={false}
          />
          <ThreePhotoSlideshow
            slides={SCALES_TELEMETRY_SLIDES}
            badge="Scale Telemetry"
            title="Continuous Hive Scales"
            subtitle="Sub-milligram load cells"
            dark={false}
          />
          <ThreePhotoSlideshow
            slides={APISENSE_BEE_SLIDES}
            badge="In-Hive Probes"
            title="Apisense Bio-Sensors"
            subtitle="Live bee interaction on PCB"
            dark={false}
          />
          <ThreePhotoSlideshow
            slides={COMB_COLONY_SLIDES}
            badge="Disease Screening"
            title="Comb Disease Detection"
            subtitle="Brood pathology & bee health"
            dark={false}
          />
        </div>
      </div>
    </section>
  );
};

const PARTNER_TYPES = [
  "Technology & Hardware",
  "Farmer / Orchard",
  "Research & University",
  "Investor / ESG",
] as const;

const PollinationSolutions = () => {
  const { toast } = useToast();
  const [supportType, setSupportType] = useState("monthly");
  const [partnerSubmitting, setPartnerSubmitting] = useState(false);
  const [partnerSubmitted, setPartnerSubmitted] = useState(false);
  const [partnerForm, setPartnerForm] = useState({
    firstName: "",
    lastName: "",
    organization: "",
    email: "",
    phone: "",
    country: "Kenya",
    partnerType: PARTNER_TYPES[0] as string,
    message: "",
  });

  const handlePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPartnerSubmitting(true);
    try {
      const inquiryType =
        partnerForm.partnerType === "Farmer / Orchard" ? "grower" : "general";
      await submitContactForm({
        first_name: partnerForm.firstName.trim(),
        last_name: partnerForm.lastName.trim() || "Partner",
        email: partnerForm.email.trim(),
        phone: partnerForm.phone.trim() || "N/A",
        city: partnerForm.country.trim() || "Nairobi",
        state: partnerForm.country.trim() || "Nairobi",
        country: partnerForm.country.trim() || "Kenya",
        inquiry_type: inquiryType,
        company: partnerForm.organization.trim(),
        topic: `Partnership Inquiry — ${partnerForm.partnerType}`,
        message: partnerForm.message.trim(),
        form_specific_data: {
          source: "partners_page",
          partner_type: partnerForm.partnerType,
          organization: partnerForm.organization.trim(),
        },
      });
      setPartnerSubmitted(true);
      toast({
        title: "Partnership request received",
        description: "Thank you — our partnerships team will follow up shortly.",
      });
      setPartnerForm({
        firstName: "",
        lastName: "",
        organization: "",
        email: "",
        phone: "",
        country: "Kenya",
        partnerType: PARTNER_TYPES[0],
        message: "",
      });
    } catch (error) {
      console.error("Partner submission failed:", error);
      toast({
        title: "Could not send request",
        description: "Please try again or email us directly at info@beeyield.com.",
        variant: "destructive",
      });
    } finally {
      setPartnerSubmitting(false);
    }
  };

  return (
    <BeeYieldPageShell className="pt-8 p-0">
      <SEO
        title="Partners | BeeYield — Apisense, Intelligent Hives & Farmers"
        description="Meet BeeYield's partners: Apisense for in-hive disease intelligence, Intelligent Hives for precision apiary hardware & scales, and Kenyan farmers powering resilient pollination."
        keywords="BeeYield partners, Apisense, Intelligent Hives, Kenyan farmers, precision pollination, colony health, in-hive monitoring, hive telemetry hardware"
        url="/partners"
        image="/images/story/bee-colony-device-wide.jpg"
        schema={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          "name": "BeeYield Partners — Apisense, Intelligent Hives & Farmers",
          "description": "BeeYield collaborates with Apisense, Intelligent Hives, and commercial and smallholder farmers to protect bee colonies and improve crop pollination."
        }}
      />
      {/* Partners Hero */}
      <section className="relative py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 text-center max-w-4xl relative z-10">
          <Badge className="mb-6 bg-primary/10 text-primary border-primary/20 inline-flex items-center gap-1.5 px-4 py-1.5">
            <Handshake className="h-3.5 w-3.5" />
            BeeYield Partner Ecosystem
          </Badge>
          <h1 className="text-4xl md:text-6xl font-bold mb-6 tracking-tight text-foreground">
            Our <span className="text-[#1B9157]">Partners</span>
          </h1>
          <p className="text-xl md:text-2xl text-muted-foreground font-light leading-relaxed max-w-3xl mx-auto mb-8">
            We collaborate with leading sensing innovators, hardware engineers, and farming communities — uniting Apisense, Intelligent Hives, and Farmers to protect colonies and deliver measurable pollination.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Button
              size="lg"
              className="h-12 px-8 rounded-2xl bg-[#1B9157] hover:bg-emerald-700 text-white font-bold shadow-lg shadow-[#1B9157]/20"
              onClick={() => document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" })}
            >
              <Handshake className="mr-2 h-4 w-4" /> Be a Partner <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 px-8 rounded-2xl border-neutral-200 font-bold"
              onClick={() => document.getElementById("our-partners")?.scrollIntoView({ behavior: "smooth" })}
            >
              Meet Our 3 Partners
            </Button>
          </div>
        </div>
        <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent"></div>
      </section>

      {/* Our Three Core Partners — Dedicated Containers */}
      <section id="our-partners" className="py-20 bg-[#FAFAF8] border-b border-neutral-200/80">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <Badge className="mb-4 bg-[#1B9157]/10 text-[#1B9157] border-none px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider">
              3 Core Partners
            </Badge>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 mb-4">
              Built Together With <span className="text-[#1B9157]">Our Partners</span>
            </h2>
            <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
              Each partner brings a vital layer to BeeYield — from in-hive biological diagnostics and rugged field telemetry hardware to the growers hosting strong colonies across East African orchards.
            </p>
          </div>

          <div className="space-y-10">
            {/* Partner Container 1: Apisense */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="rounded-[2.5rem] bg-white border border-emerald-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-[#1B9157]" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-2 flex items-center justify-center shrink-0">
                          <img
                            src="/images/partners/apisense.png"
                            alt="Apisense logo"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-700 block">
                            Partner 01 · Colony Health &amp; Disease Intelligence
                          </span>
                          <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                            Apisense
                          </h3>
                        </div>
                      </div>
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-semibold px-3 py-1">
                        Poland · 2026 Field Research
                      </Badge>
                    </div>

                    <p className="text-base sm:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Apisense</strong> is BeeYield&apos;s official 2026 Global Field Research partner for in-hive biological diagnostics. Their <strong className="text-neutral-900">VitalSensor</strong> hardware tracks pheromone-related hive signals, VOCs, brood microclimate, and bioacoustics to recognize early risk patterns of Foulbrood, Nosema, and Varroa before problems become visible.
                    </p>

                    <ul className="space-y-3 pt-1">
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-[#1B9157] shrink-0 mt-0.5" />
                        <span>20 live in-hive VitalSensor probes deployed across BeeYield&apos;s Kenyan apiaries</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-[#1B9157] shrink-0 mt-0.5" />
                        <span>Up to 95% accuracy in disease recognition and up to 85% in spread prediction</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-[#1B9157] shrink-0 mt-0.5" />
                        <span>Combines in-hive biological signals with satellite data and inspection notes</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button asChild className="bg-[#1B9157] hover:bg-emerald-700 text-white rounded-xl font-bold">
                      <a href="https://apisense.ai/en" target="_blank" rel="noopener noreferrer">
                        Visit Apisense <ExternalLink className="ml-2 h-4 w-4" />
                      </a>
                    </Button>
                    <Button asChild variant="outline" className="rounded-xl font-bold border-neutral-200">
                      <Link to="/diseases">
                        Explore Colony Health <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>

                <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-full bg-neutral-900">
                  <img
                    src="/images/story/bee-colony-device-wide.jpg"
                    alt="Real Apisense in-hive sensor deployed inside an active BeeYield colony in Kenya"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6">
                    <p className="text-xs font-semibold text-white/95">
                      Real field deployment: Apisense VitalSensor inside an active Kenyan honeybee colony.
                    </p>
                  </div>
                </div>
              </div>
            </motion.article>

            {/* Partner Container 2: Intelligent Hives */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.05 }}
              className="rounded-[2.5rem] bg-white border border-sky-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-sky-600" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <div className="lg:col-span-5 order-2 lg:order-1 relative min-h-[280px] lg:min-h-full bg-neutral-900">
                  <img
                    src="/images/pollination/hive-scale-loadcell.png"
                    alt="Intelligent Hives electronic load-cell hive scale mounted beneath a BeeYield hive"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6">
                    <p className="text-xs font-semibold text-white/95">
                      Real field hardware: under-hive aluminium load-cell scale and telemetry station.
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-7 order-1 lg:order-2 p-8 sm:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-sky-50 border border-sky-200/80 p-2 flex items-center justify-center shrink-0">
                          <img
                            src="/images/partners/intelligenthives.png"
                            alt="Intelligent Hives logo"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-widest text-sky-700 block">
                            Partner 02 · Precision Hardware &amp; Telemetry
                          </span>
                          <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                            Intelligent Hives
                          </h3>
                        </div>
                      </div>
                      <Badge className="bg-sky-50 text-sky-800 border-sky-200 text-xs font-semibold px-3 py-1">
                        Poland · Smart Apiary IoT
                      </Badge>
                    </div>

                    <p className="text-base sm:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Intelligent Hives</strong> partners with BeeYield on rugged precision beekeeping hardware — powering continuous electronic hive scales, brood temperature and humidity probes, solar-backed LTE-M / NB-IoT connectivity, and weatherproof field enclosures built for remote commercial apiaries.
                    </p>

                    <ul className="space-y-3 pt-1">
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
                        <span>Continuous under-hive load-cell scales (up to 150 kg at 0.1 kg resolution)</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
                        <span>Autonomous solar power with up to 5 months battery autonomy &amp; GPS anti-theft</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
                        <span>IP66 weather-resistant telemetry streaming directly into BeeYield Cloud</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button asChild className="bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold">
                      <a href="https://intelligenthives.eu/" target="_blank" rel="noopener noreferrer">
                        Visit Intelligent Hives <ExternalLink className="ml-2 h-4 w-4" />
                      </a>
                    </Button>
                    <Button asChild variant="outline" className="rounded-xl font-bold border-neutral-200">
                      <Link to="/in-land-pollination">
                        See Field Hardware <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            </motion.article>

            {/* Partner Container 3: Farmers */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="rounded-[2.5rem] bg-white border border-amber-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-amber-500" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600 shrink-0">
                          <Sprout className="h-7 w-7" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-700 block">
                            Partner 03 · Commercial Growers &amp; Community Orchards
                          </span>
                          <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                            Farmers
                          </h3>
                        </div>
                      </div>
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-xs font-semibold px-3 py-1">
                        Kenya · Makueni &amp; Kitui
                      </Badge>
                    </div>

                    <p className="text-base sm:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Farmers</strong> are at the heart of every BeeYield deployment. Across Kibarani, Kiunduani, Kibwezi, and Kitui, commercial orchardists and smallholder growers partner with us to host sensor-monitored hives during critical bloom windows — lifting fruit set across mangoes, oranges, citrus, avocados, beans, and vegetables.
                    </p>

                    <ul className="space-y-3 pt-1">
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>Pioneer IoT farm recipients across 18–25+ acre mango and citrus holdings</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>9–18% observed yield lift on mango and up to 30% better pod fill on beans</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>50+ local farmers and beekeepers trained in sustainable pollination stewardship</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button asChild className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold rounded-xl">
                      <Link to="/media">
                        Meet Our Farmers <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-xl font-bold border-neutral-200"
                      onClick={() => {
                        setPartnerForm((prev) => ({ ...prev, partnerType: "Farmer / Orchard" }));
                        document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" });
                      }}
                    >
                      Partner With BeeYield <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-full bg-neutral-900">
                  <img
                    src="/images/pollination/mango-orchard-pink-panicles.png"
                    alt="Partner farmer mango orchard in full bloom in Makueni County, Kenya"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6">
                    <p className="text-xs font-semibold text-white/95">
                      Partner mango and citrus orchards in Makueni County supported by monitored BeeYield hives.
                    </p>
                  </div>
                </div>
              </div>
            </motion.article>
          </div>
        </div>
      </section>

      {/* Be a Partner — CTA & Partnership Application Form */}
      <section id="be-a-partner" className="py-24 bg-white border-b border-neutral-200/80 relative overflow-hidden">
        <div className="container mx-auto px-4 max-w-6xl relative z-10">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            {/* Left CTA Narrative */}
            <div className="lg:col-span-5 space-y-6">
              <Badge className="bg-[#1B9157]/10 text-[#1B9157] border-none px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                <Handshake className="h-3.5 w-3.5" />
                Be a Partner
              </Badge>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 leading-tight">
                Partner With <span className="text-[#1B9157]">BeeYield</span>
              </h2>
              <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                Whether you build hive sensing hardware, run a commercial orchard, lead agricultural research, or back climate-resilient food systems, we&apos;d love to build with you.
              </p>

              <div className="space-y-4 pt-2">
                {[
                  {
                    title: "Hardware & AI Innovators",
                    desc: "Field-validate in-hive probes, acoustic models, scales, and off-grid gateways across live East African apiaries.",
                  },
                  {
                    title: "Farmers & Commercial Growers",
                    desc: "Deploy verified, sensor-monitored colonies during bloom windows to increase fruit set and crop uniformity.",
                  },
                  {
                    title: "Research, NGOs & Impact Investors",
                    desc: "Co-fund colony health surveillance, beekeeper training, and continental pollinator resilience programs.",
                  },
                ].map((track) => (
                  <div key={track.title} className="flex items-start gap-3.5 p-4 rounded-2xl bg-[#FAFAF8] border border-neutral-200/70">
                    <div className="h-7 w-7 rounded-lg bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-neutral-900">{track.title}</h3>
                      <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed mt-0.5">{track.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 text-sm text-neutral-600 flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#1B9157]" />
                <span>Direct inquiries:</span>
                <a href="mailto:info@beeyield.com" className="font-bold text-neutral-900 hover:text-[#1B9157] transition-colors">
                  info@beeyield.com
                </a>
              </div>
            </div>

            {/* Right Interactive Partnership Form */}
            <div className="lg:col-span-7">
              <Card className="rounded-[2.25rem] border border-neutral-200/80 shadow-[0_24px_60px_rgba(0,0,0,0.06)] bg-white">
                <CardContent className="p-8 sm:p-10">
                  {partnerSubmitted ? (
                    <div className="text-center py-10 space-y-5">
                      <div className="h-16 w-16 rounded-2xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center mx-auto">
                        <Check className="h-8 w-8" />
                      </div>
                      <h3 className="text-2xl font-bold text-neutral-900">Partnership Inquiry Sent</h3>
                      <p className="text-muted-foreground max-w-md mx-auto">
                        Thank you for reaching out to partner with BeeYield. Our team will review your details and get back to you promptly.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-xl font-bold"
                        onClick={() => setPartnerSubmitted(false)}
                      >
                        Submit Another Inquiry
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handlePartnerSubmit} className="space-y-6">
                      <div>
                        <h3 className="text-2xl font-bold text-neutral-900 mb-1">Apply to Be a Partner</h3>
                        <p className="text-sm text-muted-foreground">
                          Tell us about your organization or farm and how you&apos;d like to collaborate.
                        </p>
                      </div>

                      {/* Partner Type Selector */}
                      <div className="space-y-2.5">
                        <Label className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                          Partnership Track *
                        </Label>
                        <div className="grid grid-cols-2 gap-2.5">
                          {PARTNER_TYPES.map((type) => {
                            const selected = partnerForm.partnerType === type;
                            return (
                              <button
                                key={type}
                                type="button"
                                onClick={() => setPartnerForm((prev) => ({ ...prev, partnerType: type }))}
                                className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border text-left transition-all ${
                                  selected
                                    ? "bg-[#1B9157] text-white border-[#1B9157] shadow-sm"
                                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-[#1B9157]/50"
                                }`}
                              >
                                {type}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="partnerFirstName">First Name *</Label>
                          <Input
                            id="partnerFirstName"
                            placeholder="Jane"
                            value={partnerForm.firstName}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, firstName: e.target.value }))}
                            required
                            className="h-12 rounded-xl"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="partnerLastName">Last Name *</Label>
                          <Input
                            id="partnerLastName"
                            placeholder="Wanjiku"
                            value={partnerForm.lastName}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, lastName: e.target.value }))}
                            required
                            className="h-12 rounded-xl"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="partnerOrg">Organization / Farm Name *</Label>
                          <Input
                            id="partnerOrg"
                            placeholder="Company, Orchard, or Institution"
                            value={partnerForm.organization}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, organization: e.target.value }))}
                            required
                            className="h-12 rounded-xl"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="partnerCountry">Country / Region *</Label>
                          <Input
                            id="partnerCountry"
                            placeholder="Kenya"
                            value={partnerForm.country}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, country: e.target.value }))}
                            required
                            className="h-12 rounded-xl"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="partnerEmail">Email *</Label>
                          <Input
                            id="partnerEmail"
                            type="email"
                            placeholder="you@organization.com"
                            value={partnerForm.email}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, email: e.target.value }))}
                            required
                            className="h-12 rounded-xl"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="partnerPhone">Phone (optional)</Label>
                          <Input
                            id="partnerPhone"
                            type="tel"
                            placeholder="+254 700 000 000"
                            value={partnerForm.phone}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, phone: e.target.value }))}
                            className="h-12 rounded-xl"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="partnerMessage">How would you like to partner? *</Label>
                        <Textarea
                          id="partnerMessage"
                          placeholder="Share your hardware, acreage, research goals, or collaboration idea..."
                          value={partnerForm.message}
                          onChange={(e) => setPartnerForm((prev) => ({ ...prev, message: e.target.value }))}
                          required
                          className="min-h-[120px] rounded-xl"
                        />
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={partnerSubmitting}
                        className="w-full h-14 rounded-2xl bg-[#1B9157] hover:bg-emerald-700 text-white font-bold shadow-lg shadow-[#1B9157]/20"
                      >
                        <Mail className="h-4 w-4 mr-2" />
                        {partnerSubmitting ? "Submitting..." : "Submit Partnership Request"}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* The Two Paths Section */}
      <section className="py-12 bg-background">
        <div className="container mx-auto px-4">
          <div className="grid lg:grid-cols-3 gap-8 items-stretch">

            {/* Path 1: In-Hive */}
            <div className="relative group rounded-3xl overflow-hidden border border-border shadow-sm hover:shadow-lg transition-all duration-300">
              <div className="absolute top-0 left-0 w-full h-2 bg-primary"></div>
              <div className="p-8 md:p-12 flex flex-col h-full bg-card relative z-10">
                <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform duration-300">
                  <Cpu className="h-8 w-8 text-primary" />
                </div>

                <h2 className="text-3xl font-bold mb-4 text-foreground">In-Hive Precision</h2>
                <p className="text-xs font-semibold italic text-primary/90 mb-4 border-l-2 border-primary/30 pl-3">“Pollination powers the planet—precision sustains it.” — Timothy Nduva, Founder</p>
                <p className="text-lg text-muted-foreground mb-8 flex-grow">
                  Our proprietary sensors live inside the hive box, monitoring acoustic signatures, temperature, and humidity 24/7. Know the strength of your colonies before they are deployed.
                </p>

                <div className="space-y-4 mb-8">
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Queen health status</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Colony strength grading</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Environmental stress alerts</span>
                  </div>
                </div>

                <Button size="lg" className="w-full gap-2" asChild>
                  <Link to="/precision-pollination">Explore In-Hive Technology <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              </div>

              {/* Background Image Overlay with Real Bees and In-Hive Sensor */}
              <div className="absolute inset-0 z-0 opacity-10 group-hover:opacity-20 transition-opacity duration-500">
                <img
                  src="/images/pollination/hive-comb-inspection-6.png"
                  className="w-full h-full object-cover"
                  alt="Real in-hive telemetry sensor with live bees on comb"
                />
              </div>
            </div>

            {/* Path 2: In-Field */}
            <div className="relative group rounded-3xl overflow-hidden border border-border shadow-sm hover:shadow-lg transition-all duration-300">
              <div className="absolute top-0 left-0 w-full h-2 bg-accent-foreground"></div>
              <div className="p-8 md:p-12 flex flex-col h-full bg-card relative z-10">
                <div className="w-16 h-16 bg-accent rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform duration-300">
                  <Wifi className="h-8 w-8 text-accent-foreground" />
                </div>

                <h2 className="text-3xl font-bold mb-4 text-foreground">In-Field Insights</h2>
                <p className="text-lg text-muted-foreground mb-8 flex-grow">
                  Sensors deployed across your orchards measure actual bee flight activity and pollination events. Visualize coverage maps to ensure every acre gets the attention it needs.
                </p>

                <div className="space-y-4 mb-8">
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Real-time pollination maps</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Foraging efficiency tracking</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Weather impact analysis</span>
                  </div>
                </div>

                <Button size="lg" variant="outline" className="w-full gap-2 border-accent-foreground/20 text-accent-foreground hover:bg-accent-foreground hover:text-background" asChild>
                  <Link to="/in-land-pollination">Explore In-Field Technology <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              </div>

              {/* Background Image Overlay with Real Solar IoT Gateway */}
              <div className="absolute inset-0 z-0 opacity-10 group-hover:opacity-20 transition-opacity duration-500">
                <img
                  src="/images/pollination/gateway-solar-node.png"
                  className="w-full h-full object-cover"
                  alt="Solar LTE IoT Gateway deployed on hive"
                />
              </div>
            </div>

            {/* Path 3: Disease & Health */}
            <div className="relative group rounded-3xl overflow-hidden border border-border shadow-sm hover:shadow-lg transition-all duration-300">
              <div className="absolute top-0 left-0 w-full h-2 bg-green-600"></div>
              <div className="p-8 md:p-12 flex flex-col h-full bg-card relative z-10">
                <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform duration-300">
                  <Shield className="h-8 w-8 text-[#1B9157]" />
                </div>

                <h2 className="text-3xl font-bold mb-4 text-foreground">Diseases</h2>
                <p className="text-lg text-muted-foreground mb-8 flex-grow">
                  Early warnings for hive health. Detect disease risk sooner and monitor colony conditions with clear alerts.
                </p>

                <div className="space-y-4 mb-8">
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Early disease detection</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Colony health grading</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Check className="h-5 w-5 text-[#1B9157] flex-shrink-0" />
                    <span className="font-medium text-foreground">Reduced chemical use</span>
                  </div>
                </div>

                <Button size="lg" variant="outline" className="w-full gap-2 border-[#1B9157] text-[#1B9157] hover:bg-green-600 hover:text-[#1A1A1A]" asChild>
                  <Link to="/diseases">Explore hive health <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              </div>

              {/* Background Image Overlay with Real Pathogen Screening */}
              <div className="absolute inset-0 z-0 opacity-10 group-hover:opacity-20 transition-opacity duration-500">
                <img
                  src="/images/diseases/hive-inspection-3.png"
                  className="w-full h-full object-cover"
                  alt="Brood health and pathogen telemetry sensor"
                />
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Partner Program CTA */}
      <section className="py-20 bg-muted/20">
        <div className="container mx-auto px-4">
          <div className="max-w-4xl mx-auto text-center bg-background p-8 sm:p-12 rounded-3xl shadow-xl border border-border/60">
            <h2 className="text-3xl font-bold mb-4">Partner with BeeYield in your apiary or orchard</h2>
            <p className="text-muted-foreground mb-6 max-w-2xl mx-auto">
              BeeYield is constantly evolving alongside Apisense, Intelligent Hives, and local growers. Join our field network to advance technology that protects colonies and lifts crop yields.
            </p>
            <Button
              size="lg"
              className="w-full sm:w-auto bg-[#1B9157] hover:bg-emerald-700 text-white font-bold"
              onClick={() => document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" })}
            >
              Be a Partner <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      {/* Unified Platform Section */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <Badge className="mb-4 bg-background border border-primary/20 text-primary">
              The BeeYield Platform
            </Badge>
            <h2 className="text-4xl font-bold mb-6 text-foreground">Better Together</h2>
            <p className="text-lg text-muted-foreground">
              In-Hive and In-Field work even better together, giving growers and beekeepers a full picture from hive to crop.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 text-center">
            <div className="bg-card p-8 rounded-2xl shadow-sm border border-border">
              <div className="bg-blue-100 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-6">
                <Activity className="h-6 w-6 text-blue-600" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-foreground">Monitor</h3>
              <p className="text-muted-foreground">Track hive health and field conditions simultaneously.</p>
            </div>
            <div className="bg-card p-8 rounded-2xl shadow-sm border border-border">
              <div className="bg-primary/20 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-6">
                <BarChart3 className="h-6 w-6 text-primary" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-foreground">Review</h3>
              <p className="text-muted-foreground">See how hive strength and bloom conditions relate to yield.</p>
            </div>
            <div className="bg-card p-8 rounded-2xl shadow-sm border border-border">
              <div className="bg-green-100 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-6">
                <Sprout className="h-6 w-6 text-[#1B9157]" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-foreground">Improve</h3>
              <p className="text-muted-foreground">Use what you learn to improve yield and bee health.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Real In-Hive Telemetry & Field Hardware Slideshow ── */}
      <InHiveHardwareSlideshow />

      {/* ── Global Hive Network Content (merged) ── */}

      {/* Hero Section */}
      <section className="relative py-16 sm:py-20 md:py-24 lg:py-32 bg-gradient-to-br from-secondary via-background to-primary/10 overflow-hidden">
        <div className="container mx-auto px-4 sm:px-6 relative z-10 text-center max-w-4xl">
          <Badge className="mb-4 sm:mb-6 bg-primary/10 text-primary border-primary/20 text-xs sm:text-sm">
            A Global Effort
          </Badge>
          <h2 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold mb-4 sm:mb-6 tracking-tight text-foreground px-2">
            Saving Africa and the World's Pollinators
          </h2>
          <p className="text-base sm:text-lg md:text-xl lg:text-2xl text-muted-foreground leading-relaxed mb-6 sm:mb-8 max-w-3xl mx-auto px-2">
            BeeYield is leading the charge to address the pollinator crisis in Africa and the world, where 60% of bee colonies are lost annually and 75% of food crops depend on pollination.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center px-4">
            <Button size="lg" asChild className="shadow-xl w-full sm:w-auto">
              <a href="#support-african-farmers">Support the Cause Today</a>
            </Button>
            <Button size="lg" variant="outline" className="w-full sm:w-auto" asChild>
              <Link to="/media">Read the Whitepaper</Link>
            </Button>
          </div>
          <div className="mt-12 pt-8 border-t border-primary/10 flex flex-col items-center">
            <p className="text-sm font-medium text-muted-foreground mb-4">Trusted By Global Leaders</p>
            <div className="flex flex-wrap justify-center gap-6 sm:gap-8 items-center opacity-70 hover:opacity-100 transition-opacity">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 bg-primary/10 rounded-full flex items-center justify-center"><Globe className="h-4 w-4 text-primary" /></div>
                <span className="font-bold text-base text-foreground/80">Farmers</span>
              </div>
              <div className="w-px h-8 bg-primary/20 hidden sm:block"></div>
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 bg-primary/10 rounded-full flex items-center justify-center"><Activity className="h-4 w-4 text-primary" /></div>
                <span className="font-bold text-base text-foreground/80">Apisense</span>
              </div>
              <div className="w-px h-8 bg-primary/20 hidden sm:block"></div>
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 bg-primary/10 rounded-full flex items-center justify-center"><Cpu className="h-4 w-4 text-primary" /></div>
                <span className="font-bold text-base text-foreground/80">Intelligent Hives</span>
              </div>
            </div>
          </div>
        </div>
        <div className="absolute top-0 left-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-5"></div>
      </section>

      {/* Video Section */}
      <YouTubeEmbed
        title="About BeeYield"
        wrapperClassName="h-[70vh] w-full rounded-none border-0 bg-foreground shadow-none"
        iframeClassName="opacity-100"
      />

      {/* Continental Bee Emergency & Food Security Section - Non-Black Light Aesthetic */}
      <section id="african-pollinator-crisis" className="py-24 bg-gradient-to-b from-[#F5FAF5] via-[#EDF6EC] to-[#E5F2E4] text-stone-900 border-y border-emerald-100/90 relative overflow-hidden" aria-label="African Bee Decline and Ecological Emergency">
        <div className="container mx-auto px-4 relative z-10">
          <div className="grid lg:grid-cols-2 gap-12 items-center max-w-6xl mx-auto">
            <div className="order-2 lg:order-1">
              <Card className="bg-white/95 border-stone-200/90 shadow-sm overflow-hidden rounded-3xl">
                <CardContent className="p-8">
                  <div className="flex items-center gap-2 mb-4">
                    <AlertTriangle className="h-5 w-5 text-amber-600" />
                    <span className="text-xs font-bold text-amber-900 uppercase tracking-wider bg-amber-100/90 px-3 py-1 rounded-full border border-amber-300">Ecological &amp; Agricultural Emergency</span>
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-black mb-4 text-stone-950">The African Bee Decline</h3>
                  <p className="text-stone-600 leading-relaxed mb-6 text-sm sm:text-base font-medium">
                    The decline of African bees has shifted from a quiet environmental concern into a severe ecological and agricultural emergency across the continent. Recent data indicates an average managed honey bee colony loss rate of <strong className="text-stone-950 font-bold">21.3%</strong> across Sub-Saharan Africa, with some regions like Kenya and Uganda experiencing devastating seasonal losses as high as <strong className="text-amber-700 font-bold">42% to 45%</strong>.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200">
                      <p className="text-2xl sm:text-3xl font-black text-stone-950">21.3%</p>
                      <p className="text-xs text-stone-600 leading-snug font-medium">Average Sub-Saharan managed colony loss</p>
                    </div>
                    <div className="bg-amber-50/80 p-4 rounded-2xl border border-amber-200">
                      <p className="text-2xl sm:text-3xl font-black text-amber-700">42%–45%</p>
                      <p className="text-xs text-stone-600 leading-snug font-medium">Peak seasonal loss in Kenya &amp; Uganda</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="order-1 lg:order-2">
              <h2 className="text-3xl sm:text-4xl font-black mb-6 text-stone-950 tracking-tight leading-tight">The Pollinator Crisis: <br /><span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-emerald-700 to-teal-800">Continental Food Security at Risk</span></h2>
              <p className="text-stone-700 leading-relaxed mb-4 text-sm sm:text-base font-medium">
                Because approximately <strong className="text-emerald-800 font-bold">40% of insect pollinators in Africa are currently at risk</strong>, this decline directly threatens biodiversity, ecosystem stability, and the food security of millions of people who depend on insect-pollinated crops.
              </p>
              <p className="text-stone-700 leading-relaxed mb-8 text-sm sm:text-base font-medium">
                With over 75% of leading food crops relying on insect pollination, protecting African bees is not just an environmental ideal—it is the bedrock of agricultural stability, commercial yields, and rural economic survival.
              </p>
              <Button className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-xs" asChild>
                <Link to="/ourstory">Learn More <ArrowRight className="h-4 w-4" /></Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Initiative & Goals */}
      <section className="py-24 bg-background">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-4xl font-bold mb-6 text-foreground">A Research-Based Approach to African Agriculture</h2>
            <p className="text-xl text-muted-foreground leading-relaxed">
              BeeYield is bringing precision pollination to African farmers. We partner with local beekeepers and farming communities to monitor hive health, improve pollination, and raise yields for crops that feed millions.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            <Card className="border-none shadow-xl text-center">
              <CardContent className="p-8">
                <div className="bg-primary/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6"><Globe className="h-8 w-8 text-primary" /></div>
                <p className="text-sm font-bold text-primary uppercase tracking-wider mb-2">Goal 1</p>
                <h3 className="text-2xl font-bold mb-4 text-foreground">Intelligent Hives Network</h3>
                <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-3">Target: 2M hives</p>
                <p className="text-muted-foreground text-sm leading-relaxed">A network of sensor-equipped hives across Makueni and Kitui. Beekeepers get real-time colony health and pollination data.</p>
              </CardContent>
            </Card>
            <Card className="border-none shadow-xl text-center">
              <CardContent className="p-8">
                <div className="bg-primary/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6"><Activity className="h-8 w-8 text-primary" /></div>
                <p className="text-sm font-bold text-primary uppercase tracking-wider mb-2">Goal 2</p>
                <h3 className="text-2xl font-bold mb-4 text-foreground">Health Monitoring</h3>
                <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-3">Target: 100M+ signals</p>
                <p className="text-muted-foreground text-sm leading-relaxed">Daily bee health data builds a clear picture of hive condition so farmers can time crop pollination better.</p>
              </CardContent>
            </Card>
            <Card className="border-none shadow-xl text-center">
              <CardContent className="p-8">
                <div className="bg-primary/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6"><BookOpen className="h-8 w-8 text-primary" /></div>
                <p className="text-sm font-bold text-primary uppercase tracking-wider mb-2">Goal 3</p>
                <h3 className="text-2xl font-bold mb-4 text-foreground">Farmer Education</h3>
                <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-3">Target: 50K farmers</p>
                <p className="text-muted-foreground text-sm leading-relaxed">Training local farmers and beekeepers in sustainable pollination practices, improving yields for mango, oranges, citrus, maize, vegetables, beans and sunflower.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Case Studies */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <h2 className="text-4xl font-bold text-center mb-4 text-foreground">Our Work Across Africa</h2>
          <div className="w-20 h-1 bg-primary mx-auto rounded-full mb-16" />
          <div className="space-y-16 max-w-6xl mx-auto">
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div>
                <Badge className="mb-4 bg-green-100 text-[#1B9157] border-green-200"><MapPin className="h-3 w-3 mr-1" /> MAKUENI COUNTY</Badge>
                <h3 className="text-3xl font-bold mb-4 text-foreground">Improving Mango Pollination</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">In partnership with local mango growers in Makueni County, BeeYield is deploying hive sensors to track colony conditions during flowering.</p>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-center gap-2 text-foreground"><Check className="h-4 w-4 text-primary" /> 9–18% increase in mango yields observed</li>
                  <li className="flex items-center gap-2 text-foreground"><Check className="h-4 w-4 text-primary" /> Training 50+ local beekeepers</li>
                </ul>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-xl bg-neutral-900">
                <img src="/images/pollination/hive-comb-inspection-7.png" alt="In-hive telemetry sensor with bees undergoing brood disease screening in Makueni mango orchard apiary" className="w-full h-[300px] object-cover" />
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div className="order-2 lg:order-1 rounded-2xl overflow-hidden shadow-xl bg-neutral-900">
                <img src="/images/pollination/hive-scale-loadcell.png" alt="Electronic load cell scale mounted under hive floor in Kitui vegetable farm" className="w-full h-[300px] object-cover" />
              </div>
              <div className="order-1 lg:order-2">
                <Badge className="mb-4 bg-blue-100 text-blue-700 border-blue-200"><MapPin className="h-3 w-3 mr-1" /> KITUI COUNTY</Badge>
                <h3 className="text-3xl font-bold mb-4 text-foreground">Improved Vegetable Production</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">Working with smallholder farmers in Kitui County, we're transforming bean and tomato production through precision pollination.</p>
                <blockquote className="border-l-4 border-primary pl-4 text-muted-foreground">
                  "With BeeYield's technology, we've seen 30% better pod development in our bean crops and more uniform tomato sizes."
                </blockquote>
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div>
                <Badge className="mb-4 bg-amber-100 text-[#F4D03F] border-amber-200"><MapPin className="h-3 w-3 mr-1" /> MAKUENI COUNTY</Badge>
                <h3 className="text-3xl font-bold mb-4 text-foreground">Sisal &amp; Honey Production</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">BeeYield is pioneering dual-benefit pollination models in sisal plantations, creating additional income streams for local beekeepers and farmers.</p>
                <Button variant="outline" className="gap-2" asChild>
                  <Link to="/impact">Learn About Our Impact <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-xl bg-neutral-900">
                <img src="/images/pollination/gateway-solar-node.png" alt="Solar LTE IoT Gateway installed on hive in Sisal plantation apiary" className="w-full h-[300px] object-cover" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Donation Section */}
      <section id="support-african-farmers" className="py-24 bg-primary relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-10"></div>
        <div className="container mx-auto px-4 relative z-10">
          <div className="text-center mb-12">
            <Heart className="h-12 w-12 mx-auto mb-4 text-primary-foreground/80" />
            <h2 className="text-4xl font-bold mb-4 text-primary-foreground">Support African and World Farmers</h2>
            <p className="text-xl text-primary-foreground/80 max-w-2xl mx-auto">
              Join our community of supporters strengthening pollinator health and food security across Makueni and Kitui Counties today.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            <Card className="border-none shadow-2xl">
              <CardContent className="p-8">
                <div className="flex justify-center mb-6">
                  <div className="bg-muted rounded-lg p-1 inline-flex">
                    <button onClick={() => setSupportType("onetime")} className={`px-4 py-2 rounded-md text-sm font-bold transition-colors ${supportType === "onetime" ? "bg-background shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"}`}>One-time</button>
                    <button onClick={() => setSupportType("monthly")} className={`px-4 py-2 rounded-md text-sm font-bold transition-colors ${supportType === "monthly" ? "bg-background shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"}`}>Monthly</button>
                  </div>
                </div>
                <div className="text-center mb-6">
                  <span className="text-5xl font-bold text-foreground">{supportType === "monthly" ? "$10" : "$50"}</span>
                  {supportType === "monthly" && <span className="text-muted-foreground">/mo</span>}
                </div>
                <ul className="space-y-3 mb-8">
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Fund sensor deployment</li>
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Support beekeeper education</li>
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Receive impact reports</li>
                </ul>
                <Button className="w-full" asChild><Link to="/contact">Support</Link></Button>
              </CardContent>
            </Card>
            <Card className="border-2 border-primary shadow-2xl relative">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2"><Badge className="bg-primary text-primary-foreground">Most Popular</Badge></div>
              <CardContent className="p-8 pt-10">
                <h3 className="text-xl font-bold text-center mb-6 text-foreground">Patron of the Hive</h3>
                <div className="text-center mb-6">
                  <span className="text-5xl font-bold text-foreground">{supportType === "monthly" ? "$100" : "$500"}</span>
                  {supportType === "monthly" && <span className="text-muted-foreground">/mo</span>}
                </div>
                <ul className="space-y-3 mb-8">
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Partner with an intelligent hive</li>
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Access to webinars &amp; events</li>
                  <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary" /> Exclusive network insights</li>
                </ul>
                <Button className="w-full" asChild><Link to="/contact">Support</Link></Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

            
      {/* Bottom Partner CTA */}
      <section className="py-20 bg-background border-t border-neutral-100">
        <div className="container mx-auto px-4 max-w-3xl text-center space-y-5">
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground">Ready to Build With BeeYield?</h2>
          <p className="text-muted-foreground text-base sm:text-lg">
            Join Apisense, Intelligent Hives, and East African farmers in protecting colonies and scaling precision pollination.
          </p>
          <Button
            size="lg"
            className="h-13 px-10 rounded-2xl bg-[#1B9157] hover:bg-emerald-700 text-white font-bold shadow-lg shadow-[#1B9157]/20"
            onClick={() => document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" })}
          >
            <Handshake className="h-4 w-4 mr-2" /> Be a Partner <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default PollinationSolutions;
