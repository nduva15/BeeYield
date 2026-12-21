import React, { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight, Activity, Sprout,
  Cpu, Check, Globe,
  Heart, AlertTriangle, MapPin, Mail,
  ExternalLink, Handshake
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
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import {
  FORM_CARD_CLASS,
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SUBMIT_BUTTON_CLASS,
  FORM_TEXTAREA_CLASS,
  FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";

const PARTNER_TYPES = [
  "Technology & Hardware",
  "Farmer / Orchard",
  "Research & University",
  "Investor / ESG",
] as const;

const PAGE_FAQS = [
  {
    question: "What is the BeeYield and Apisense partnership?",
    answer: "Signed in June 2026, BeeYield is an official East African Global Field Partner of Apisense (Poland). Apisense supplies VitalSensor in-hive hardware and Biological Intelligence, while BeeYield deploys 20 Apisense devices in Kenyan hives alongside BeeYield's PLIP scale, Ceba AI, and HoneyTrace."
  },
  {
    question: "How can farms, researchers, or hardware companies partner with BeeYield?",
    answer: "Growers can host precision pollination colonies, researchers can co-validate bee health and crop yield studies in Makueni, and hardware or ESG partners can co-deploy IoT sensors and tree planting through our partner form."
  },
  {
    question: "What does Intelligent Hives contribute to BeeYield's field network?",
    answer: "Intelligent Hives supplies rugged precision beekeeping hardware including under-hive load-cell scales (up to 150 kg at 0.1 kg resolution), brood temperature and humidity sensors, solar-backed LTE-M and NB-IoT connectivity, and IP66 weather-resistant enclosures."
  },
  {
    question: "How does BeeYield's Kenyan farmer network benefit from partner colonies?",
    answer: "Across Kibwezi, Kibarani, and Kiunduani in Makueni County, partner farms host sensor-monitored hives across 105+ acres and 140+ hives, recording 9 to 18% observed yield lifts on mango, stronger fruit set on citrus and vegetables, and verified honey harvests of 843.0 kg across 423 batches."
  },
  {
    question: "How does BeeYield's 50/50 Ethical Harvest Rule work?",
    answer: "Under BeeYield's 50/50 Ethical Harvest Rule, we harvest at most half of a colony's surplus honey and leave the remaining 50% inside the hive so the bees always eat first through dry seasons—keeping partner farm colonies strong and resilient."
  },
  {
    question: "Are Apisense VitalSensors compatible with Kenyan Langstroth hives?",
    answer: "Yes. All 20 deployed Apisense VitalSensor units operate directly inside Kenyan Langstroth hives at our Kibwezi and Makueni partner apiaries under real East African heat, dust, and seasonal forage conditions."
  },
  {
    question: "Can universities and NGOs access anonymized colony health insights?",
    answer: "Yes. Through formal research collaborations submitted via our partner form, academic institutions and pollinator conservation groups can co-design field trials on colony mortality, Varroa screening, and crop fruit set."
  },
  {
    question: "How quickly does the BeeYield partnerships team respond to inquiries?",
    answer: "Our team reviews incoming technology, orchard, research, and ESG partnership requests and replies within 24 to 48 hours via email at info@beeyield.com to schedule an introductory call."
  }
];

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
        topic: `Partnership Inquiry: ${partnerForm.partnerType}`,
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
        description: "Thank you. Our partnerships team will follow up shortly.",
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
    <BeeYieldPageShell className="pt-8 p-0 overflow-x-clip">
      <SEO
        title="Our Partners: Apisense & Kenyan Growers"
        description="BeeYield, your partner in pollination: teaming up with Apisense, Intelligent Hives, and Kenyan farmers to protect bees and boost crop yields."
        keywords="BeeYield partners, Apisense Kenya, Intelligent Hives, Kenyan farmers, precision pollination partners, smart beekeeping East Africa"
        url="/partners"
        modifiedTime="2026-12-21"
        image="/images/story/bee-colony-device-wide.jpg"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Partners", path: "/partners" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          "name": "BeeYield Partners: Apisense, Intelligent Hives & Farmers",
          "description": "BeeYield partners with Apisense, Intelligent Hives, and Kenyan farmers to protect honey bee colonies and deliver verified crop pollination."
        }}
      />
      {/* Partners Hero */}
      <section className="relative py-16 sm:py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 sm:px-6 text-center max-w-4xl relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Partners", path: "/partners" },
            ]}
            className="mb-6 justify-center"
          />
          <Badge className="mb-6 bg-primary/10 text-primary border-primary/20 inline-flex items-center gap-1.5 px-4 py-1.5">
            <Handshake className="h-3.5 w-3.5" />
            BeeYield Partner Ecosystem
          </Badge>
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 tracking-tight leading-[1.08] text-neutral-900">
            Our <span className="text-[#1B9157]">Partners</span>
          </h1>
          <p data-aeo-summary="true" className="text-base sm:text-lg md:text-xl text-neutral-600 font-normal leading-relaxed max-w-3xl mx-auto mb-8">
            Strong pollination takes a team. We pair Apisense's in-hive sensors, Intelligent Hives' field hardware, and local Kenyan farmers to keep bees healthy and raise real farm yields.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto">
            <Button
              size="lg"
              className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl bg-[#1B9157] hover:bg-emerald-700 text-white font-bold shadow-lg shadow-[#1B9157]/20"
              onClick={() => document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" })}
            >
              <Handshake className="mr-2 h-4 w-4" /> Be a Partner <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl border-neutral-300 bg-white font-bold text-neutral-900"
              onClick={() => document.getElementById("our-partners")?.scrollIntoView({ behavior: "smooth" })}
            >
              Meet Our 3 Partners
            </Button>
          </div>
        </div>
        <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent"></div>
      </section>

      {/* Our Three Core Partners: Dedicated Containers */}
      <section id="our-partners" className="py-14 sm:py-20 bg-[#FAFAF8] border-b border-neutral-200/80">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
            <Badge className="mb-4 bg-[#1B9157]/10 text-[#1B9157] border-none px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider">
              3 Core Partners
            </Badge>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-4">
              Built Together With <span className="text-[#1B9157]">Our Partners</span>
            </h2>
            <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
              Each partner brings a vital layer to BeeYield, from in-hive biological diagnostics and rugged field data hardware to the growers hosting strong colonies across East African orchards.
            </p>
          </div>

          <div className="space-y-8 sm:space-y-10">
            {/* Partner Container 1: Apisense */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="rounded-2xl bg-white border border-emerald-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-[#1B9157]" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <div className="lg:col-span-7 p-5 sm:p-8 lg:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-2 flex items-center justify-center shrink-0">
                          <img
                            src="/images/partners/apisense.png"
                            alt="Apisense Global Field Partner logo"
                            width={281}
                            height={87}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 block">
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

                    <p className="text-sm sm:text-base lg:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Apisense</strong> is BeeYield&apos;s official 2026 Global Field Research partner for in-hive biological diagnostics. Their <strong className="text-neutral-900">VitalSensor</strong> hardware tracks pheromone-related hive signals, VOCs, brood microclimate, and bioacoustics to recognize early risk patterns of Foulbrood, Nosema, and Varroa before problems become visible.
                    </p>

                    <ul className="space-y-3 pt-1">
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-[#1B9157] shrink-0 mt-0.5" />
                        <span>20 live in-hive VitalSensor IoT devices deployed across BeeYield&apos;s Kenyan apiaries</span>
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

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <Button size="lg" asChild className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-[#1B9157] hover:bg-emerald-700 text-white rounded-xl font-bold">
                      <a href="https://apisense.ai/en" target="_blank" rel="noopener noreferrer">
                        Visit Apisense <ExternalLink className="ml-2 h-4 w-4" />
                      </a>
                    </Button>
                    <Button size="lg" asChild variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl font-bold border-neutral-300 bg-white text-neutral-900">
                      <Link to="/diseases">
                        Explore Colony Health <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>

                <figure className="lg:col-span-5 flex flex-col bg-neutral-100 border-t lg:border-t-0 lg:border-l border-neutral-200/80">
                  <div className="flex-1 min-h-[240px] sm:min-h-[280px] overflow-hidden">
                    <img
                      src="/images/story/bee-colony-device-wide.jpg"
                      alt="Real Apisense VitalSensor in-hive monitoring unit deployed inside an active BeeYield honey bee colony in Kenya"
                      width={1024}
                      height={461}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="bg-[#F9F7F2] border-t border-neutral-200 px-4 py-3 text-sm text-neutral-700 leading-snug">
                    Real field deployment: Apisense VitalSensor inside an active Kenyan honeybee colony.
                  </figcaption>
                </figure>
              </div>
            </motion.article>

            {/* Partner Container 2: Intelligent Hives */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.05 }}
              className="rounded-2xl bg-white border border-sky-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-sky-600" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <figure className="lg:col-span-5 order-2 lg:order-1 flex flex-col bg-neutral-100 border-t lg:border-t-0 lg:border-r border-neutral-200/80">
                  <div className="flex-1 min-h-[240px] sm:min-h-[280px] overflow-hidden">
                    <img
                      src="/images/beehub/queen-product-detail.png"
                      alt="PLIP electronic hive scale frame and Intelligent Hives weatherproof data unit with IoT sensors"
                      width={1024}
                      height={682}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="bg-[#F9F7F2] border-t border-neutral-200 px-4 py-3 text-sm text-neutral-700 leading-snug">
                    PLIP hardware: Intelligent Hives electronic hive scale frame, data unit, and IoT sensors.
                  </figcaption>
                </figure>

                <div className="lg:col-span-7 order-1 lg:order-2 p-5 sm:p-8 lg:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-sky-50 border border-sky-200/80 p-2 flex items-center justify-center shrink-0">
                          <img
                            src="/images/partners/intelligenthives.png"
                            alt="Intelligent Hives smart apiary hardware logo"
                            width={300}
                            height={95}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wide text-sky-700 block">
                            Partner 02 · Precision Hardware &amp; Data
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

                    <p className="text-sm sm:text-base lg:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Intelligent Hives</strong> partners with BeeYield on rugged precision beekeeping hardware, powering continuous electronic hive scales, brood temperature and humidity IoT devices, solar-backed LTE-M / NB-IoT connectivity, and weatherproof field enclosures built for remote commercial apiaries.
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
                        <span>IP66 weather-resistant data streaming directly into BeeYield Cloud</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <Button size="lg" asChild className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold">
                      <a href="https://intelligenthives.eu/" target="_blank" rel="noopener noreferrer">
                        Visit Intelligent Hives <ExternalLink className="ml-2 h-4 w-4" />
                      </a>
                    </Button>
                    <Button size="lg" asChild variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl font-bold border-neutral-300 bg-white text-neutral-900">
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
              className="rounded-2xl bg-white border border-amber-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="h-2 w-full bg-amber-500" />
              <div className="grid lg:grid-cols-12 gap-0 items-stretch">
                <div className="lg:col-span-7 p-5 sm:p-8 lg:p-12 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600 shrink-0">
                          <Sprout className="h-7 w-7" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700 block">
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

                    <p className="text-sm sm:text-base lg:text-lg text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Farmers</strong> are at the heart of every BeeYield deployment. Across Kibarani, Kiunduani, and Kibwezi in Makueni County, commercial orchardists and smallholder growers partner with us to host sensor-monitored hives during critical bloom windows, lifting fruit set across mangoes, oranges, citrus, avocados, beans, and vegetables.
                    </p>

                    <ul className="space-y-3 pt-1">
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>Pioneer IoT farm recipients across 18 to 25+ acre mango and citrus holdings</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>9 to 18% observed yield lift on mango and up to 30% better pod fill on beans</span>
                      </li>
                      <li className="flex items-start gap-3 text-sm text-neutral-700 font-medium">
                        <Check className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <span>50+ local farmers and beekeepers trained in sustainable pollination stewardship</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <Button size="lg" asChild className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold rounded-xl">
                      <Link to="/media">
                        Meet Our Farmers <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl font-bold border-neutral-300 bg-white text-neutral-900"
                      onClick={() => {
                        setPartnerForm((prev) => ({ ...prev, partnerType: "Farmer / Orchard" }));
                        document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" });
                      }}
                    >
                      Partner With BeeYield <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <figure className="lg:col-span-5 flex flex-col bg-neutral-100 border-t lg:border-t-0 lg:border-l border-neutral-200/80">
                  <div className="flex-1 min-h-[240px] sm:min-h-[280px] overflow-hidden">
                    <img
                      src="/images/pollination/mango-orchard-pink-panicles.png"
                      alt="Partner farmer mango orchard in full pink panicle bloom in Makueni County, Kenya"
                      width={461}
                      height={1024}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="bg-[#F9F7F2] border-t border-neutral-200 px-4 py-3 text-sm text-neutral-700 leading-snug">
                    Partner mango and citrus orchards in Makueni County supported by monitored BeeYield hives.
                  </figcaption>
                </figure>
              </div>
            </motion.article>
          </div>
        </div>
      </section>

      {/* Ecosystem Architecture Comparison & Scientific Citations */}
      <section id="ecosystem-comparison" className="py-14 sm:py-20 bg-[#F9F7F2] border-b border-neutral-200/80">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-10">
          <ComparisonTable
            id="pollination-stack-comparison"
            caption="Apisense In-Hive Monitoring vs. PLIP In-Land Sensing vs. BeeYield Cloud"
            subtext="How our three technology layers work together to protect colonies, verify flower-level pollination, and deliver plain-language action alerts for East African farms."
            columns={[
              "Capability",
              "Apisense In-Hive Monitoring",
              "PLIP In-Land Sensing",
              "BeeYield Cloud",
            ]}
            rows={[
              {
                feature: "Primary Focus",
                values: [
                  "Biological colony health and early disease risk inside the brood nest.",
                  "Field-level foraging activity, hive weight flow, and bloom microclimate.",
                  "Unified grower dashboard, Ceba AI guidance, and HoneyTrace batch records.",
                ],
              },
              {
                feature: "Key Signals Measured",
                values: [
                  "VOCs, brood temperature, humidity, bioacoustics, and colony movement.",
                  "Under-hive load-cell weight (0.1 kg), outdoor acoustics, GPS, and solar battery status.",
                  "Aggregated sensor streams, BeeVision photos, BeeSound checks, and weather windows.",
                ],
              },
              {
                feature: "Field Deployment Role",
                values: [
                  "20 VitalSensor units operating inside Kenyan Langstroth hives.",
                  "Orchard-edge PLIP scales and LTE-M / NB-IoT gateways across bloom blocks.",
                  "Turns multi-source telemetry into alerts, frames-per-acre reports, and harvest logs.",
                ],
              },
              {
                feature: "Actionable Output",
                values: [
                  "Flags Foulbrood, Nosema, and Varroa risk patterns before visible collapse.",
                  "Shows live nectar flow, robbing drops, theft movement, and coverage gaps.",
                  "Plain English or Kiswahili inspection steps for farmers and apiary teams.",
                ],
              },
              {
                feature: "Connectivity & Power",
                values: [
                  "Pairs with solar LTE gateways with offline buffering for remote apiaries.",
                  "Built-in LTE Cat-M1 / NB-IoT modem with MPPT solar charging (up to 5 months autonomy).",
                  "Cloud web and mobile access synced across partner orchards and researchers.",
                ],
              },
            ]}
          />

          <ExpertQuoteBlock
            quote="Over three-quarters of the world's leading food crops depend at least in part on animal pollination for yield and quality, making active monitoring of managed honey bees essential to farm resilience."
            author="FAO Global Action on Pollination Services"
            role="International Agricultural Reference"
            organization="Food and Agriculture Organization of the United Nations"
            sourceUrl="https://www.fao.org/pollination/en/"
            sourceLabel="fao.org/pollination"
          />

          <AuthoritativeSourcesStrip
            id="partners-scientific-references"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.USDA_ARS,
            ]}
          />
        </div>
      </section>

      {/* Be a Partner: CTA & Partnership Application Form */}
      <section id="be-a-partner" className="py-16 sm:py-24 bg-white border-b border-neutral-200/80 relative overflow-hidden">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl relative z-10">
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
                    desc: "Field-validate in-hive IoT devices, acoustic models, scales, and off-grid gateways across live East African apiaries.",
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
              <Card className={FORM_CARD_CLASS}>
                <CardContent className="p-5 sm:p-8 lg:p-10">
                  {partnerSubmitted ? (
                    <FormSuccessState
                      title="Partnership Inquiry Sent"
                      description="Thank you for reaching out to partner with BeeYield. Our team will review your details and get back to you promptly."
                      actionLabel="Submit Another Inquiry"
                      onReset={() => setPartnerSubmitted(false)}
                    />
                  ) : (
                    <form onSubmit={handlePartnerSubmit} className="space-y-5">
                      <div>
                        <h3 className="text-2xl font-bold text-neutral-900 mb-1">Apply to Be a Partner</h3>
                        <p className="text-sm text-neutral-600">
                          Tell us about your organization or farm and how you&apos;d like to collaborate.
                        </p>
                      </div>

                      {/* Partner Type Selector */}
                      <div className="space-y-2">
                        <Label className={FORM_LABEL_CLASS}>
                          Partnership Track *
                        </Label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {PARTNER_TYPES.map((type) => {
                            const selected = partnerForm.partnerType === type;
                            return (
                              <button
                                key={type}
                                type="button"
                                onClick={() => setPartnerForm((prev) => ({ ...prev, partnerType: type }))}
                                className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border text-left transition-all ${
                                  selected
                                    ? "bg-beeyield-green text-white border-beeyield-green shadow-sm"
                                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-beeyield-green/50"
                                }`}
                              >
                                {type}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerFirstName" className={FORM_LABEL_CLASS}>First Name *</Label>
                          <Input
                            id="partnerFirstName"
                            placeholder="Jane"
                            value={partnerForm.firstName}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, firstName: e.target.value }))}
                            required
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerLastName" className={FORM_LABEL_CLASS}>Last Name *</Label>
                          <Input
                            id="partnerLastName"
                            placeholder="Wanjiku"
                            value={partnerForm.lastName}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, lastName: e.target.value }))}
                            required
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerOrg" className={FORM_LABEL_CLASS}>Organization / Farm Name *</Label>
                          <Input
                            id="partnerOrg"
                            placeholder="Company, Orchard, or Institution"
                            value={partnerForm.organization}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, organization: e.target.value }))}
                            required
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerCountry" className={FORM_LABEL_CLASS}>Country / Region *</Label>
                          <Input
                            id="partnerCountry"
                            placeholder="Kenya"
                            value={partnerForm.country}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, country: e.target.value }))}
                            required
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerEmail" className={FORM_LABEL_CLASS}>Email *</Label>
                          <Input
                            id="partnerEmail"
                            type="email"
                            placeholder="you@organization.com"
                            value={partnerForm.email}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, email: e.target.value }))}
                            required
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="partnerPhone" className={FORM_LABEL_CLASS}>Phone (optional)</Label>
                          <Input
                            id="partnerPhone"
                            type="tel"
                            placeholder="+254 700 000 000"
                            value={partnerForm.phone}
                            onChange={(e) => setPartnerForm((prev) => ({ ...prev, phone: e.target.value }))}
                            className={FORM_INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="partnerMessage" className={FORM_LABEL_CLASS}>How would you like to partner? *</Label>
                        <Textarea
                          id="partnerMessage"
                          placeholder="Share your hardware, acreage, research goals, or collaboration idea..."
                          value={partnerForm.message}
                          onChange={(e) => setPartnerForm((prev) => ({ ...prev, message: e.target.value }))}
                          required
                          className={FORM_TEXTAREA_CLASS}
                        />
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={partnerSubmitting}
                        className={`${FORM_SUBMIT_BUTTON_CLASS} h-12`}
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
            BeeYield is addressing the pollinator crisis in Africa, where Kenyan beekeepers lose an average of 27.2% of managed colonies in a single active season (icipe, 2023/24) and 21.3% across Sub-Saharan Africa (PLOS ONE), while 75%+ of leading food crops depend on pollination.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center px-2 sm:px-4">
            <Button size="lg" asChild className="h-12 w-full sm:w-auto sm:min-w-[220px] shadow-xl">
              <a href="#support-african-farmers">Support Pollinator Restoration</a>
            </Button>
            <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[220px] bg-white border-neutral-300 text-neutral-900" asChild>
              <Link to="/impact">Explore 2020–2026 Impact Report</Link>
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
        wrapperClassName="h-[55vh] sm:h-[70vh] w-full rounded-none border-y border-neutral-200 bg-neutral-100 shadow-none"
        iframeClassName="opacity-100"
      />

      {/* Continental Bee Emergency & Food Security Section */}
      <section id="african-pollinator-crisis" className="py-16 sm:py-24 bg-gradient-to-b from-[#F5FAF5] via-[#EDF6EC] to-[#E5F2E4] text-neutral-900 border-y border-emerald-100/90 relative overflow-hidden" aria-label="African Bee Decline and Ecological Emergency">
        <div className="container mx-auto px-4 sm:px-6 relative z-10">
          <div className="grid lg:grid-cols-2 gap-10 lg:gap-12 items-center max-w-6xl mx-auto">
            <div className="order-2 lg:order-1">
              <Card className="bg-white/95 border-stone-200/90 shadow-sm overflow-hidden rounded-3xl">
                <CardContent className="p-5 sm:p-8">
                  <div className="flex items-center gap-2 mb-4">
                    <AlertTriangle className="h-5 w-5 text-amber-600" />
                    <span className="text-xs font-bold text-amber-900 uppercase tracking-wider bg-amber-100/90 px-3 py-1 rounded-full border border-amber-300">Ecological &amp; Agricultural Emergency</span>
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-bold mb-4 text-neutral-900">The African Bee Decline</h3>
                  <p className="text-neutral-600 leading-relaxed mb-6 text-sm sm:text-base font-medium">
                    The decline of African bees has shifted from a quiet environmental concern into a severe ecological and agricultural emergency across the continent. Recent data indicates an average managed honey bee colony loss rate of <strong className="text-neutral-900 font-bold">21.3%</strong> across Sub-Saharan Africa, with some regions like Kenya and Uganda experiencing devastating seasonal losses as high as <strong className="text-amber-700 font-bold">42% to 45%</strong>.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200">
                      <p className="text-2xl sm:text-3xl font-bold text-neutral-900">21.3%</p>
                      <p className="text-xs text-neutral-600 leading-snug font-medium">Average Sub-Saharan managed colony loss</p>
                    </div>
                    <div className="bg-amber-50/80 p-4 rounded-2xl border border-amber-200">
                      <p className="text-2xl sm:text-3xl font-bold text-amber-700">42% to 45%</p>
                      <p className="text-xs text-neutral-600 leading-snug font-medium">Peak seasonal loss in Kenya &amp; Uganda</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="order-1 lg:order-2">
              <h2 className="text-3xl lg:text-5xl font-bold mb-6 text-neutral-900 tracking-tight leading-tight">The Pollinator Crisis: <br /><span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-emerald-700 to-teal-800">Continental Food Security at Risk</span></h2>
              <p className="text-neutral-600 leading-relaxed mb-4 text-sm sm:text-base font-medium">
                Because approximately <strong className="text-emerald-800 font-bold">40% of insect pollinators in Africa are currently at risk</strong>, this decline directly threatens biodiversity, ecosystem stability, and the food security of millions of people who depend on insect-pollinated crops.
              </p>
              <p className="text-neutral-600 leading-relaxed mb-8 text-sm sm:text-base font-medium">
                With over 75% of leading food crops relying on insect pollination, protecting African bees directly supports agricultural stability, commercial yields, and rural economic survival.
              </p>
              <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[240px] gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs" asChild>
                <Link to="/about">Read Our Story on Protecting African Bees <ArrowRight className="h-4 w-4" /></Link>
              </Button>
            </div>
          </div>
        </div>
      </section>


      {/* Case Studies */}
      <section className="py-16 sm:py-24 bg-muted/30">
        <div className="container mx-auto px-4 sm:px-6">
          <h2 className="text-3xl sm:text-4xl font-bold text-center mb-4 text-foreground">Our Work in Makueni County</h2>
          <div className="w-20 h-1 bg-primary mx-auto rounded-full mb-12 sm:mb-16" />
          <div className="space-y-12 sm:space-y-16 max-w-6xl mx-auto">
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div>
                <Badge className="mb-4 bg-green-100 text-[#1B9157] border-green-200"><MapPin className="h-3 w-3 mr-1" /> MAKUENI COUNTY</Badge>
                <h3 className="text-2xl sm:text-3xl font-bold mb-4 text-foreground">Improving Mango Pollination</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">In partnership with local mango growers in Makueni County, BeeYield is deploying hive sensors to track colony conditions during flowering.</p>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-center gap-2 text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> 9 to 18% increase in mango yields observed</li>
                  <li className="flex items-center gap-2 text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> Training 50+ local beekeepers</li>
                </ul>
              </div>
              <figure className="rounded-2xl overflow-hidden shadow-md border border-neutral-200 bg-white">
                <div className="bg-neutral-100 overflow-hidden">
                  <img src="/images/pollination/hive-comb-inspection-7.png" alt="In-hive sensor beside active brood comb undergoing disease screening in Makueni mango orchard apiary" width={461} height={1024} loading="lazy" decoding="async" className="w-full h-[260px] sm:h-[300px] object-cover" />
                </div>
                <figcaption className="px-4 py-3 bg-[#F9F7F2] border-t border-neutral-200 text-sm text-neutral-700">
                  Brood frame inspection and sensor monitoring inside a partner mango orchard apiary in Makueni County.
                </figcaption>
              </figure>
            </div>
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <figure className="order-2 lg:order-1 rounded-2xl overflow-hidden shadow-md border border-neutral-200 bg-white">
                <div className="bg-neutral-100 overflow-hidden">
                  <img src="/images/pollination/hive-scale-loadcell.png" alt="Electronic load cell hive scale mounted under hive floor in Makueni County vegetable farm" width={1024} height={461} loading="lazy" decoding="async" className="w-full h-[260px] sm:h-[300px] object-cover" />
                </div>
                <figcaption className="px-4 py-3 bg-[#F9F7F2] border-t border-neutral-200 text-sm text-neutral-700">
                  Under-hive electronic load cell scale tracking nectar flow and colony weight on a smallholder vegetable plot.
                </figcaption>
              </figure>
              <div className="order-1 lg:order-2">
                <Badge className="mb-4 bg-blue-100 text-blue-700 border-blue-200"><MapPin className="h-3 w-3 mr-1" /> MAKUENI COUNTY</Badge>
                <h3 className="text-2xl sm:text-3xl font-bold mb-4 text-foreground">Improved Vegetable Production</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">Working with smallholder farmers in Makueni County, we're transforming bean and tomato production through precision pollination.</p>
                <figure className="border-l-4 border-primary pl-4 text-muted-foreground space-y-1.5">
                  <blockquote cite="https://www.beeyield.com/partners">
                    <p>&ldquo;With BeeYield&apos;s technology, we&apos;ve seen 30% better pod development in our bean crops and more uniform tomato sizes.&rdquo;</p>
                  </blockquote>
                  <figcaption className="text-xs font-semibold text-neutral-600">
                    <cite className="not-italic font-bold text-neutral-900">Makueni Partner Grower</cite> (Smallholder Vegetable Trial)
                  </figcaption>
                </figure>
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div>
                <Badge className="mb-4 bg-amber-50 text-amber-800 border-amber-200"><MapPin className="h-3 w-3 mr-1" /> MAKUENI COUNTY</Badge>
                <h3 className="text-2xl sm:text-3xl font-bold mb-4 text-foreground">Sisal &amp; Honey Production</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">BeeYield is pioneering dual-benefit pollination models in sisal plantations, creating additional income streams for local beekeepers and farmers.</p>
                <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] gap-2 bg-white border-neutral-300" asChild>
                  <Link to="/impact">Learn About Our Impact <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              </div>
              <figure className="rounded-2xl overflow-hidden shadow-md border border-neutral-200 bg-white">
                <div className="bg-neutral-100 overflow-hidden">
                  <img src="/images/pollination/gateway-solar-node.png" alt="Solar-powered LTE IoT gateway mounted on a Langstroth hive in a Makueni sisal plantation apiary" width={461} height={1024} loading="lazy" decoding="async" className="w-full h-[260px] sm:h-[300px] object-cover" />
                </div>
                <figcaption className="px-4 py-3 bg-[#F9F7F2] border-t border-neutral-200 text-sm text-neutral-700">
                  Solar-powered cellular IoT gateway streaming hive telemetry from a sisal plantation apiary.
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* Pollinator & Habitat Sponsorship Section */}
      <section id="support-african-farmers" className="py-24 bg-primary relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/hexellence.png')] opacity-10"></div>
        <div className="container mx-auto px-4 relative z-10">
          <div className="text-center mb-12">
            <Heart className="h-12 w-12 mx-auto mb-4 text-primary-foreground/80" />
            <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-primary-foreground">Back Pollinator Habitat &amp; Smart Hives in Makueni</h2>
            <p className="text-lg sm:text-xl text-primary-foreground/85 max-w-2xl mx-auto">
              Two transparent ways individuals, NGOs, and corporate ESG teams can strengthen African honey bees and local food security.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            <Card className="border-none shadow-2xl">
              <CardContent className="p-6 sm:p-8 flex flex-col justify-between h-full">
                <div>
                  <Badge className="mb-4 bg-emerald-50 text-emerald-800 border-emerald-200 font-bold">Habitat Restoration</Badge>
                  <h3 className="text-2xl font-bold mb-2 text-foreground">Project Panda Miti Seedlings</h3>
                  <p className="text-sm text-muted-foreground mb-5 leading-relaxed">
                    Sponsor drought-hardy bee-forage trees (KES 250 nursery &amp; care benchmark) propagated by local youth and women nurseries in Kibwezi.
                  </p>
                  <ul className="space-y-3 mb-8">
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> 2,500+ native trees planted toward 45,000 goal</li>
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> Up to 6 °C apiary canopy cooling &amp; year-round forage</li>
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> Direct nursery updates &amp; annual ESG reporting</li>
                  </ul>
                </div>
                <Button size="lg" className="h-12 w-full" asChild>
                  <Link to="/panda-miti#support">Sponsor Seedlings <ArrowRight className="ml-2 h-4 w-4" /></Link>
                </Button>
              </CardContent>
            </Card>
            <Card className="border-2 border-primary shadow-2xl relative">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2"><Badge className="bg-primary text-primary-foreground">Institutional &amp; ESG</Badge></div>
              <CardContent className="p-6 sm:p-8 pt-10 flex flex-col justify-between h-full">
                <div>
                  <Badge className="mb-4 bg-amber-50 text-amber-800 border-amber-200 font-bold">Co-Funded Deployment</Badge>
                  <h3 className="text-2xl font-bold mb-2 text-foreground">Co-Sponsor Smart Hives &amp; Training</h3>
                  <p className="text-sm text-muted-foreground mb-5 leading-relaxed">
                    Partner with BeeYield to fund Apisense VitalSensors, PLIP scales, and smallholder beekeeper training across Makueni partner farms.
                  </p>
                  <ul className="space-y-3 mb-8">
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> 21 live IoT units &amp; 140+ active managed hives</li>
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> 50+ local farmers &amp; beekeepers trained in IPM</li>
                    <li className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4 text-primary shrink-0" /> Auditable 2020–2026 Impact &amp; 8 UN SDG metrics</li>
                  </ul>
                </div>
                <Button
                  type="button"
                  size="lg"
                  className="h-12 w-full"
                  onClick={() => {
                    setPartnerForm((prev) => ({ ...prev, partnerType: "Investor / ESG" }));
                    document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Apply as ESG / Grant Partner <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

            
      {/* Bottom Partner CTA */}
      <section className="py-16 sm:py-20 bg-background border-t border-neutral-100">
        <div className="container mx-auto px-4 sm:px-6 max-w-3xl text-center space-y-5">
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground">Ready to Build With BeeYield?</h2>
          <p className="text-muted-foreground text-base sm:text-lg">
            Join Apisense, Intelligent Hives, and East African farmers in protecting colonies and scaling precision pollination.
          </p>
          <Button
            size="lg"
            className="h-12 w-full sm:w-auto sm:min-w-[200px] rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold shadow-md shadow-beeyield-green/20"
            onClick={() => document.getElementById("be-a-partner")?.scrollIntoView({ behavior: "smooth" })}
          >
            <Handshake className="h-4 w-4 mr-2" /> Be a Partner <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </section>
      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default PollinationSolutions;
