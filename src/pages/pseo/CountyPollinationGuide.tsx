import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  Compass,
  Cpu,
  Flower2,
  MapPin,
  Mountain,
  ShieldCheck,
  Sprout,
  Truck,
} from "lucide-react";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import SEO from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";
import { getCountyPseoBySlug, type CountyPseoPage } from "@/data/pseo/countiesPseo";
import { getCropPseoBySlug } from "@/data/pseo/cropsPseo";
import NotFound from "@/pages/NotFound";

const BEEYIELD_PROOF_METRICS = [
  { label: "Managed Langstroth Hives", value: "140+" },
  { label: "Acres Pollinated", value: "105+" },
  { label: "Observed Crop Yield Lift", value: "9 to 18%" },
  { label: "Live IoT Field Units", value: "21 Units" },
];

export default function CountyPollinationGuide() {
  const { county: countyParam } = useParams<{ county: string }>();
  const county = getCountyPseoBySlug(countyParam);

  const breadcrumbs = useMemo(() => {
    if (!county) return [];
    return [
      { name: "Home", path: "/" },
      { name: "Precision Pollination", path: "/precision-pollination" },
      { name: `${county.countyName} County`, path: `/pollination/${county.slug}` },
    ];
  }, [county]);

  const siblingCounties = useMemo(() => {
    if (!county) return [];
    return county.relatedCountySlugs
      .map((slug) => getCountyPseoBySlug(slug))
      .filter((item): item is CountyPseoPage => Boolean(item));
  }, [county]);

  const pageSchemas = useMemo(() => {
    if (!county) return undefined;
    const areaSchema = {
      "@type": "AdministrativeArea",
      "@id": `https://www.beeyield.com/pollination/${county.slug}#area`,
      name: `${county.countyName} County, Kenya`,
      containedInPlace: {
        "@type": "Country",
        name: "Kenya",
      },
    };

    const serviceSchema = {
      "@type": "Service",
      "@id": `https://www.beeyield.com/pollination/${county.slug}#service`,
      name: `${county.countyName} County Precision Pollination Service`,
      serviceType: "Agricultural Crop Pollination",
      description: county.metaDescription,
      url: `https://www.beeyield.com/pollination/${county.slug}`,
      provider: {
        "@type": "Organization",
        name: "BeeYield",
        slogan: "Your partner in pollination",
        url: "https://www.beeyield.com",
      },
      areaServed: {
        "@type": "AdministrativeArea",
        name: `${county.countyName} County, Kenya`,
      },
      offers: {
        "@type": "Offer",
        url: `https://www.beeyield.com/pollination-request?county=${county.slug}`,
        availability: "https://schema.org/InStock",
        areaServed: `${county.countyName} County, Kenya`,
      },
    };

    return [areaSchema, serviceSchema];
  }, [county]);

  if (!county) {
    return <NotFound />;
  }

  return (
    <BeeYieldPageShell className="min-h-screen bg-[#F9F7F2] p-0 overflow-x-clip">
      <SEO
        title={county.title}
        description={county.metaDescription}
        url={`/pollination/${county.slug}`}
        modifiedTime={county.updatedAt}
        image="/og-image.png"
        imageAlt={`${county.countyName} County precision pollination services in Kenya by BeeYield`}
        breadcrumbs={breadcrumbs}
        faqs={county.faqs}
        schema={pageSchemas}
      />

      {/* Hero Section */}
      <header className="relative overflow-x-clip bg-[#FFF9F0] border-b border-amber-200/60 py-10 md:py-16">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />

          <div className="grid gap-10 lg:grid-cols-12 lg:gap-12 items-start">
            <div className="lg:col-span-8 space-y-5 min-w-0">
              <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-200/80 rounded-full px-3.5 py-1 text-xs font-semibold">
                {county.region} • Kenya Pollination Guide
              </Badge>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-neutral-900">
                {county.countyName} County Precision Pollination Guide
              </h1>

              <p className="text-base sm:text-lg text-neutral-700 leading-relaxed max-w-3xl">
                {county.agronomyOverview}
              </p>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-emerald-200 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-emerald-900 shadow-2xs">
                  <Mountain className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Elevation: {county.elevationRangeM}</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-amber-200 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-amber-900 shadow-2xs">
                  <Truck className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>From Kibwezi HQ: {county.distanceFromKibweziKm}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[220px] bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm"
                  asChild
                >
                  <Link to={`/pollination-request?county=${county.slug}`}>
                    Book {county.countyName} Hives
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
                  asChild
                >
                  <Link to="/precision-pollination">Explore Precision Pollination</Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-4 min-w-0">
              <Card className="border-amber-200/80 bg-white shadow-sm">
                <CardContent className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                    County Field Profile
                  </div>
                  <dl className="space-y-3 text-sm">
                    <div className="border-b border-amber-100 pb-2.5">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Climate Zone
                      </dt>
                      <dd className="mt-1 font-medium text-neutral-900 leading-snug">
                        {county.climateZone}
                      </dd>
                    </div>
                    <div className="border-b border-amber-100 pb-2.5">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Peak Bloom Windows
                      </dt>
                      <dd className="mt-1 font-medium text-neutral-900 leading-snug">
                        {county.peakBloomMonths}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Priority Pollinated Crops
                      </dt>
                      <dd className="mt-2 flex flex-wrap gap-1.5">
                        {county.primaryCrops.map((cropSlug) => {
                          const crop = getCropPseoBySlug(cropSlug);
                          if (!crop) return null;
                          return (
                            <Link
                              key={cropSlug}
                              to={`/crops/${crop.slug}`}
                              className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-700 hover:text-white transition-colors"
                            >
                              {crop.cropName}
                            </Link>
                          );
                        })}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </header>

      {/* Atomic AEO Answer + Proof Strip */}
      <section
        className="py-12 sm:py-16 bg-white border-b border-amber-200/40"
        aria-labelledby="county-aeo-heading"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="rounded-2xl border border-emerald-200/80 bg-[#F9F7F2] p-5 sm:p-8 shadow-xs">
            <h2
              id="county-aeo-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 mb-3"
            >
              How many beehives per acre do farms need in {county.countyName} County?
            </h2>
            <p
              data-aeo-summary="true"
              className="text-base sm:text-lg text-neutral-700 leading-relaxed"
            >
              {county.aeoAnswer}
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {BEEYIELD_PROOF_METRICS.map((metric) => (
              <div
                key={metric.label}
                className="rounded-xl border border-amber-200/70 bg-[#FAFAF8] p-4 sm:p-5 text-center shadow-2xs"
              >
                <p className="text-2xl sm:text-3xl font-bold text-emerald-800">{metric.value}</p>
                <p className="mt-1 text-xs sm:text-sm font-medium text-neutral-700">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Primary Crops Stocking Table */}
      <section
        className="py-12 sm:py-16 bg-[#F9F7F2] border-b border-amber-200/40"
        aria-labelledby="county-crops-heading"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
              <Flower2 className="h-4 w-4" aria-hidden="true" />
              Frames-Per-Acre Matrix
            </div>
            <h2
              id="county-crops-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900"
            >
              Primary Pollinated Crops &amp; Stocking Rates in {county.countyName}
            </h2>
            <p className="text-sm sm:text-base text-neutral-700">
              Compare recommended hive density, target Frames Per Acre (FPA), and local bloom timing across {county.countyName} County crops.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-amber-200/80 bg-white shadow-xs">
            <table className="w-full text-left border-collapse text-sm">
              <caption className="sr-only">
                BeeYield hives-per-acre and Frames Per Acre recommendations for {county.countyName} County
              </caption>
              <thead>
                <tr className="bg-emerald-50/90 border-b border-amber-200/70 text-neutral-900">
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Crop
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Hives / Acre
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Target FPA
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Bloom Timing
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Local Field Notes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 text-neutral-700">
                {county.cropStockingMatrix.map((row, idx) => (
                  <tr
                    key={row.cropSlug}
                    className={idx % 2 === 1 ? "bg-[#FAFAF8]" : "bg-white"}
                  >
                    <th scope="row" className="py-4 px-4 font-semibold text-neutral-900">
                      <Link
                        to={`/crops/${row.cropSlug}`}
                        className="inline-flex items-center gap-1 text-emerald-800 hover:underline font-bold"
                      >
                        {row.cropLabel}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </th>
                    <td className="py-4 px-4 font-semibold text-neutral-900 whitespace-nowrap">
                      {row.hivesPerAcre}
                    </td>
                    <td className="py-4 px-4 font-semibold text-emerald-800 whitespace-nowrap">
                      {row.targetFPA} FPA
                    </td>
                    <td className="py-4 px-4">{row.bloomTiming}</td>
                    <td className="py-4 px-4">{row.localNotes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Kibwezi Logistics, Forage Ecology & Local Challenges */}
      <section className="py-12 sm:py-16 bg-white border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6 border-amber-200/70 bg-[#F9F7F2] shadow-xs">
              <CardContent className="p-5 sm:p-7 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <Truck className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Deployment Logistics From Kibwezi HQ</span>
                </div>
                <h2 className="text-xl font-bold text-neutral-900">
                  Transport, Staging &amp; Hive Protection
                </h2>
                <p className="text-sm sm:text-[15px] text-neutral-700 leading-relaxed">
                  {county.deploymentNotes}
                </p>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6 border-emerald-200/70 bg-[#FAFAF8] shadow-xs">
              <CardContent className="p-5 sm:p-7 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <Sprout className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Forage Corridors &amp; Seasonal Ecology</span>
                </div>
                <h2 className="text-xl font-bold text-neutral-900">
                  Pollinator Flora &amp; Bloom Calendar
                </h2>
                <p className="text-sm sm:text-[15px] text-neutral-700 leading-relaxed">
                  {county.forageAndEcology}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-amber-200/80 bg-[#FFF9F0] shadow-xs">
            <CardContent className="p-5 sm:p-8 space-y-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">
                  Local Pollination Challenges &amp; Mitigation in {county.countyName}
                </h2>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 pt-1">
                {county.localChallenges.map((challenge) => (
                  <li
                    key={challenge}
                    className="flex items-start gap-2.5 rounded-xl bg-white border border-amber-200/70 p-4 text-sm text-neutral-800 leading-relaxed"
                  >
                    <ShieldCheck
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <span>{challenge}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 4-Step County Deployment Workflow */}
      <section className="py-12 sm:py-16 bg-[#F9F7F2] border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2">
              Sensor-Verified Field Workflow
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
              4-Step {county.countyName} Pollination Deployment Plan
            </h2>
          </div>

          <ol className="grid gap-5 sm:grid-cols-2 list-none p-0 m-0">
            {county.deploymentSteps.map((step, idx) => (
              <li
                key={step.title}
                className="rounded-2xl border border-amber-200/70 bg-white p-5 sm:p-6 shadow-xs flex flex-col gap-2"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white text-sm font-bold">
                    {idx + 1}
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-neutral-900">
                    {step.title}
                  </h3>
                </div>
                <p className="text-sm sm:text-[15px] text-neutral-700 leading-relaxed sm:pl-11">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>

          <div className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                <Cpu className="h-4 w-4" aria-hidden="true" />
                <span>Connected Colony Assurance</span>
              </div>
              <p className="text-sm sm:text-base text-neutral-800 leading-relaxed">
                Every {county.countyName} deployment is backed by BeeYield's 21 live IoT units, BeeVision frame screening, BeeSound acoustic checks, and Ceba AI flight-window alerts.
              </p>
            </div>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto border-emerald-300 text-emerald-900 hover:bg-emerald-50 shrink-0"
              asChild
            >
              <Link to="/technology">
                <Activity className="mr-2 h-4 w-4" aria-hidden="true" />
                Inspect Technology Stack
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Sibling Counties, Related Journal & Authoritative Sources */}
      <section className="py-12 sm:py-16 bg-white border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-neutral-900">
                Nearby Kenyan Pollination Guides
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Compare county bloom calendars and logistics corridors across Kenya.
              </p>
            </div>
            <Link
              to="/crops-we-pollinate"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Browse all crop guides
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {siblingCounties.map((sibling) => (
              <Link
                key={sibling.slug}
                to={`/pollination/${sibling.slug}`}
                className="group rounded-xl border border-amber-200/80 bg-[#F9F7F2] p-5 shadow-2xs hover:border-emerald-500 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-emerald-800">
                    {sibling.region}
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900 group-hover:text-emerald-800 transition-colors">
                    {sibling.countyName} County
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Elevation {sibling.elevationRangeM} • {sibling.distanceFromKibweziKm}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                  View county guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>

          <Link
            to={`/blogs/${county.relatedBlogSlug}`}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-[#FAFAF8] p-5 sm:p-6 shadow-xs hover:border-emerald-400 transition-colors"
          >
            <div className="flex items-start gap-3">
              <BookOpen className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Recommended Field Journal Article
                </p>
                <p className="text-base font-bold text-neutral-900 mt-0.5">
                  {county.relatedBlogTitle}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 shrink-0">
              Read article
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>

          <ExpertQuoteBlock
            quote="A strong 16-frame honey bee colony delivers roughly 30 percent more active foraging force than two weak 8-frame hives, making Frames Per Acre the most reliable measure for commercial orchards."
            author="BeeYield Pollination Standards"
            role="Kibwezi Precision Apiculture Team"
            organization="Grounded in Farrar (1937) & Delaplane & Mayer (2000)"
            sourceUrl={BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION.url}
            sourceLabel="FAO Pollination"
          />

          <AuthoritativeSourcesStrip
            id="county-guide-sources"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.IPBES,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
            ]}
          />
        </div>
      </section>

      {/* FAQ Section mirrored 1:1 with JSON-LD */}
      <PageFaqSection
        id="county-faq"
        heading={`${county.countyName} County Pollination FAQs`}
        subheading={`Practical answers on hive sizing, bloom timing, and Kibwezi dispatch logistics for growers in ${county.countyName} County.`}
        faqs={county.faqs}
        className="bg-[#F9F7F2]"
      />

      {/* Final CTA */}
      <section className="py-12 sm:py-16 bg-[#FFF9F0] border-t border-amber-200/70 text-neutral-900">
        <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-white border border-emerald-200 px-3.5 py-1 text-xs font-semibold text-emerald-900">
            <Calendar className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>BeeYield: Your Partner in Pollination</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Schedule {county.countyName} County Pollination Hives
          </h2>
          <p className="text-sm sm:text-base text-neutral-700 max-w-2xl mx-auto leading-relaxed">
            Share your crop acreage, sub-county location, and expected bloom date. Our Kibwezi operations team will prepare a calibrated Frames Per Acre deployment plan.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Button
              size="lg"
              className="w-full sm:w-auto sm:min-w-[220px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              asChild
            >
              <Link to={`/pollination-request?county=${county.slug}`}>
                Request {county.countyName} Quote
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
              asChild
            >
              <Link to="/contact">Contact Kibwezi HQ</Link>
            </Button>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
}
