import { Link, useParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bug,
  CheckCircle2,
  ClipboardList,
  Cpu,
  MapPin,
  MessageCircle,
  Microscope,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import SEO, { type SEOBreadcrumb } from "@/components/SEO";
import Breadcrumbs from "@/components/Breadcrumbs";
import PageFaqSection from "@/components/PageFaqSection";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import NotFound from "@/pages/NotFound";
import {
  getDiseasePseoBySlug,
  type DiseaseCategory,
  type DiseasePseoEntry,
} from "@/data/pseo/diseasesPseo";
import VarroaWashInterpreter from "@/components/calculators/VarroaWashInterpreter";
import { TopicConversionRail } from "@/components/conversion/TopicConversionRail";
import { MobileOrganicStickyBar } from "@/components/conversion/MobileOrganicStickyBar";
import { trackWhatsAppClick } from "@/lib/analytics";

const RISK_STYLES: Record<
  DiseasePseoEntry["riskLevel"],
  { badge: string; dot: string; label: string }
> = {
  CRITICAL: {
    badge: "bg-red-100 text-red-800 border-red-300",
    dot: "bg-red-600",
    label: "CRITICAL RISK",
  },
  HIGH: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    dot: "bg-amber-600",
    label: "HIGH RISK",
  },
  MEDIUM: {
    badge: "bg-yellow-100 text-yellow-900 border-yellow-300",
    dot: "bg-yellow-600",
    label: "MEDIUM RISK",
  },
  LOW: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300",
    dot: "bg-emerald-600",
    label: "LOW RISK",
  },
};

const CATEGORY_STYLES: Record<DiseaseCategory, string> = {
  Parasite: "bg-rose-50 text-rose-800 border-rose-200",
  Bacterial: "bg-orange-50 text-orange-800 border-orange-200",
  Fungal: "bg-teal-50 text-teal-800 border-teal-200",
  Viral: "bg-indigo-50 text-indigo-800 border-indigo-200",
  Pest: "bg-amber-50 text-amber-800 border-amber-200",
  Predator: "bg-red-50 text-red-800 border-red-200",
  Chemical: "bg-purple-50 text-purple-800 border-purple-200",
  Management: "bg-sky-50 text-sky-800 border-sky-200",
};

