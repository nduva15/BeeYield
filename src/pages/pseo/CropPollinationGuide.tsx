import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Flower2,
  Layers,
  MapPin,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import SEO from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCropPseoBySlug } from "@/data/pseo/cropsPseo";
import { getCountyPseoBySlug } from "@/data/pseo/countiesPseo";
import { BLOG_POSTS } from "@/data/blogPosts";
import NotFound from "@/pages/NotFound";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";

const CROP_IMAGE_DIMS: Record<string, [number, number]> = {
  "/images/pollination/citrus-bloom-buds-closeup.jpg": [461, 1024],
  "/images/pollination/citrus-mango-intercrop.jpg": [1024, 461],
  "/images/pollination/maize-field-panorama-mountain.png": [1024, 461],
  "/images/pollination/maize-horticulture-field-panoramic.jpg": [1024, 461],
  "/images/pollination/maize-vegetable-intercrop-drip.jpg": [1024, 461],
  "/images/pollination/mango-panicles-close-bloom.png": [461, 1024],
  "/images/pollination/orange-tree-citrus-fruits.jpg": [461, 1024],
  "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg": [1024, 461],
};

function getCropImageDims(src: string | undefined): [number, number] {
  if (!src) return [1024, 461];
  return CROP_IMAGE_DIMS[src] ?? [1024, 461];
}

