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

const PARTNER_TYPES = [
  "Technology & Hardware",
  "Farmer / Orchard",
  "Research & University",
  "Investor / ESG",
] as const;

const PollinationSolutions = () => {
  const { toast } = useToast();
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
          <h1 className="text-4xl md:text-6xl font-bold mb-6 tracking-tight leading-[1.08] text-neutral-900">
            Our <span className="text-[#1B9157]">Partners</span>
          </h1>
          <p className="text-lg md:text-xl text-neutral-600 font-normal leading-relaxed max-w-3xl mx-auto mb-8">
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
                    src="/images/beehub/queen-product-detail.png"
                    alt="PLIP electronic hive scale frame and Intelligent Hives telemetry unit with sensor probes"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6">
                    <p className="text-xs font-semibold text-white/95">
                      PLIP hardware: Intelligent Hives electronic hive scale frame, telemetry unit, and sensor probes.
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
                        Kenya · Makueni County
                      </Badge>
                    </div>

                    <p className="text-base sm:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Farmers</strong> are at the heart of every BeeYield deployment. Across Kibarani, Kiunduani, and Kibwezi in Makueni County, commercial orchardists and smallholder growers partner with us to host sensor-monitored hives during critical bloom windows — lifting fruit set across mangoes, oranges, citrus, avocados, beans, and vegetables.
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

      {/* Video Section */}
      <YouTubeEmbed
        title="About BeeYield"
        wrapperClassName="h-[70vh] w-full rounded-none border-0 bg-foreground shadow-none"
        iframeClassName="opacity-100"
      />
    </BeeYieldPageShell>
  );
};

export default PollinationSolutions;