export default function DiseaseGuide() {
  const { slug } = useParams<{ slug: string }>();
  const disease = getDiseasePseoBySlug(slug);

  if (!disease) {
    return <NotFound />;
  }

  const riskStyle = RISK_STYLES[disease.riskLevel];
  const categoryStyle = CATEGORY_STYLES[disease.category];

  const breadcrumbs: SEOBreadcrumb[] = [
    { name: "Home", path: "/" },
    { name: "Bee Diseases & Pests", path: "/diseases" },
    { name: disease.name, path: `/diseases/${disease.slug}` },
  ];

  const differentialDiseases = disease.differentialSlugs
    .map((siblingSlug) => getDiseasePseoBySlug(siblingSlug))
    .filter((item): item is DiseasePseoEntry => Boolean(item));

  const diagnosticRows: Array<{ label: string; value: string }> = [
    { label: "Field Signs", value: disease.signs },
    { label: "Symptoms", value: disease.symptoms },
    { label: "Detection Method", value: disease.detection },
    { label: "Treatment", value: disease.treatment },
    { label: "Prevention", value: disease.prevention },
    { label: "Transmission", value: disease.transmission },
  ];

  const techArticleSchema = {
    "@type": "TechArticle",
    "@id": `https://www.beeyield.com/diseases/${disease.slug}#article`,
    headline: disease.title,
    name: `${disease.name} (${disease.scientificName})`,
    description: disease.metaDescription,
    url: `https://www.beeyield.com/diseases/${disease.slug}`,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `https://www.beeyield.com/diseases/${disease.slug}`,
    },
    image: {
      "@type": "ImageObject",
      url: "https://www.beeyield.com/images/diseases/hive-inspection-1.png",
      width: 461,
      height: 1024,
    },
    inLanguage: "en-KE",
    proficiencyLevel: "Beginner",
    about: {
      "@type": "Thing",
      name: disease.name,
      alternateName: disease.scientificName,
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
    keywords: [
      disease.name,
      disease.scientificName,
      disease.category,
      "honey bee disease",
      "IPM protocol",
      "Apis mellifera scutellata",
      "Kenya beekeeping",
    ].join(", "),
  };

  return (
    <BeeYieldPageShell className="bg-[#F9F7F2] text-neutral-900 min-h-screen overflow-x-clip">
      <SEO
        title={disease.title}
        description={disease.metaDescription}
        url={`/diseases/${disease.slug}`}
        image="/images/diseases/hive-inspection-1.png"
        modifiedTime="2026-12-23"
        type="article"
        breadcrumbs={breadcrumbs}
        faqs={disease.faqs}
        schema={techArticleSchema}
        keywords={`${disease.name}, ${disease.scientificName}, ${disease.category} bee disease, honey bee health, IPM treatment, BeeYield Apisense`}
      />

      {/* Breadcrumbs bar */}
      <div className="border-b border-amber-200/60 bg-[#F9F7F2]/95">
        <div className="container mx-auto max-w-5xl px-4 sm:px-6 py-3">
          <Breadcrumbs items={breadcrumbs} />
        </div>
      </div>

      {/* Hero Section */}
      <header className="relative overflow-x-clip border-b border-amber-200/60 bg-[#FFF9F0]">
        <div className="container mx-auto max-w-5xl px-4 sm:px-6 py-10 sm:py-14">
          <div className="flex flex-wrap items-center gap-2.5 mb-5">
            <Badge
              variant="outline"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tracking-wide ${riskStyle.badge}`}
            >
              <span className={`h-2 w-2 rounded-full ${riskStyle.dot}`} aria-hidden="true" />
              {riskStyle.label}
            </Badge>
            <Badge
              variant="outline"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${categoryStyle}`}
            >
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
              {disease.category}
            </Badge>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900">
            {disease.name}: {disease.category} Signs &amp; IPM
          </h1>
          <p className="mt-2 text-base sm:text-lg italic text-emerald-800 font-medium">
            {disease.scientificName}
          </p>
          <p className="mt-4 max-w-3xl text-sm sm:text-base leading-relaxed text-neutral-700">
            {disease.metaDescription}
          </p>

          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <Button
              size="lg"
              asChild
              className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <a href="#ipm-protocol">
                <ClipboardList className="h-4 w-4 mr-2" />
                View IPM Protocol
              </a>
            </Button>
            <Button
              size="lg"
              asChild
              className="w-full sm:w-auto sm:min-w-[220px] bg-[#25D366] hover:bg-[#1FB858] text-white font-bold shadow-sm"
            >
              <a
                href={`https://wa.me/254742004187?text=${encodeURIComponent(`Hi BeeYield Ceba AI, I suspect ${disease.name} in my hive and want to send a comb photo or 10-second hive audio for Tier 1 screening.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackWhatsAppClick(`disease_hero_${disease.slug}`, {
                    funnel_track: "colony_health",
                    disease_slug: disease.slug,
                  })
                }
              >
                <MessageCircle className="h-4 w-4 mr-2" />
                Screen Comb Photo via WhatsApp
              </a>
            </Button>
            <Button
              size="lg"
              asChild
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-white hover:bg-amber-50 text-neutral-900"
            >
              <Link to="/diseases">
                <ArrowLeft className="h-4 w-4 mr-2" />
                All Diseases &amp; Pests
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto max-w-5xl px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        {/* AEO Direct Answer */}
        <section
          aria-labelledby="aeo-direct-answer"
          className="rounded-2xl border border-emerald-200 bg-white p-4 sm:p-8 shadow-xs"
        >
          <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold uppercase tracking-wider mb-2">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Quick Clinical Summary
          </div>
          <h2
            id="aeo-direct-answer"
            className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900"
          >
            What is {disease.name} and how do you treat it?
          </h2>
          <p
            data-aeo-summary="true"
            className="mt-3 text-sm sm:text-base leading-relaxed text-neutral-700"
          >
            {disease.summaryAnswer}
          </p>
        </section>

        {/* Semantic Diagnostic Table */}
        <section aria-labelledby="diagnostic-reference">
          <div className="flex items-center gap-2.5 mb-4">
            <Microscope className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2
              id="diagnostic-reference"
              className="text-2xl font-bold tracking-tight text-neutral-900"
            >
              {disease.name}: Field Signs, Detection &amp; Treatment Matrix
            </h2>
          </div>

          <div className="overflow-hidden rounded-2xl border border-amber-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  Diagnostic characteristics, detection methods, treatment, prevention, and transmission for {disease.name}
                </caption>
                <thead className="bg-amber-50/80 border-b border-amber-200/70">
                  <tr>
                    <th
                      scope="col"
                      className="py-3.5 px-5 text-xs font-semibold uppercase tracking-wider text-amber-950 w-44 sm:w-52"
                    >
                      Clinical Criterion
                    </th>
                    <th
                      scope="col"
                      className="py-3.5 px-5 text-xs font-semibold uppercase tracking-wider text-amber-950"
                    >
                      Verified Guidance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {diagnosticRows.map((row) => (
                    <tr
                      key={row.label}
                      className="hover:bg-[#F9F7F2]/60 transition-colors"
                    >
                      <th
                        scope="row"
                        className="py-4 px-4 sm:px-5 text-sm font-semibold text-neutral-900 align-top min-w-[130px]"
                      >
                        {row.label}
                      </th>
                      <td className="py-4 px-4 sm:px-5 text-sm sm:text-[15px] leading-relaxed text-neutral-700">
                        {row.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Public Zero-Login Varroa Wash Interpreter (Unlocked on Varroa & DWV Guides!) */}
        {(disease.slug === "varroa-destructor" || disease.slug === "deformed-wing-virus") && (
          <section aria-label="Interactive COLOSS Varroa Wash Calculator" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                Free Tier 2 COLOSS Tool · No Login Required
              </span>
              <span className="text-xs text-neutral-600">
                East African thresholds: 3.0% year-round · 2.0% pre-flow
              </span>
            </div>
            <VarroaWashInterpreter />
          </section>
        )}

        {/* Tier 1 AI Screening → Tier 2 COLOSS Triage Conversion Card */}
        <TopicConversionRail
          context={{
            routeType: "disease",
            slug: disease.slug,
            title: disease.name,
          }}
          placement="verdict_strip"
          variant="full"
        />

        {/* Step-by-step IPM Protocol */}
        <section
          id="ipm-protocol"
          aria-labelledby="ipm-protocol-heading"
          className="rounded-2xl border border-amber-200/80 bg-white p-4 sm:p-8 shadow-xs"
        >
          <div className="flex items-center gap-2.5 mb-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2
              id="ipm-protocol-heading"
              className="text-2xl font-bold tracking-tight text-neutral-900"
            >
              {disease.name} Step-by-Step IPM Protocol
            </h2>
          </div>
          <p className="text-sm text-neutral-600 mb-6">
            Follow these verified field actions in order when {disease.name} is suspected inside a colony.
          </p>

          <ol className="space-y-4">
            {disease.steps.map((step, idx) => (
              <li
                key={`${disease.slug}-step-${idx}`}
                className="flex items-start gap-4 rounded-xl border border-emerald-100 bg-[#F9F7F2]/70 p-4"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-bold text-white">
                  {idx + 1}
                </span>
                <div className="pt-0.5">
                  <p className="text-sm sm:text-base font-semibold text-neutral-900">
                    {step}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Early IoT & AI Detection Card */}
        <section
          aria-labelledby="iot-detection-heading"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-5 sm:p-8 text-neutral-900 shadow-xs"
        >
          <div className="flex flex-wrap items-center gap-2 text-emerald-800 text-xs font-semibold uppercase tracking-wider mb-3">
            <Radio className="h-4 w-4" aria-hidden="true" />
            Early IoT &amp; AI Detection
          </div>
          <h2
            id="iot-detection-heading"
            className="text-2xl font-bold tracking-tight text-neutral-900"
          >
            How Apisense, BeeVision &amp; BeeSound Catch {disease.name} Early
          </h2>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-neutral-700 max-w-3xl">
            {disease.sensorSignature}
          </p>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="flex items-center gap-2 rounded-xl bg-white border border-emerald-200/80 px-3.5 py-2.5 text-neutral-900 shadow-2xs">
              <Cpu className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Apisense In-Hive Telemetry</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white border border-emerald-200/80 px-3.5 py-2.5 text-neutral-900 shadow-2xs">
              <Activity className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>BeeSound Acoustic AI</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white border border-emerald-200/80 px-3.5 py-2.5 text-neutral-900 shadow-2xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>BeeVision Frame Screening</span>
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Button
              size="lg"
              asChild
              className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
            >
              <Link to="/technology">
                Explore BeeYield Sensors
                <ArrowRight className="h-4 w-4 ml-2" />
              </Link>
            </Button>
            <Button
              size="lg"
              asChild
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50"
            >
              <Link to="/diseases">Back to Disease Hub</Link>
            </Button>
          </div>
        </section>

        {/* East Africa Field Context */}
        <section
          aria-labelledby="east-africa-heading"
          className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 sm:p-8"
        >
          <div className="flex items-center gap-2 text-amber-900 text-xs font-semibold uppercase tracking-wider mb-2">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Kenya &amp; East Africa Field Context
          </div>
          <h2
            id="east-africa-heading"
            className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900"
          >
            {disease.name} in Kenya &amp; East African {disease.category} Risk Seasons
          </h2>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-neutral-700">
            {disease.eastAfricaNotes}
          </p>
        </section>

        {/* Differential Diagnosis & Related Field Guide */}
        <section aria-labelledby="differential-heading" className="space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
              <h2
                id="differential-heading"
                className="text-2xl font-bold tracking-tight text-neutral-900"
              >
                Conditions Often Confused With {disease.name}
              </h2>
            </div>
            <Link
              to="/diseases"
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
            >
              All Bee Diseases &amp; IPM Guides
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {differentialDiseases.map((sibling) => {
              const siblingRisk = RISK_STYLES[sibling.riskLevel];
              return (
                <Link
                  key={sibling.slug}
                  to={`/diseases/${sibling.slug}`}
                  className="group flex flex-col rounded-2xl border border-amber-200/70 bg-white p-5 shadow-xs transition-all hover:border-emerald-400 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-semibold text-neutral-500">
                      {sibling.category}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-semibold rounded-full px-2 py-0.5 ${siblingRisk.badge}`}
                    >
                      {sibling.riskLevel}
                    </Badge>
                  </div>
                  <h3 className="text-base font-bold text-neutral-900 group-hover:text-emerald-800 transition-colors">
                    {sibling.name}
                  </h3>
                  <p className="mt-1 text-xs italic text-neutral-500">
                    {sibling.scientificName}
                  </p>
                  <p className="mt-3 text-xs sm:text-sm text-neutral-600 line-clamp-3 flex-1">
                    {sibling.signs}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    Compare guide
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Related Blog Link */}
          <Link
            to={`/blogs/${disease.relatedBlogSlug}`}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-xs transition-colors hover:border-emerald-400 hover:bg-emerald-50/30"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Related Field Journal Article
                </p>
                <p className="mt-0.5 text-base font-bold text-neutral-900">
                  {disease.relatedBlogTitle}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 shrink-0">
              Read article
              <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

        </section>
      </div>

      {/* FAQ Section mirrored 1:1 with SEO JSON-LD */}
      <PageFaqSection
        id="disease-faq"
        heading={`${disease.name} FAQs`}
        subheading={`Clear, field-ready answers on identifying, managing, and preventing ${disease.name}.`}
        faqs={disease.faqs}
      />

      {/* Bottom CTA */}
      <section className="border-t border-amber-200/60 bg-white py-12 sm:py-16">
        <div className="container mx-auto max-w-4xl px-4 sm:px-6 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Need Field Support for Suspected {disease.name}?
          </h2>
          <p className="mt-3 text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
            Explore our complete honey bee disease hub or talk directly with BeeYield, your partner in pollination, about sensor deployment and colony health support.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              size="lg"
              asChild
              className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Link to="/contact">Contact BeeYield Team</Link>
            </Button>
            <Button
              size="lg"
              asChild
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-[#F9F7F2] hover:bg-amber-50 text-neutral-900"
            >
              <Link to="/diseases">Explore All Bee Diseases</Link>
            </Button>
          </div>
        </div>
      </section>
      <MobileOrganicStickyBar
        context={{
          routeType: "disease",
          slug: disease.slug,
          title: disease.name,
        }}
      />
    </BeeYieldPageShell>
  );
}
