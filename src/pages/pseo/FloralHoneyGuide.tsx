import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Droplets,
  Flower2,
  HeartHandshake,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  ThermometerSnowflake,
  TreePine,
} from "lucide-react";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import SEO from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getFloralHoneyPseoBySlug,
  HONEY_PACK_PRICES,
  HONEY_RETAIL_KES_PER_KG,
  LEDGER_TOTAL_BATCHES,
  LEDGER_TOTAL_KG,
  type FloralHoneyPseoPage,
} from "@/data/pseo/honeyFloralPseo";
import NotFound from "@/pages/NotFound";
import { useCart } from "@/contexts/CartContext";
import { TopicConversionRail } from "@/components/conversion/TopicConversionRail";
import { MobileOrganicStickyBar } from "@/components/conversion/MobileOrganicStickyBar";
import { trackAddToCart, trackCtaClick } from "@/lib/analytics";
import { toast } from "sonner";

export default function FloralHoneyGuide() {
  const { floral: floralParam } = useParams<{ floral: string }>();
  const { addToCart, openCart } = useCart();
  const floral = getFloralHoneyPseoBySlug(floralParam);

  const breadcrumbs = useMemo(() => {
    if (!floral) return [];
    return [
      { name: "Home", path: "/" },
      { name: "Traceable Honey", path: "/honey" },
      { name: floral.floralName, path: `/honey/${floral.slug}` },
    ];
  }, [floral]);

  const siblingFlorals = useMemo(() => {
    if (!floral) return [];
    return floral.relatedFloralSlugs
      .map((slug) => getFloralHoneyPseoBySlug(slug))
      .filter((item): item is FloralHoneyPseoPage => Boolean(item));
  }, [floral]);

  const pageSchemas = useMemo(() => {
    if (!floral) return undefined;
    const productSchema = {
      "@type": "Product",
      "@id": `https://www.beeyield.com/honey/${floral.slug}#product`,
      name: `BeeYield ${floral.floralName}`,
      description: floral.metaDescription,
      url: `https://www.beeyield.com/honey/${floral.slug}`,
      image: "https://www.beeyield.com/og-image.png",
      brand: {
        "@type": "Brand",
        name: "BeeYield",
      },
      manufacturer: {
        "@type": "Organization",
        name: "BeeYield",
        slogan: "Your partner in pollination",
        url: "https://www.beeyield.com",
      },
      category: "Raw Kenyan Honey",
      offers: HONEY_PACK_PRICES.map((pack) => ({
        "@type": "Offer",
        name: `${floral.floralName} (${pack.weightLabel})`,
        priceCurrency: "KES",
        price: pack.priceKes,
        availability: "https://schema.org/InStock",
        url: "https://www.beeyield.com/shop",
        seller: {
          "@type": "Organization",
          name: "BeeYield",
          url: "https://www.beeyield.com",
        },
      })),
    };

    return [productSchema];
  }, [floral]);

  if (!floral) {
    return <NotFound />;
  }

  return (
    <BeeYieldPageShell className="min-h-screen bg-[#FFF9F0] text-neutral-900 p-0 overflow-x-clip">
      <SEO
        title={floral.title}
        description={floral.metaDescription}
        url={`/honey/${floral.slug}`}
        modifiedTime={floral.updatedAt}
        image="/og-image.png"
        imageAlt={`${floral.floralName} cold-extracted and QR-verified in Kibwezi, Kenya by BeeYield`}
        breadcrumbs={breadcrumbs}
        faqs={floral.faqs}
        schema={pageSchemas}
      />

      {/* Hero Section */}
      <header className="relative overflow-x-clip bg-[#FFF9F0] border-b border-amber-200/70 py-10 md:py-16">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />

          <div className="grid gap-10 lg:grid-cols-12 lg:gap-12 items-start">
            <div className="lg:col-span-8 space-y-5 min-w-0">
              <Badge className="bg-amber-100 text-amber-950 border border-amber-300/80 rounded-full px-3.5 py-1 text-xs font-semibold">
                HoneyTrace QR Origin • Kibwezi, Kenya
              </Badge>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-neutral-900">
                {floral.h1}
              </h1>

              <p className="text-base sm:text-lg text-neutral-700 leading-relaxed max-w-3xl">
                {floral.originStory}
              </p>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-amber-200 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-neutral-900 shadow-2xs">
                  <ThermometerSnowflake className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Cold-Spun &lt;35 C</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-amber-200 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-neutral-900 shadow-2xs">
                  <Droplets className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>&lt;18% Moisture (16.8% 2026 Avg)</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-emerald-200 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-emerald-900 shadow-2xs">
                  <HeartHandshake className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>50/50 Ethical Harvest Rule</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm"
                  asChild
                >
                  <Link to="/shop">
                    <ShoppingBag className="mr-2 h-4 w-4" aria-hidden="true" />
                    Order Raw Honey (KES 1,000/kg)
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full sm:w-auto sm:min-w-[210px] border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
                  asChild
                >
                  <Link to="/traceability">
                    <QrCode className="mr-2 h-4 w-4" aria-hidden="true" />
                    Verify Batch QR Code
                  </Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-4 min-w-0">
              <Card className="border-amber-200/80 bg-white shadow-sm">
                <CardContent className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
                    <Flower2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Floral Origin Snapshot
                  </div>
                  <dl className="space-y-3 text-sm">
                    <div className="border-b border-amber-100 pb-2.5">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Harvest Region
                      </dt>
                      <dd className="mt-1 font-medium text-neutral-900">{floral.harvestRegion}</dd>
                    </div>
                    <div className="border-b border-amber-100 pb-2.5">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Color Grade
                      </dt>
                      <dd className="mt-1 font-medium text-neutral-900">{floral.colorGradeRange}</dd>
                    </div>
                    <div className="border-b border-amber-100 pb-2.5">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Ledger Attribution
                      </dt>
                      <dd className="mt-1 font-semibold text-emerald-800">
                        {floral.isOrchardCorridorProfile
                          ? `Seasonal co-forage across ${LEDGER_TOTAL_KG.toFixed(1)} kg / ${LEDGER_TOTAL_BATCHES} batches`
                          : `${floral.standaloneKg.toFixed(1)} kg standalone (${floral.standaloneBatches} batches)${
                              floral.sharedCoforageKg > 0
                                ? ` + ${floral.sharedCoforageKg.toFixed(1)} kg shared 2024 co-forage`
                                : ""
                            }`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Primary Botanical Sources
                      </dt>
                      <dd className="mt-1.5 space-y-1 text-neutral-800">
                        {floral.botanicalSources.map((source) => (
                          <div key={source} className="flex items-start gap-1.5 text-xs sm:text-sm">
                            <CheckCircle2
                              className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{source}</span>
                          </div>
                        ))}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </header>

      {/* Atomic AEO Answer + Sensory & Purity Details */}
      <section
        className="py-12 sm:py-16 bg-white border-b border-amber-200/40"
        aria-labelledby="floral-aeo-heading"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="rounded-2xl border border-emerald-200/80 bg-[#F9F7F2] p-5 sm:p-8 shadow-xs">
            <h2
              id="floral-aeo-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 mb-3"
            >
              What makes BeeYield {floral.floralName} traceable and pure?
            </h2>
            <p
              data-aeo-summary="true"
              className="text-base sm:text-lg text-neutral-700 leading-relaxed"
            >
              {floral.aeoAnswer}
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <Card className="border-amber-200/70 bg-[#FAFAF8] shadow-2xs">
              <CardContent className="p-5 space-y-2">
                <h3 className="font-bold text-neutral-900 text-base">Flavor &amp; Aroma</h3>
                <p className="text-sm text-neutral-700 leading-relaxed">{floral.flavorAndAroma}</p>
              </CardContent>
            </Card>
            <Card className="border-amber-200/70 bg-[#FAFAF8] shadow-2xs">
              <CardContent className="p-5 space-y-2">
                <h3 className="font-bold text-neutral-900 text-base">Natural Crystallization</h3>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  {floral.crystallizationProfile}
                </p>
              </CardContent>
            </Card>
            <Card className="border-emerald-200/70 bg-[#F9F7F2] shadow-2xs">
              <CardContent className="p-5 space-y-2">
                <h3 className="font-bold text-neutral-900 text-base">50/50 Ethical Reserve</h3>
                <p className="text-sm text-neutral-700 leading-relaxed">{floral.ethicalRule}</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Verified YEAR_PLANS Ledger Table */}
      <section
        className="py-12 sm:py-16 bg-[#F9F7F2] border-b border-amber-200/40"
        aria-labelledby="harvest-ledger-heading"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verified 2020 to 2026 Kibwezi Ledger ({LEDGER_TOTAL_KG.toFixed(1)} kg /{" "}
              {LEDGER_TOTAL_BATCHES} Batches)
            </div>
            <h2
              id="harvest-ledger-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900"
            >
              Season-by-Season Harvest Attribution
            </h2>
            <p className="text-sm sm:text-base text-neutral-700">{floral.attributionSummary}</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-amber-200/80 bg-white shadow-xs">
            <table className="w-full text-left border-collapse text-sm">
              <caption className="sr-only">
                Canonical Kibwezi harvest seasons associated with {floral.floralName}
              </caption>
              <thead>
                <tr className="bg-amber-50/90 border-b border-amber-200/70 text-neutral-900">
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Season
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Ledger Honey Type
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Weight
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Batches
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Color Grade
                  </th>
                  <th scope="col" className="py-3.5 px-4 font-bold">
                    Attribution Note
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 text-neutral-700">
                {floral.seasonRecords.map((rec, idx) => (
                  <tr
                    key={`${floral.slug}-${rec.year}`}
                    className={idx % 2 === 1 ? "bg-[#FAFAF8]" : "bg-white"}
                  >
                    <th scope="row" className="py-3.5 px-4 font-bold text-neutral-900">
                      {rec.year}
                    </th>
                    <td className="py-3.5 px-4 font-medium text-neutral-900">{rec.honeyType}</td>
                    <td className="py-3.5 px-4 font-semibold text-emerald-800 whitespace-nowrap">
                      {rec.totalKg.toFixed(1)} kg
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{rec.batchesCount}</td>
                    <td className="py-3.5 px-4">{rec.colorGrade}</td>
                    <td className="py-3.5 px-4 text-xs sm:text-sm">{rec.attributionLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pack Pricing & Purity Standards */}
      <section className="py-12 sm:py-16 bg-white border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-1">
                Direct Retail Benchmark ({`KES ${HONEY_RETAIL_KES_PER_KG.toLocaleString("en-KE")}/kg`})
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                Pack Sizes &amp; Transparent KES Pricing
              </h2>
            </div>

            <div className="overflow-x-auto rounded-xl border border-amber-200/80 bg-white shadow-2xs">
              <table className="w-full text-left border-collapse text-sm">
                <caption className="sr-only">
                  BeeYield raw honey pack sizes and Kenyan Shilling pricing
                </caption>
                <thead>
                  <tr className="bg-emerald-50/80 border-b border-amber-200/60 text-neutral-900">
                    <th scope="col" className="py-3 px-4 font-bold">
                      Pack Size
                    </th>
                    <th scope="col" className="py-3 px-4 font-bold">
                      Net Weight
                    </th>
                    <th scope="col" className="py-3 px-4 font-bold">
                      Retail Price
                    </th>
                    <th scope="col" className="py-3 px-4 font-bold">
                      Verification
                    </th>
                    <th scope="col" className="py-3 px-4 font-bold text-right">
                      Direct Order
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100 text-neutral-700">
                  {HONEY_PACK_PRICES.map((pack) => (
                    <tr key={pack.weightLabel}>
                      <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">
                        {pack.weightLabel}
                      </th>
                      <td className="py-3.5 px-4">{pack.grams} g</td>
                      <td className="py-3.5 px-4 font-bold text-emerald-800">
                        {pack.formattedPrice}
                      </td>
                      <td className="py-3.5 px-4 text-xs sm:text-sm">
                        HoneyTrace QR + Batch ID
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            const variantKey = pack.grams >= 1000 ? "1kg" : `${pack.grams}g`;
                            addToCart({
                              productId: `floral-${floral.slug}-${variantKey}`,
                              variantId: variantKey,
                              name: `${floral.floralName} (${pack.weightLabel})`,
                              description: "Cold-extracted <35 °C · HoneyTrace QR verified · VAT inclusive",
                              size: variantKey,
                              price: pack.priceKes,
                              quantity: 1,
                              image: "/images/honey-jar-500g.jpg",
                              badge: "QR Verified",
                              category: "honey",
                            });
                            trackAddToCart(
                              {
                                item_id: `floral-${floral.slug}-${variantKey}`,
                                item_name: `${floral.floralName} (${pack.weightLabel})`,
                                item_category: "honey",
                                item_variant: variantKey,
                                price: pack.priceKes,
                                quantity: 1,
                              },
                              "KES"
                            );
                            trackCtaClick(`floral_add_cart_${variantKey}`, "/checkout", `floral_guide_${floral.slug}`);
                            toast.success(`Added ${floral.floralName} (${pack.weightLabel}) to cart`);
                            openCart();
                          }}
                          className="h-8 rounded-lg bg-beeyield-green hover:bg-beeyield-green-dark text-white text-xs font-bold"
                        >
                          Add to Cart
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Inline HoneyTrace Verifier + Express Pack Conversion Rail */}
            <TopicConversionRail
              context={{
                routeType: "floral_honey",
                slug: floral.slug,
                title: floral.floralName,
              }}
              placement="verdict_strip"
              variant="full"
            />

            <div className="rounded-xl border border-amber-200/70 bg-[#FFF9F0] p-5 space-y-3">
              <h3 className="font-bold text-neutral-900 text-lg">
                Purity, Extraction &amp; Culinary Notes
              </h3>
              <p className="text-sm text-neutral-700 leading-relaxed">
                {floral.purityAndTraceability}
              </p>
              <ul className="space-y-2 pt-1">
                {floral.culinaryAndWellnessUses.map((use) => (
                  <li key={use} className="flex items-start gap-2 text-sm text-neutral-800">
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{use}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <Card className="border-emerald-200 bg-[#F9F7F2] shadow-xs">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs uppercase tracking-wider">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>HoneyTrace QR Verification</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900">
                  Verify Any Jar Before You Open It
                </h3>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Enter any printed batch code (such as <code>BEE-2026-01-0420</code>) or scan the tamper-evident label on our Traceability hub to confirm harvest date, Kibwezi apiary origin, and refractometer moisture reading.
                </p>
                <div className="flex flex-col gap-2.5 pt-1">
                  <Button
                    size="lg"
                    className="w-full bg-emerald-700 hover:bg-emerald-800 text-white"
                    asChild
                  >
                    <Link to="/traceability">
                      Verify Batch at HoneyTrace
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
                    asChild
                  >
                    <Link to="/shop">Shop Raw Honey Packs</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-200/80 bg-[#FAFAF8] shadow-xs">
              <CardContent className="p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs uppercase tracking-wider">
                  <TreePine className="h-4 w-4" aria-hidden="true" />
                  <span>Native Forage &amp; Project Panda Miti</span>
                </div>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Every raw honey jar supports BeeYield&apos;s dryland tree restoration in Makueni (2,500+ native Acacia, Mukau, and Moringa trees planted toward 45,000) while leaving 50% of capped honey reserves inside every hive.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to="/panda-miti"
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-700 hover:text-white transition-colors"
                  >
                    Explore Project Panda Miti
                  </Link>
                  <Link
                    to="/honey"
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition-colors"
                  >
                    All Raw Honey Origins
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Sibling Floral Varieties & Authoritative Citations */}
      <section className="py-12 sm:py-16 bg-[#F9F7F2] border-b border-amber-200/40">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-neutral-900">
                Explore Other Kenyan Floral Origins
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Compare harvest seasons, color grades, and botanical notes across BeeYield's verified ledger.
              </p>
            </div>
            <Link
              to="/honey"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
            >
              Back to Traceable Honey Hub
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {siblingFlorals.map((sibling) => (
              <Link
                key={sibling.slug}
                to={`/honey/${sibling.slug}`}
                className="group rounded-xl border border-amber-200/80 bg-white p-5 shadow-2xs hover:border-emerald-500 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-amber-800">
                    {sibling.colorGradeRange}
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900 group-hover:text-emerald-800 transition-colors">
                    {sibling.floralName}
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {sibling.isOrchardCorridorProfile
                      ? "Seasonal tropical blossom notes across our 843.0 kg pure honey ledger"
                      : `${sibling.standaloneKg.toFixed(1)} kg standalone (${sibling.standaloneBatches} batches)`}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                  View floral profile
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>

          <Link
            to={`/blogs/${floral.relatedBlogSlug}`}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-xs hover:border-emerald-400 transition-colors"
          >
            <div className="flex items-start gap-3">
              <BookOpen className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Recommended Honey &amp; Traceability Article
                </p>
                <p className="text-base font-bold text-neutral-900 mt-0.5">
                  {floral.relatedBlogTitle}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 shrink-0">
              Read article
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>

        </div>
      </section>

      {/* FAQ Section mirrored 1:1 with JSON-LD */}
      <PageFaqSection
        id="floral-faq"
        heading={`${floral.floralName} FAQs`}
        subheading="Verified answers on floral harvest weights, cold extraction, moisture testing, and KES pack pricing."
        faqs={floral.faqs}
        className="bg-white"
      />

      {/* Final CTA */}
      <section className="py-12 sm:py-16 bg-[#FFF9F0] border-t border-amber-200/70 text-neutral-900">
        <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Taste Pure QR-Verified Kibwezi Honey
          </h2>
          <p className="text-sm sm:text-base text-neutral-700 max-w-2xl mx-auto leading-relaxed">
            Every jar supports BeeYield, your partner in pollination, keeping 50% of honey reserves inside Kibwezi hives while funding dryland tree restoration.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Button
              size="lg"
              className="w-full sm:w-auto sm:min-w-[200px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              asChild
            >
              <Link to="/shop">
                Order Raw Honey
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-amber-300 bg-white text-neutral-900 hover:bg-amber-50"
              asChild
            >
              <Link to="/traceability">Verify a Jar Batch Code</Link>
            </Button>
          </div>
        </div>
      </section>
      <MobileOrganicStickyBar
        context={{
          routeType: "floral_honey",
          slug: floral.slug,
          title: floral.floralName,
        }}
      />
    </BeeYieldPageShell>
  );
}
