import { useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import {
  Quote, ArrowRight,
  Globe, Flower2, MapPin, Mail,
  Camera
} from "lucide-react";
import { Link } from "react-router-dom";
import { ComposableMap, Geographies, Geography, Marker } from "react-simple-maps";
import { dashboardPollinationCropDetails, type PollinationCropDetail } from "@/data/beePollinationData";
import { CROP_PSEO_PAGES } from "@/data/pseo/cropsPseo";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import { BiologicalIntelligenceSection } from "@/components/beeyield/BiologicalIntelligenceSection";

const LANDSCAPE_POLLINATION_IMAGES = new Set([
  "/images/pollination/citrus-mango-intercrop.jpg",
  "/images/pollination/citrus-mango-orchard-slope.jpg",
  "/images/pollination/maize-dense-tasseling-field.png",
  "/images/pollination/maize-field-panorama-mountain.png",
  "/images/pollination/maize-field-rows-panorama.jpg",
  "/images/pollination/maize-horticulture-field-panoramic.jpg",
  "/images/pollination/maize-pollination-stage.png",
  "/images/pollination/maize-vegetable-intercrop-drip.jpg",
  "/images/pollination/mango-bloom-pollination.jpg",
  "/images/pollination/mango-orange-farm-wide.jpg",
  "/images/pollination/mango-orchard-flowering.jpg",
  "/images/pollination/orange-citrus-orchard.jpg",
  "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg",
]);

function getCropImageDims(src: string): { width: number; height: number } {
  return LANDSCAPE_POLLINATION_IMAGES.has(src)
    ? { width: 1024, height: 461 }
    : { width: 461, height: 1024 };
}


const CROP_NAME_TO_GUIDE_SLUG: Record<string, string> = {
  Mangoes: "mangoes",
  Avocados: "avocados",
  Citrus: "citrus",
  Oranges: "citrus",
  Sunflower: "sunflower",
  Maize: "maize",
  Beans: "beans",
  Tomatoes: "tomatoes",
  Onions: "onions",
  Sisal: "sisal",
  Vegetables: "vegetables",
};

const CROP_NAME_TO_REQUEST_KEY: Record<string, string> = {
  Mangoes: "mango",
  Avocados: "avocado",
  Citrus: "citrus",
  Oranges: "oranges",
  Sunflower: "sunflower",
  Maize: "maize",
  Beans: "beans",
  Vegetables: "vegetables",
};

const PAGE_FAQS = [
  {
    question: "How many beehives per acre do mangoes need in Kenya?",
    answer: "Mango orchards (such as Apple and Ngowe varieties) typically need 1 to 2 strong beehives per acre for standard spacing, scaling to 2 to 4 strong hives per acre in dense commercial blocks, placed as 10 to 15% of panicles open.",
  },
  {
    question: "Which Kenyan crops benefit most from honey bee pollination?",
    answer: "Avocados (2 to 4 hives per acre), sunflowers (1.5 to 3 hives per acre), macadamia and responsive citrus cultivars (2 to 3 hives per acre), watermelon (1.5 to 3 hives per acre), vegetables (1.5 to 2.5, up to 2 to 4 for dense cucurbits), beans (1 to 2 hives per acre), and mangoes (1 to 2 standard; 2 to 4 dense commercial) all benefit from graded managed colonies.",
  },
  {
    question: "When should hives arrive in my orchard?",
    answer: "Deliver hives at 10 to 20% crop bloom. Bringing them too early locks bees onto competing weeds; bringing them too late misses peak king-bloom flowers.",
  },
  {
    question: "How does BeeYield place hives across uneven terrain or large orchards?",
    answer: "Rather than dropping every box at one gate, we distribute graded colonies in wind-sheltered clusters across orchard blocks so far rows receive balanced foraging coverage during morning and afternoon flight windows.",
  },
  {
    question: "Do citrus and orange trees really need managed bees?",
    answer: "It depends on the cultivar. Self-incompatible and cross-pollinated citrus varieties benefit from honey bee foraging with larger fruit diameter, juice content, and sugar Brix; seedless parthenocarpic varieties (such as certain navel or mandarin lines) are managed carefully to avoid unwanted seediness.",
  },
  {
    question: "Can honey bees help beans, vegetables, and sunflowers on smallholder farms?",
    answer: "Yes. Managed colonies improve cross-row pollen transfer on hybrid sunflowers, support uniform pod fill on beans, and increase market-grade shape and seed quality across drip-irrigated vegetable plots.",
  },
  {
    question: "What makes BeeYield's frames-per-acre plan better than guessing a box count?",
    answer: "Two weak colonies do not equal one strong 16-frame Langstroth hive (~30% more foraging force; Farrar, 1937; Delaplane & Mayer, 2000). Grading active frames of bees and brood before delivery and monitoring brood temperature with Apisense sensors delivers verified pollination density matched to each crop.",
  },
  {
    question: "How do farmers book pollination for a crop not listed on this page?",
    answer: "Use the pollination request form at /pollination-request or email info@beeyield.com with your crop variety, acreage, location, and expected bloom date. Our Kibwezi agronomy team will prepare a custom hive density and timing plan.",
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
    <BeeYieldPageShell className="min-h-screen overflow-x-clip bg-background p-0">
      <SEO
        title="Crops We Pollinate: Hives Per Acre Guide"
        description="BeeYield, your partner in pollination: frames-per-acre plans for mango, avocado, citrus, sunflower, beans, and vegetables across Kenya."
        keywords="crops we pollinate Kenya, mango pollination hives per acre, avocado pollination Kenya, sunflower pollination, citrus pollination, frames per acre model, BeeYield"
        url="/crops-we-pollinate"
        modifiedTime="2026-12-21"
        image="/images/pollination/mango-panicles-close-bloom.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Pollination Services", path: "/pollination-services" },
          { name: "Crops We Pollinate", path: "/crops-we-pollinate" },
        ]}
        faqs={PAGE_FAQS}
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
      <section className="relative overflow-hidden py-14 sm:py-20 md:py-32 border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 sm:px-6 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Pollination Services", path: "/pollination-services" },
              { name: "Crops We Pollinate", path: "/crops-we-pollinate" },
            ]}
            className="mb-4"
          />
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-16 items-center">
            <div className="space-y-6 sm:space-y-8 min-w-0">
              <Badge className="bg-green-100 text-[#1B9157] border-green-200 rounded-full px-4 py-1.5 text-xs sm:text-sm font-bold">
                Precision Agriculture • Active Field Deployments
              </Badge>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900">
                Get Data-Driven <br />
                <span className="text-[#1B9157]">Crop Pollination</span>
              </h1>
              <p data-aeo-summary="true" className="max-w-xl text-base sm:text-lg md:text-xl text-neutral-600 font-normal leading-relaxed">
                Different crops need different numbers of bees at the exact right week of bloom. We calculate your frames per acre, bring strong colonies on time, and prove the bees worked your flowers.
              </p>
              {/* Timothy Nduva Executive Crop Quote */}
              <figure className="p-4 sm:p-5 rounded-2xl bg-white/95 border border-[#1B9157]/30 shadow-lg backdrop-blur-sm max-w-xl">
                <div className="flex items-start gap-3">
                  <Quote aria-hidden="true" className="w-5 h-5 text-[#1B9157] shrink-0 mt-0.5 fill-[#1B9157]/20" />
                  <div className="w-full">
                    <blockquote cite="https://www.beeyield.com/crops-we-pollinate">
                      <p className="text-base sm:text-lg font-bold text-neutral-900 italic tracking-tight leading-snug">
                        &ldquo;Many plants are dependent on pollination from a pollinator.&rdquo;
                      </p>
                    </blockquote>
                    <figcaption className="flex items-center gap-2 mt-2.5 pt-2 border-t border-neutral-100">
                      <img src={TIMOTHY_PHOTO} alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield" width={1024} height={768} loading="lazy" decoding="async" className="w-7 h-7 rounded-full object-cover border border-[#1B9157]/50 shadow-xs shrink-0" />
                      <cite className="not-italic text-xs font-bold text-neutral-900">Timothy Nduva</cite>
                      <span className="text-[11px] text-neutral-600 font-medium">&bull; Founder, Chief AI Officer &amp; CEO, BeeYield</span>
                    </figcaption>
                  </div>
                </div>
              </figure>

              <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[200px] shadow-xl shadow-beeyield-green/25" asChild>
                  <Link to="/pollination-request">Book Pollination Plan</Link>
                </Button>
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:bg-[#F9F7F2]"
                  onClick={() => document.getElementById("crops")?.scrollIntoView({ behavior: "smooth" })}
                >
                  Explore Crop Guides
                </Button>
              </div>
            </div>

            <div className="relative hidden lg:block">
              <div className="grid grid-cols-2 gap-4">
                <figure className="overflow-hidden rounded-2xl bg-white shadow-lg border border-amber-200 group">
                  <div className="bg-neutral-100 overflow-hidden">
                    <img
                      src="/images/pollination/mango-panicles-close-bloom.png"
                      alt="Close-up of Apple and Ngowe mango flower panicles opening in Makueni County, Kenya"
                      width={461}
                      height={1024}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className="h-44 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <figcaption className="px-3.5 py-2.5 bg-white border-t border-neutral-100 text-xs font-bold text-neutral-900">
                    Mango Bloom Panicles
                  </figcaption>
                </figure>

                <figure className="overflow-hidden rounded-2xl bg-white shadow-lg border border-amber-200 mt-8 group">
                  <div className="bg-neutral-100 overflow-hidden">
                    <img
                      src="/images/pollination/mango-orchard-pink-panicles.png"
                      alt="Flowering commercial mango orchard in peak anthesis supported by BeeYield hives"
                      width={461}
                      height={1024}
                      loading="lazy"
                      decoding="async"
                      className="h-44 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <figcaption className="px-3.5 py-2.5 bg-white border-t border-neutral-100 text-xs font-bold text-neutral-900">
                    Flowering Mango Orchard
                  </figcaption>
                </figure>

                <figure className="overflow-hidden rounded-2xl bg-white shadow-lg border border-amber-200 -mt-4 group">
                  <div className="bg-neutral-100 overflow-hidden">
                    <img
                      src="/images/pollination/mango-flowering-branch.jpg"
                      alt="Mango branch showing healthy floral anthesis and open florets ready for honey bees"
                      width={461}
                      height={1024}
                      loading="lazy"
                      decoding="async"
                      className="h-44 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <figcaption className="px-3.5 py-2.5 bg-white border-t border-neutral-100 text-xs font-bold text-neutral-900">
                    Mango Floral Anthesis
                  </figcaption>
                </figure>

                <figure className="overflow-hidden rounded-2xl bg-white shadow-lg border border-amber-200 mt-4 group">
                  <div className="bg-neutral-100 overflow-hidden">
                    <img
                      src="/images/pollination/mango-tree-full-blossom.png"
                      alt="Mature mango tree canopy in full bloom across a Kibwezi partner farm"
                      width={461}
                      height={1024}
                      loading="lazy"
                      decoding="async"
                      className="h-44 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <figcaption className="px-3.5 py-2.5 bg-white border-t border-neutral-100 text-xs font-bold text-neutral-900">
                    Full Bloom Canopy
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </div>
      </section>




      {/* AEO Crop Pollination Stocking Rate Table */}
      <section className="py-14 sm:py-20 bg-[#F9F7F2] border-b border-neutral-200/60" aria-labelledby="aeo-stocking-rates">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 sm:p-6 md:p-10 shadow-sm">
            <h2 id="aeo-stocking-rates" className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-4">
              How many beehives per acre do Kenyan crops need?
            </h2>
            <p data-aeo-summary="true" className="text-neutral-700 leading-relaxed text-sm sm:text-base md:text-lg mb-8">
              Most bee-dependent Kenyan crops need 1 to 4 strong beehives per acre, timed to 10 to 20% bloom for peak foraging. Mangoes typically take 1 to 2 hives/acre (2 to 4 in dense commercial blocks), avocados need 2 to 4, macadamia and responsive citrus need 2 to 3, sunflowers and watermelons need 1.5 to 3, and beans perform well with 1 to 2 strong colonies.
            </p>
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full min-w-[540px] text-left border-collapse text-sm">
                <caption className="sr-only">Recommended beehives per acre, bloom timing, and observed benefits for Kenyan crops</caption>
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
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                      <Link to="/crops/mangoes" className="hover:text-beeyield-green underline-offset-4 hover:underline">Mango (Apple &amp; Ngowe)</Link>
                    </th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">1 to 2 (2 to 4 dense commercial)</td>
                    <td className="py-3.5 px-4">Place at 10 to 15% open panicles</td>
                    <td className="py-3.5 px-4">9 to 18% observed partner-farm yield lift, stronger retention, and more uniform export sizing.</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                      <Link to="/crops/avocados" className="hover:text-beeyield-green underline-offset-4 hover:underline">Avocado</Link>
                    </th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">2 to 4 Hives / Acre</td>
                    <td className="py-3.5 px-4">Daily Type A/B male &amp; female flower openings</td>
                    <td className="py-3.5 px-4">Higher fruit set per tree, fewer seedless &ldquo;cukes,&rdquo; and market-standard fruit sizes.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                      <Link to="/crops/citrus" className="hover:text-beeyield-green underline-offset-4 hover:underline">Citrus &amp; Oranges</Link>
                    </th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">2 to 3 Hives / Acre</td>
                    <td className="py-3.5 px-4">Peak blossom opening across orchard rows</td>
                    <td className="py-3.5 px-4">Larger fruit diameter, consistent rind quality, and improved Brix on responsive cultivars (seedless parthenocarpic lines managed separately).</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                      <Link to="/crops/sunflower" className="hover:text-beeyield-green underline-offset-4 hover:underline">Sunflower</Link>
                    </th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">1.5 to 3 Hives / Acre</td>
                    <td className="py-3.5 px-4">Early head opening (10 to 20% bloom)</td>
                    <td className="py-3.5 px-4">Maximizes cross-row disk-floret seed fill and extractable oil yield per acre.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                      <Link to="/crops/beans" className="hover:text-beeyield-green underline-offset-4 hover:underline">Beans</Link> &amp; <Link to="/crops/vegetables" className="hover:text-beeyield-green underline-offset-4 hover:underline">Vegetables</Link>
                    </th>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">1 to 2 (Beans) · 1.5 to 2.5 (Veg / up to 4 Cucurbits)</td>
                    <td className="py-3.5 px-4">Active flowering through pod/fruit set</td>
                    <td className="py-3.5 px-4">Stronger pod fill, uniform market-grade shape, and higher seed quality.</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Direct Crawl & Grower Links to All 10 Crop Pollination Guides */}
            <div className="mt-6 pt-5 border-t border-neutral-200/80 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Complete Kenyan Crop Pollination Guides ({CROP_PSEO_PAGES.length} Crops)
              </p>
              <div className="flex flex-wrap gap-2">
                {CROP_PSEO_PAGES.map((guide) => (
                  <Link
                    key={guide.slug}
                    to={`/crops/${guide.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#FAFAF8] px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-beeyield-green hover:bg-emerald-50 hover:text-beeyield-green transition-colors"
                  >
                    <span>{guide.cropName} Guide</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                ))}
              </div>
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
                <p className="text-muted-foreground font-medium">Acres Pollinated &amp; Counting</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">140+</p>
                <p className="text-muted-foreground font-medium">Active Managed Hives</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">9–18%</p>
                <p className="text-muted-foreground font-medium">Observed Yield Lift</p>
              </CardContent>
            </Card>
            <Card className="bg-card border-none shadow-lg">
              <CardContent className="p-8 text-center">
                <p className="text-4xl font-bold text-primary mb-2">10+</p>
                <p className="text-muted-foreground font-medium">Kenyan Crop Guides</p>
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

              {/* Legend & Stats (stacked cleanly below map on phone, overlaid on desktop) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 md:mt-0">
                <div className="md:absolute md:bottom-4 md:left-4 bg-white/95 backdrop-blur-sm rounded-xl p-4 shadow-sm border border-neutral-200">
                  <p className="text-sm font-semibold mb-2 flex items-center gap-2 text-neutral-900">
                    <MapPin className="w-4 h-4 text-primary" />
                    Active Regions
                  </p>
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full bg-primary shrink-0" />
                    <span className="text-sm text-neutral-700">Kenya (Headquarters)</span>
                  </div>
                </div>

                <div className="md:absolute md:top-4 md:right-4 bg-white/95 backdrop-blur-sm rounded-xl p-4 shadow-sm border border-neutral-200">
                  <p className="text-xs text-neutral-600 mb-1">Active Hub</p>
                  <p className="text-2xl font-bold text-primary">Kibwezi HQ</p>
                  <p className="text-xs text-neutral-600 mt-1">Makueni County · East Africa</p>
                </div>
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
              const cropDims = getCropImageDims(crop.image);
              const cropLower = crop.cropName.toLowerCase();
              const targetHash = ["mangoes", "oranges", "citrus", "maize", "vegetables", "beans", "sunflowers", "avocados"].find(c => cropLower.includes(c)) || "latest-pollination";

              return (
                <Card id={`crop-card-${index}`} key={index} className="scroll-mt-24 overflow-hidden border border-neutral-200 shadow-sm hover:shadow-lg transition-all group bg-white flex flex-col justify-between">
                  <div>
                    <div className="relative h-56 sm:h-60 overflow-hidden bg-neutral-100">
                      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
                        <Badge className="bg-white/95 text-[#1B9157] border border-emerald-200 px-3 py-1 font-bold shadow-sm">
                          {crop.beeDependence}
                        </Badge>
                        {isSpotlightCrop && (
                          <Badge className="bg-white/95 text-amber-900 border border-amber-200 px-2.5 py-0.5 text-xs font-bold shadow-sm">
                            Field Dispatch
                          </Badge>
                        )}
                      </div>
                      <img
                        src={crop.image}
                        alt={`${crop.cropName} pollination in Kenyan orchards with BeeYield managed honey bee colonies`}
                        width={cropDims.width}
                        height={cropDims.height}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-4 sm:p-5 bg-white space-y-1.5">
                      <h3 className="text-2xl font-bold text-neutral-900 leading-tight tracking-tight">{crop.cropName}</h3>
                      <p className="text-sm text-neutral-600 leading-relaxed">{crop.beeyieldAdvantage}</p>
                    </div>
                  </div>

                  {/* Micro Plantation Gallery for Spotlight Crops */}
                  {crop.galleryImages && crop.galleryImages.length > 0 && (
                    <div className="p-4 bg-[#F9F7F2] border-t border-neutral-200/80">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-neutral-800 flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-[#1B9157]" /> Plantation Photos
                        </span>
                        <span className="text-xs font-bold text-amber-900 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                          {crop.galleryImages.length} Field Photos
                        </span>
                      </div>
                      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                        {crop.galleryImages.map((img: string, imgIdx: number) => {
                          const thumbDims = getCropImageDims(img);
                          return (
                            <Link
                              key={imgIdx}
                              to={`/media#${targetHash}`}
                              className="relative w-16 h-12 rounded-lg overflow-hidden border border-neutral-200 flex-shrink-0 group/mini hover:scale-105 transition-transform shadow-xs bg-neutral-100"
                            >
                              <img
                                src={img}
                                alt={`${crop.cropName} field deployment photo ${imgIdx + 1} in Makueni County`}
                                width={thumbDims.width}
                                height={thumbDims.height}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-4 border-t border-neutral-200/80 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/70">
                    <span className="text-xs font-semibold text-neutral-700">
                      {crop.optimalHivesPerAcre}
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {CROP_NAME_TO_GUIDE_SLUG[crop.cropName] && (
                        <Link
                          to={`/crops/${CROP_NAME_TO_GUIDE_SLUG[crop.cropName]}`}
                          className="inline-flex items-center gap-1 text-[#1B9157] hover:text-[#157746] text-xs font-bold transition-colors"
                        >
                          Read Crop Guide <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                      <Link
                        to={
                          CROP_NAME_TO_REQUEST_KEY[crop.cropName]
                            ? `/pollination-request?crop=${CROP_NAME_TO_REQUEST_KEY[crop.cropName]}`
                            : "/pollination-request"
                        }
                        className="inline-flex items-center gap-1 text-amber-800 hover:text-amber-900 text-xs font-bold transition-colors"
                      >
                        Book Plan
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Turning Nature into Intelligence: Biological Intelligence story */}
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
          <div className="flex flex-col sm:flex-row justify-center items-center gap-3">
            <Button size="lg" variant="secondary" className="h-12 w-full sm:w-auto sm:min-w-[240px]" asChild>
              <Link to="/pollination-request">
                Request Custom Pollination Plan <ArrowRight className="h-4 w-4 ml-1.5" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-transparent border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10" asChild>
              <a href="mailto:info@beeyield.com">
                <Mail className="h-4 w-4 mr-1.5" /> Email Agronomy Team
              </a>
            </Button>
          </div>
        </div>
      </section>


      {/* Authoritative Research & Scientific References */}
      <section className="py-14 sm:py-16 bg-white border-b border-neutral-100">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-8">
          <ExpertQuoteBlock
            quote="Pollination is an essential regulating service for global agriculture; safeguarding both managed and wild pollinators directly strengthens crop yield stability, nutrition, and farm incomes."
            author="IPBES Assessment Report"
            role="Pollinators, Pollination & Food Production"
            organization="Intergovernmental Science-Policy Platform on Biodiversity and Ecosystem Services"
            sourceUrl="https://www.ipbes.net/"
            sourceLabel="ipbes.net"
          />

          <AuthoritativeSourcesStrip
            id="crops-scientific-references"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.IPBES,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.USDA_ARS,
            ]}
          />
        </div>
      </section>

      {/* FAQ Section */}
      <PageFaqSection
        id="crops-faq"
        heading="Frequently Asked Questions"
        subheading="Practical answers on hive stocking rates, responsive crops, and bloom delivery timing in Kenya."
        faqs={PAGE_FAQS}
      />

    </BeeYieldPageShell>
  );
};

export default CropsWePollinate;