function normalizeCountySlug(countyName: string): string {
  return countyName
    .toLowerCase()
    .replace(/['’]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function getNaturalCropH1(slug: string, cropName: string): string {
  const labelBySlug: Record<string, string> = {
    mangoes: "Mango Pollination Guide: Hives & Frames Per Acre",
    avocados: "Avocado Pollination Guide: Hives & Frames Per Acre",
    citrus: "Citrus & Orange Pollination Guide: Hives & Frames Per Acre",
    sunflower: "Sunflower Pollination Guide: Hives & Frames Per Acre",
    maize: "Maize Intercrop Pollination Guide: Hives & Frames Per Acre",
    beans: "Bean Pollination Guide: Hives & Frames Per Acre",
    tomatoes: "Tomato Pollination Guide: Hives & Frames Per Acre",
    onions: "Onion Seed Pollination Guide: Hives & Frames Per Acre",
    sisal: "Sisal Apiary & Ecological Forage Guide",
    vegetables: "Vegetable Pollination Guide: Hives & Frames Per Acre",
  };
  return labelBySlug[slug] ?? `${cropName} Pollination Guide: Hives & Frames Per Acre`;
}

const CropPollinationGuide = () => {
  const { slug } = useParams<{ slug: string }>();
  const crop = getCropPseoBySlug(slug);

  const breadcrumbs = useMemo(() => {
    if (!crop) return [];
    return [
      { name: "Home", path: "/" },
      { name: "Crops We Pollinate", path: "/crops-we-pollinate" },
      { name: crop.cropName, path: `/crops/${crop.slug}` },
    ];
  }, [crop]);

  const relatedCrops = useMemo(() => {
    if (!crop) return [];
    return crop.relatedCropSlugs
      .map((relSlug) => getCropPseoBySlug(relSlug))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [crop]);

  const relatedBlog = useMemo(() => {
    if (!crop?.relatedBlogSlug) return undefined;
    return BLOG_POSTS.find((post) => post.slug === crop.relatedBlogSlug);
  }, [crop]);

  const pageSchemas = useMemo(() => {
    if (!crop) return undefined;
    const [imgWidth, imgHeight] = getCropImageDims(crop.image);
    const cropImageUrl = crop.image.startsWith("http")
      ? crop.image
      : `https://www.beeyield.com${crop.image}`;

    const serviceSchema = {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `${crop.cropName} Precision Pollination Service`,
      serviceType: "Agricultural Crop Pollination",
      description: crop.metaDescription,
      url: `https://www.beeyield.com/crops/${crop.slug}`,
      provider: {
        "@type": "Organization",
        name: "BeeYield",
        url: "https://www.beeyield.com",
      },
      areaServed: crop.kenyaCounties.map((county) => ({
        "@type": "AdministrativeArea",
        name: `${county} County, Kenya`,
      })),
      offers: {
        "@type": "Offer",
        url: `https://www.beeyield.com/pollination-request?crop=${crop.slug}`,
        availability: "https://schema.org/InStock",
        areaServed: "Kenya",
      },
    };

    const techArticleSchema = {
      "@type": "TechArticle",
      "@id": `https://www.beeyield.com/crops/${crop.slug}#article`,
      headline: crop.title,
      name: `${crop.cropName} Pollination Guide: Hives & Frames Per Acre`,
      description: crop.metaDescription,
      url: `https://www.beeyield.com/crops/${crop.slug}`,
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": `https://www.beeyield.com/crops/${crop.slug}`,
      },
      image: {
        "@type": "ImageObject",
        url: cropImageUrl,
        width: imgWidth,
        height: imgHeight,
      },
      inLanguage: "en-KE",
      proficiencyLevel: "Beginner",
      about: {
        "@type": "Thing",
        name: `${crop.cropName} Pollination`,
      },
      publisher: {
        "@type": "Organization",
        name: "BeeYield",
        url: "https://www.beeyield.com",
        logo: {
          "@type": "ImageObject",
          url: "https://www.beeyield.com/og-image.png",
        },
      },
      author: {
        "@type": "Organization",
        name: "BeeYield Apiculture Research Team",
        url: "https://www.beeyield.com",
      },
    };

    return [serviceSchema, techArticleSchema];
  }, [crop]);

  if (!crop) {
    return <NotFound />;
  }

  return (
    <BeeYieldPageShell className="min-h-screen bg-[#F9F7F2] p-0 overflow-x-clip">
      <SEO
        title={crop.title}
        description={crop.metaDescription}
        keywords={`${crop.cropName} pollination Kenya, ${crop.cropName} beehives per acre, frames per acre ${crop.cropName}, precision pollination Kenya, BeeYield`}
        url={`/crops/${crop.slug}`}
        modifiedTime="2026-12-21"
        image={crop.image}
        imageAlt={`${crop.cropName} pollination in Kenya with BeeYield`}
        breadcrumbs={breadcrumbs}
        faqs={crop.faqs}
        schema={pageSchemas}
      />

      {/* Hero Section */}
      <section className="relative overflow-x-clip bg-[#F9F7F2] border-b border-amber-200/50 py-10 md:py-16">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />

          <div className="grid gap-10 lg:grid-cols-12 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6 min-w-0">
              <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-200/80 rounded-full px-3.5 py-1 text-xs font-semibold">
                Precision Pollination Field Guide • Kenya
              </Badge>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-neutral-900">
                {getNaturalCropH1(crop.slug, crop.cropName)}
              </h1>

              <p className="text-base sm:text-lg text-neutral-700 leading-relaxed max-w-2xl">
                {crop.beeyieldAdvantage} {crop.economicImpact}
              </p>

              {/* Key Metric Pills */}
              <div className="flex flex-wrap gap-3 pt-1">
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-emerald-200/80 px-4 py-2 text-sm font-semibold text-emerald-900 shadow-xs">
                  <Flower2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>{crop.optimalHivesPerAcre}</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-amber-300/80 px-4 py-2 text-sm font-semibold text-amber-900 shadow-xs">
                  <Layers className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  <span>{crop.targetFPA} Target FPA</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-800 shadow-xs">
                  <TrendingUp className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>{crop.beeDependence}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm"
                  asChild
                >
                  <Link to={`/pollination-request?crop=${crop.slug}`}>
                    Book {crop.cropName} Pollination
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
                  asChild
                >
                  <Link to="/crops-we-pollinate">All Crops Hub</Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-5 min-w-0">
              <figure className="relative overflow-hidden rounded-2xl border-2 border-amber-200/80 bg-white shadow-md">
                <img
                  src={crop.image}
                  alt={`${crop.cropName} flowering field managed for BeeYield precision pollination in Kenya`}
                  width={getCropImageDims(crop.image)[0]}
                  height={getCropImageDims(crop.image)[1]}
                  className="w-full h-64 sm:h-80 object-cover"
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                />
                <figcaption className="p-4 sm:p-5 bg-white border-t border-amber-100 flex items-start gap-2.5">
                  <Calendar className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-sm text-neutral-700 leading-relaxed">
                    <span className="font-semibold text-neutral-900">Kenya Bloom Window: </span>
                    {crop.bloomWindowKenya}
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* AEO Direct Answer & Stocking-Rate Table */}
      <section
        className="py-12 sm:py-16 bg-white border-b border-amber-200/40"
        aria-labelledby="aeo-direct-answer"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-10">
          <div className="rounded-2xl border border-emerald-200/70 bg-[#F9F7F2] p-5 sm:p-8 shadow-xs">
            <h2
              id="aeo-direct-answer"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 mb-3"
            >
              How many beehives per acre does {crop.cropName.toLowerCase()} need?
            </h2>
            <p
              data-aeo-summary="true"
              className="text-base sm:text-lg text-neutral-700 leading-relaxed"
            >
              {crop.aeoAnswer}
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-amber-200/70 bg-white shadow-xs">
            <table className="w-full text-left border-collapse text-sm">
              <caption className="sr-only">
                BeeYield stocking-rate standards for {crop.cropName} pollination in Kenya
              </caption>
              <thead>
                <tr className="bg-emerald-50/80 border-b border-amber-200/60 text-neutral-900">
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Metric
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    BeeYield Standard
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Field Note
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 text-neutral-700">
                <tr>
                  <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                    Optimal Hives / Acre
                  </th>
                  <td className="py-3.5 px-4 font-semibold text-emerald-800">
                    {crop.optimalHivesPerAcre}
                  </td>
                  <td className="py-3.5 px-4">
                    Adjusted by canopy maturity, block geometry, and competing wild flora.
                  </td>
                </tr>
                <tr className="bg-[#F9F7F2]/60">
                  <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                    Target Frames Per Acre (FPA)
                  </th>
                  <td className="py-3.5 px-4 font-semibold text-emerald-800">
                    {crop.targetFPA} FPA
                  </td>
                  <td className="py-3.5 px-4">
                    BeeYield grades colonies by active bee-covered frames rather than empty boxes.
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                    Bee Dependence
                  </th>
                  <td className="py-3.5 px-4 font-semibold text-amber-800">
                    {crop.beeDependence} (~{crop.dependencyPercent}%)
                  </td>
                  <td className="py-3.5 px-4">
                    {crop.economicImpact}
                  </td>
                </tr>
                <tr className="bg-[#F9F7F2]/60">
                  <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                    Kenya Bloom Window
                  </th>
                  <td className="py-3.5 px-4 font-medium text-neutral-900">
                    {crop.bloomWindowKenya}
                  </td>
                  <td className="py-3.5 px-4">
                    Stage deliveries at early bloom (10 to 20% open) to lock foraging fidelity.
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                    2026 Field Trend
                  </th>
                  <td className="py-3.5 px-4 font-medium text-neutral-900">
                    Sensor-Verified PaaS
                  </td>
                  <td className="py-3.5 px-4">
                    {crop.regionalTrends2026}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 4-Step Deployment Workflow */}
      <section className="py-12 sm:py-16 bg-[#F9F7F2] border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2">
              Standard Operating Procedure
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
              4-Step {crop.cropName} Pollination Deployment Workflow
            </h2>
          </div>

          <ol className="grid gap-5 sm:grid-cols-2 list-none p-0 m-0">
            {crop.deploymentSteps.map((step, idx) => (
              <li
                key={step.title}
                className="rounded-2xl border border-amber-200/70 bg-white p-4 sm:p-6 shadow-xs flex flex-col gap-2 min-w-0"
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
        </div>
      </section>

      {/* Pesticide Stewardship & County Suitability */}
      <section className="py-12 sm:py-16 bg-white border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl grid gap-8 lg:grid-cols-12">
          <Card className="lg:col-span-7 border-amber-200/70 bg-[#F9F7F2] shadow-xs min-w-0">
            <CardContent className="p-4 sm:p-8 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">
                  Pesticide Stewardship Checklist
                </h2>
              </div>
              <p className="text-sm text-neutral-600">
                Follow these bee-safe rules before and during {crop.cropName.toLowerCase()} bloom to protect colony health and maximize fruit set:
              </p>
              <ul className="space-y-3 pt-1">
                {crop.pesticideChecklist.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm sm:text-[15px] text-neutral-800">
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 border-emerald-200/70 bg-emerald-50/40 shadow-xs min-w-0">
            <CardContent className="p-4 sm:p-8 space-y-4">
              <div className="flex items-center gap-2.5">
                <MapPin className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">
                  Key Kenya Counties
                </h2>
              </div>
              <p className="text-sm text-neutral-700 leading-relaxed">
                Active commercial suitability and BeeYield grower coverage zones for {crop.cropName.toLowerCase()}:
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {crop.kenyaCounties.map((county) => {
                  const countySlug = normalizeCountySlug(county);
                  const countyGuide = getCountyPseoBySlug(countySlug);
                  if (countyGuide) {
                    return (
                      <Link
                        key={county}
                        to={`/pollination/${countyGuide.slug}`}
                        className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-700 hover:text-white hover:border-emerald-700 transition-colors px-3 py-1 text-xs sm:text-sm font-semibold shadow-2xs"
                      >
                        <span>{county}</span>
                        <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </Link>
                    );
                  }
                  return (
                    <Badge
                      key={county}
                      variant="secondary"
                      className="bg-white border border-emerald-200 text-emerald-900 px-3 py-1 text-xs sm:text-sm font-medium"
                    >
                      {county}
                    </Badge>
                  );
                })}
              </div>
              <div className="pt-4 border-t border-emerald-200/60 space-y-2">
                <Link
                  to="/precision-pollination"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  How BeeYield Precision Pollination works
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Internal Links: Sibling Crops, Hub & Related Blog */}
      <section className="py-12 sm:py-16 bg-[#F9F7F2]">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-neutral-900">
                Explore Related Crop Guides
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Compare hives-per-acre plans across neighboring Kenyan crops.
              </p>
            </div>
            <Link
              to="/crops-we-pollinate"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
            >
              View all crops we pollinate
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedCrops.map((sibling) => (
              <Link
                key={sibling.slug}
                to={`/crops/${sibling.slug}`}
                className="group rounded-xl border border-amber-200/70 bg-white overflow-hidden shadow-xs hover:border-emerald-400 transition-colors flex flex-col min-w-0"
              >
                <img
                  src={sibling.image}
                  alt={`${sibling.cropName} pollination guide and hive stocking standards in Kenya`}
                  width={getCropImageDims(sibling.image)[0]}
                  height={getCropImageDims(sibling.image)[1]}
                  className="h-36 w-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
                <div className="p-4 flex-1 flex flex-col gap-1">
                  <h3 className="font-bold text-neutral-900 group-hover:text-emerald-800 transition-colors">
                    {sibling.cropName}
                  </h3>
                  <p className="text-sm text-neutral-600">
                    {sibling.optimalHivesPerAcre} • {sibling.targetFPA} FPA
                  </p>
                </div>
              </Link>
            ))}
          </div>

          {relatedBlog && (
            <div className="rounded-xl border border-emerald-200/70 bg-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex items-start gap-3 min-w-0">
                <BookOpen className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                    Recommended Field Journal Read
                  </p>
                  <p className="text-sm sm:text-base font-bold text-neutral-900 mt-0.5">
                    {relatedBlog.title}
                  </p>
                </div>
              </div>
              <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[180px] border-emerald-300 text-emerald-900 hover:bg-emerald-50 shrink-0" asChild>
                <Link to={`/blogs/${relatedBlog.slug}`}>
                  Read Article
                  <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* Scientific References & Expert Citation */}
      <section className="py-12 sm:py-16 bg-white border-t border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <ExpertQuoteBlock
            quote="Effective crop pollination depends not only on hive count per acre, but on colony strength, active brood frames, bloom synchronization, and pesticide-free foraging windows."
            author="FAO Pollination Services"
            role="Global Action on Pollination"
            organization="Food and Agriculture Organization of the United Nations"
            sourceUrl={BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION.url}
            sourceLabel="FAO Pollination"
          />
          <AuthoritativeSourcesStrip
            id="crop-guide-sources"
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
        id="crop-faq"
        heading={`${crop.cropName} Pollination FAQs`}
        subheading={`Key answers on hives per acre, bloom timing, and bee safety for ${crop.cropName.toLowerCase()} growers in Kenya.`}
        faqs={crop.faqs}
        className="bg-white"
      />

      {/* Final CTA */}
      <section className="py-12 sm:py-16 bg-emerald-50/70 border-t border-emerald-200/70 text-neutral-900">
        <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Ready to book strong colonies for your {crop.cropName.toLowerCase()} bloom?
          </h2>
          <p className="text-sm sm:text-base text-neutral-700 max-w-2xl mx-auto leading-relaxed">
            Share your acreage, county, and expected bloom date. BeeYield, your partner in pollination, will calculate your exact Frames Per Acre plan and schedule sensor-verified hive delivery.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Button
              size="lg"
              className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              asChild
            >
              <Link to={`/pollination-request?crop=${crop.slug}`}>
                Request {crop.cropName} Pollination
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50"
              asChild
            >
              <Link to="/precision-pollination">Learn About Precision Pollination</Link>
            </Button>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default CropPollinationGuide;
