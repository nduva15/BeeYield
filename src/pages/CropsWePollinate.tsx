import { useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import {
  Quote, ArrowRight,
  Globe, Flower2, MapPin, Mail,
  Camera
} from "lucide-react";
import { Link } from "react-router-dom";
import { ComposableMap, Geographies, Geography, Marker } from "react-simple-maps";
import { dashboardPollinationCropDetails, type PollinationCropDetail } from "@/data/beePollinationData";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO from "@/components/SEO";
import { BiologicalIntelligenceSection } from "@/components/beeyield/BiologicalIntelligenceSection";


const FAQS = [
  {
    question: "How many beehives per acre do mangoes need in Kenya?",
    answer: "Mango orchards (such as Apple and Ngowe varieties) typically need 1 to 2 strong beehives per acre placed just as 10–15% of panicles open to maximize fruit set.",
  },
  {
    question: "Which Kenyan crops benefit most from honey bee pollination?",
    answer: "Avocados (2–4 hives/acre), sunflowers (1.5–3 hives/acre), macadamia and citrus (2–3 hives/acre), watermelon and beans (1.5–2.5 hives/acre), and mangoes (1–2 hives/acre) all show major fruit-set and weight gains with strong managed colonies.",
  },
  {
    question: "When should hives arrive in my orchard?",
    answer: "Deliver hives at 10–20% crop bloom. Bringing them too early locks bees onto competing weeds; bringing them too late misses peak king-bloom flowers.",
  },
];

const CropsWePollinate = () => {
  const pollinationCrops = dashboardPollinationCropDetails;

  useEffect(() => {
    if (window.location.hash) {
      const id = window.location.hash.replace("#", "");
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      }, 150);
    }
  }, []);

  // Accurate world map TopoJSON from world-atlas
  const geoUrl = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0">
      <SEO
        title="Crops We Pollinate — Hives Per Acre Guide"
        description="Simple hives-per-acre pollination plans for mango, avocado, citrus, oranges, sunflower, beans, and vegetables in Kenya—backed by strong bees and live sensors."
        keywords="crops we pollinate Kenya, mango pollination hives per acre, avocado pollination Kenya, sunflower pollination, citrus pollination, frames per acre model, BeeYield"
        url="/crops-we-pollinate"
        image="/images/pollination/mango-panicles-close-bloom.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Pollination Services", path: "/pollination-services" },
          { name: "Crops We Pollinate", path: "/crops-we-pollinate" },
        ]}
        faqs={FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Service",
          "name": "BeeYield Commercial Crop Pollination Services",
          "description": "Custom frames-per-acre pollination plans and sensor-tracked colony placement for mangoes, avocados, citrus, sunflowers, beans, and vegetables in Kenya.",
          "provider": {
            "@type": "Organization",
            "name": "BeeYield",
            "url": "https://www.beeyield.com"
          },
          "areaServed": ["Kenya", "East Africa"]
        }}
      />

      {/* Hero Section */}
      <section className="relative overflow-hidden py-20 md:py-32 border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Pollination Services", path: "/pollination-services" },
              { name: "Crops We Pollinate", path: "/crops-we-pollinate" },
            ]}
            className="mb-4"
          />
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-16 items-center">
            <div className="space-y-8">
              <Badge className="bg-green-100 text-[#1B9157] border-green-200 rounded-full px-4 py-1.5 text-sm font-bold">
                Precision Agriculture • Active Field Deployments
              </Badge>
              <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900">
                Get Data-Driven <br />
                <span className="text-[#1B9157]">Crop Pollination</span>
              </h1>
              <p data-aeo-summary="true" className="max-w-xl text-lg md:text-xl text-neutral-600 font-normal leading-relaxed">
                Different crops need different numbers of bees at the exact right week of bloom. We calculate your frames per acre, bring strong colonies on time, and prove the bees worked your flowers.
              </p>
              {/* Timothy Nduva Executive Crop Quote */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white/95 border border-[#1B9157]/30 shadow-lg backdrop-blur-sm max-w-xl">
                <div className="flex items-start gap-3">
                  <Quote className="w-5 h-5 text-[#1B9157] shrink-0 mt-0.5 fill-[#1B9157]/20" />
                  <div>
                    <p className="text-base sm:text-lg font-bold text-neutral-900 italic tracking-tight leading-snug">
                      “Many plants are dependent on pollination from a pollinator.”
                    </p>
                    <div className="flex items-center gap-2 mt-2.5 pt-2 border-t border-neutral-100">
                      <img src={TIMOTHY_PHOTO} alt="Timothy Nduva" className="w-7 h-7 rounded-full object-cover border border-[#1B9157]/50 shadow-xs" />
                      <span className="text-xs font-bold text-neutral-900">Timothy Nduva</span>
                      <span className="text-[11px] text-neutral-500 font-medium">• Founder & CEO, BeeYield</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3.5">
                <Button size="lg" className="shadow-xl shadow-beeyield-green/25" asChild>
                  <Link to="/contact">Get a Free Consultation</Link>
                </Button>
                <Button size="lg" variant="outline" className="border-neutral-200 text-neutral-900 hover:bg-[#F9F7F2]" asChild>
                  <Link to="/media">Explore Crops</Link>
                </Button>
              </div>
            </div>

            <div className="relative hidden lg:block">
              {/* Decorative grid of authentic latest field photos */}
              <div className="absolute -right-4 -top-4 h-32 w-32 rounded-2xl bg-[#1B9157] blur-3xl animate-pulse" />
              <div className="absolute -bottom-8 -left-8 h-40 w-40 rounded-full bg-[#F4D03F] blur-3xl animate-pulse delay-1000" />
              <div className="grid grid-cols-2 gap-4">
                <div className="relative group overflow-hidden rounded-3xl shadow-2xl border-4 border-[#F4D03F]/100">
                  <img
                    src="/images/pollination/mango-panicles-close-bloom.png"
                    alt="Mango Panicles in Bloom"
                    className="h-48 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white">
                    🥭 Mango Bloom Panicles
                  </span>
                </div>

                <div className="relative group overflow-hidden rounded-3xl shadow-2xl border-4 border-[#F4D03F]/100 mt-8">
                  <img
                    src="/images/pollination/mango-orchard-pink-panicles.png"
                    alt="Flowering Mango Orchard in Peak Anthesis"
                    className="h-48 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white">
                    🥭 Flowering Mango Orchard
                  </span>
                </div>

                <div className="relative group overflow-hidden rounded-3xl shadow-2xl border-4 border-[#F4D03F]/100 -mt-4">
                  <img
                    src="/images/pollination/mango-flowering-branch.jpg"
                    alt="Mango Floral Anthesis and Panicles"
                    className="h-48 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white">
                    🥭 Mango Floral Anthesis
                  </span>
                </div>

                <div className="relative group overflow-hidden rounded-3xl shadow-2xl border-4 border-[#F4D03F]/100 mt-4">
                  <img
                    src="/images/pollination/mango-tree-full-blossom.png"
                    alt="Mature Mango Tree Canopy in Full Bloom"
                    className="h-48 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white">
                    🥭 Full Bloom Canopy
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>




      {/* AEO Crop Pollination Stocking Rate Table */}
      <section className="py-20 bg-[#F9F7F2] border-b border-neutral-200/60" aria-labelledby="aeo-stocking-rates">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 md:p-10 shadow-sm">
            <h2 id="aeo-stocking-rates" className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-4">
              How many beehives per acre do Kenyan crops need?
            </h2>
            <p data-aeo-summary="true" className="text-neutral-700 leading-relaxed text-base md:text-lg mb-8">
              Most bee-dependent Kenyan crops need 1 to 4 strong beehives per acre, timed to 10–20% bloom for peak foraging. Mangoes, avocados, citrus, and vegetables generally require 2 to 4 hives per acre, while sunflowers need 1.5 to 3 and beans perform well with 1 to 2 strong colonies.
            </p>
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-emerald-50/70 border-b border-neutral-200 text-neutral-900">
                    <th scope="col" className="py-3.5 px-4 font-bold">Crop</th>
                    <th scope="col" className="py-3.5 px-4 font-bold">Hives / Acre</th>
                    <th scope="col" className="py-3.5 px-4 font-bold">Primary Bloom Window</th>
                    <th scope="col" className="py-3.5 px-4 font-bold">Observed Benefit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/80 text-neutral-700">
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Mango</th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">2 – 4 Hives / Acre</td>
                    <td className="py-3.5 px-4">Place at 10–15% open panicles</td>
                    <td className="py-3.5 px-4">Up to 38% higher fruit set, stronger retention, and more uniform export sizing.</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Avocado</th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">2 – 4 Hives / Acre</td>
                    <td className="py-3.5 px-4">Daily male/female flower openings during peak bloom</td>
                    <td className="py-3.5 px-4">Higher fruit set per tree, fewer seedless “cukes,” and market-standard fruit sizes.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Citrus / Oranges</th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">2 – 4 Hives / Acre</td>
                    <td className="py-3.5 px-4">Peak blossom opening across orchard rows</td>
                    <td className="py-3.5 px-4">Larger fruit diameter, consistent rind quality, and improved sweetness (Brix) and juice content.</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Sunflower</th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">1.5 – 3 Hives / Acre</td>
                    <td className="py-3.5 px-4">Early head opening (10–20% bloom)</td>
                    <td className="py-3.5 px-4">Maximizes cross-row seed fill; adequate pollination can double oil yield per acre.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Beans &amp; Vegetables</th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">1 – 2 (Beans) · 2 – 4 (Vegetables)</td>
                    <td className="py-3.5 px-4">Active flowering through pod/fruit set</td>
                    <td className="py-3.5 px-4">Stronger pod fill, uniform market-grade shape, and higher seed quality.</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
              <Link
                to="/precision-pollination"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 font-semibold text-beeyield-green hover:bg-emerald-100 transition-colors"
              >
                Explore Precision Pollination <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/pollination-request"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
              >
                Request Pollination <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/blogs/mango-tree-pollination-blooms-to-fruit"
                className="inline-flex items-center gap-1.5 text-neutral-700 hover:text-beeyield-green font-medium underline underline-offset-4 px-2 py-1"
              >
                Mango Pollination Guide
              </Link>
              <Link
                to="/blogs/from-flowers-to-fruit-maximizing-berry-yields-with-beeyield"
                className="inline-flex items-center gap-1.5 text-neutral-700 hover:text-beeyield-green font-medium underline underline-offset-4 px-2 py-1"
              >
                Flowers to Fruit Guide
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Expert Section */}
      <section className="py-20 bg-secondary/30">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-3xl font-bold md:text-4xl mb-4">Work With the Pollination Experts</h2>
          <div className="w-24 h-1 bg-primary mx-auto mb-8 rounded-full" />
          <p className="max-w-3xl mx-auto text-lg text-muted-foreground mb-12">
            BeeYield is comprised of leading experts in the field of pollination. Bee biologists and researchers, data-science experts, electrical engineers, leading agronomists, and veteran beekeepers make up our team, and all are committed to creating improved pollination outcomes for our customers.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 max-w-4xl mx-auto">
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">105+</p>
                <p className="text-muted-foreground font-medium">Acres Pollinated & Counting</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">1</p>
                <p className="text-muted-foreground font-medium">Country</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">1</p>
                <p className="text-muted-foreground font-medium">County (Makueni & Counting)</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">9+</p>
                <p className="text-muted-foreground font-medium">Crops & Counting</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* World Map Section */}
      <section className="py-20 bg-background">
        <div className="container mx-auto px-4">
          <div className="text-center mb-12">
            <Badge variant="outline" className="rounded-full px-4 py-1.5 mb-4">
              <Globe className="w-4 h-4 mr-2" />
              Global Presence
            </Badge>
            <h2 className="text-3xl font-bold md:text-4xl mb-4">Where We Operate</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              BeeYield is expanding its precision pollination services across Africa, starting with our home base in Kenya.
            </p>
          </div>

          <div className="relative max-w-6xl mx-auto">
            <div className="relative bg-secondary/20 rounded-3xl p-4 md:p-8 overflow-hidden">
              {/* Accurate World Map */}
              <div className="w-full">
                <ComposableMap projection="geoNaturalEarth1" className="w-full">
                  <Geographies geography={geoUrl}>
                    {({ geographies }) =>
                      geographies.map((geo) => (
                        <Geography
                          key={geo.rsmKey}
                          geography={geo}
                          className="fill-muted stroke-border hover:fill-secondary/60 transition-colors outline-none"
                          style={{ strokeWidth: 0.5 }}
                        />
                      ))
                    }
                  </Geographies>

                  {/* Kenya marker (Nairobi) */}
                  <Marker coordinates={[36.8219, -1.2921]}>
                    <g className=" opacity-75">
                      <circle r={8} fill="hsl(var(--primary-foreground))" />
                    </g>
                    <circle r={6} fill="hsl(var(--primary-foreground))" />
                    <circle r={3} fill="hsl(var(--primary))" />
                    <text y={-12} className="text-[11px]" fill="hsl(var(--foreground))" fontWeight={700}>
                      Kenya
                    </text>
                  </Marker>
                </ComposableMap>
              </div>

              {/* Legend */}
              <div className="absolute bottom-4 left-4 bg-card/95 backdrop-blur-sm rounded-xl p-4 shadow-lg border">
                <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-primary" />
                  Active Regions
                </p>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded-full bg-primary animate-pulse" />
                    <span className="text-sm text-muted-foreground">Kenya (Headquarters)</span>
                  </div>
                </div>
              </div>

              {/* Stats overlay */}
              <div className="absolute top-4 right-4 bg-card/95 backdrop-blur-sm rounded-xl p-4 shadow-lg border">
                <p className="text-xs text-muted-foreground mb-1">Operating in</p>
                <p className="text-2xl font-bold text-primary">1 Country</p>
                <p className="text-xs text-muted-foreground mt-1">East Africa</p>
              </div>
            </div>
          </div>
        </div>
      </section>



      {/* Crops Grid */}
      <section id="crops" className="py-20 bg-secondary/10">
        <div className="container mx-auto px-4">
          {/* Crop Navigation Pills */}
          <div className="flex flex-wrap justify-center gap-2.5 mb-12">
            {pollinationCrops.map((c: PollinationCropDetail, i: number) => (
              <button
                key={i}
                type="button"
                onClick={() => document.getElementById(`crop-card-${i}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="inline-flex items-center min-h-[36px] px-4 py-1.5 text-sm font-semibold rounded-full border border-neutral-200 bg-white text-neutral-800 hover:bg-beeyield-green hover:text-white hover:border-beeyield-green transition-all cursor-pointer"
              >
                {c.cropName}
              </button>
            ))}
          </div>

          {/* Crops Cards */}
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {pollinationCrops.map((crop: PollinationCropDetail, index: number) => {
              const isSpotlightCrop = !!(crop.galleryImages && crop.galleryImages.length > 0);
              const cropLower = crop.cropName.toLowerCase();
              const targetHash = ["mangoes", "oranges", "citrus", "maize", "vegetables", "beans", "sunflowers", "avocados"].find(c => cropLower.includes(c)) || "latest-pollination";

              return (
                <Card id={`crop-card-${index}`} key={index} className="scroll-mt-24 overflow-hidden border-none shadow-lg hover:shadow-2xl transition-all group bg-[#FFF9F0] flex flex-col justify-between">
                  <div className="relative h-64 overflow-hidden">
                    <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-1.5">
                      <Badge className="bg-[#1B9157] text-white backdrop-blur-md border-none px-3 py-1 font-bold">
                        {crop.beeDependence}
                      </Badge>
                      {isSpotlightCrop && (
                        <Badge className="bg-amber-500/95 text-white backdrop-blur-md border-none px-2.5 py-0.5 text-xs font-bold shadow">
                          ⭐ Authentic Dispatch
                        </Badge>
                      )}
                    </div>
                    <img
                      src={crop.image}
                      alt={crop.cropName}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A2612]/90 via-[#0A2612]/25 to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 space-y-1">
                      <h3 className="text-[2.2rem] font-bold text-white leading-none tracking-tighter drop-shadow-md">{crop.cropName}</h3>
                      <p className="text-xs text-white/80 line-clamp-1">{crop.beeyieldAdvantage}</p>
                    </div>
                  </div>

                  {/* Micro Plantation Gallery for Spotlight Crops */}
                  {crop.galleryImages && crop.galleryImages.length > 0 && (
                    <div className="p-4 bg-amber-50/70 border-t border-amber-100/80">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-bold text-neutral-800 flex items-center gap-1">
                          <Camera className="w-3 h-3 text-[#1B9157]" /> Plantation Photos
                        </span>
                        <span className="text-xs font-bold text-amber-800 bg-amber-200/60 px-2 py-0.5 rounded-full">
                          {crop.galleryImages.length} Field Photos
                        </span>
                      </div>
                      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                        {crop.galleryImages.map((img: string, imgIdx: number) => (
                          <Link
                            key={imgIdx}
                            to={`/media#${targetHash}`}
                            className="relative w-16 h-12 rounded-lg overflow-hidden border border-neutral-300 flex-shrink-0 group/mini hover:scale-105 transition-transform shadow-xs"
                          >
                            <img src={img} alt={`${crop.cropName} photo ${imgIdx + 1}`} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/15 group-hover/mini:bg-transparent transition-colors" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="p-4 border-t border-border/40 flex items-center justify-between bg-card/50">
                    <span className="text-xs font-semibold text-neutral-600">
                      {crop.optimalHivesPerAcre}
                    </span>
                    <Link
                      to={`/media#${targetHash}`}
                      className="inline-flex items-center gap-1.5 text-[#1B9157] hover:text-[#157746] text-xs font-bold transition-colors"
                    >
                      View Media Case Study <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Turning Nature into Intelligence — Biological Intelligence story */}
      <BiologicalIntelligenceSection id="crops-biological-intelligence" />

      {/* Missing Crop CTA */}
      <section className="py-20 bg-primary text-primary-foreground relative overflow-hidden">
        {/* Background Pattern */}
        <div className="absolute inset-0 opacity-10">
          <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            <pattern id="hexagons" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M5 0 L10 2.5 L10 7.5 L5 10 L0 7.5 L0 2.5 Z" fill="none" stroke="currentColor" strokeWidth="0.5" />
            </pattern>
            <rect width="100%" height="100%" fill="url(#hexagons)" />
          </svg>
        </div>

        <div className="container mx-auto px-4 text-center relative z-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-foreground/20 mb-6">
            <Flower2 className="w-8 h-8" />
          </div>
          <h2 className="text-3xl font-bold md:text-4xl mb-4">Don't See Your Crop?</h2>
          <p className="max-w-2xl mx-auto text-primary-foreground/80 mb-8">
            If your crop depends on bees, we’d like to hear from you. We can help with hive placement, timing of bee removal, and more efficient, cost-effective pollination.
          </p>
          <Button size="lg" variant="secondary" asChild>
            <a href="mailto:info@beeyield.com">
              <Mail className="h-4 w-4" /> Email Our Customer Success Team
            </a>
          </Button>
        </div>
      </section>


      {/* FAQ Section */}
      <section className="py-20 bg-[#F9F7F2] border-t border-neutral-200/60" aria-labelledby="crops-faq-heading">
        <div className="container mx-auto px-4 max-w-3xl">
          <div className="text-center mb-12">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-5 py-2 font-semibold text-xs uppercase tracking-wider rounded-full">
              FAQ
            </Badge>
            <h2 id="crops-faq-heading" className="text-3xl md:text-4xl font-bold tracking-tight text-neutral-900 mb-3">
              Frequently Asked <span className="text-beeyield-green">Questions</span>
            </h2>
            <p className="text-muted-foreground leading-relaxed">
              Practical answers on hive stocking rates, responsive crops, and bloom delivery timing in Kenya.
            </p>
          </div>
          <Accordion type="single" collapsible className="w-full space-y-3">
            {FAQS.map((faq, index) => (
              <AccordionItem
                key={faq.question}
                value={`faq-${index}`}
                className="border border-neutral-200/80 rounded-2xl px-6 overflow-hidden bg-white shadow-sm"
              >
                <AccordionTrigger className="text-left font-bold text-base text-neutral-900 py-5 hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-neutral-600 leading-relaxed text-sm md:text-base pb-5">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

    </BeeYieldPageShell>
  );
};

export default CropsWePollinate;

