import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Droplets,
  Flower2,
  HeartHandshake,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  ThermometerSnowflake,
} from "lucide-react";
import { FLORAL_HONEY_PSEO_PAGES } from "@/data/pseo/honeyFloralPseo";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HoneyBrandPartnerSection } from "@/components/honey/HoneyBrandPartnerSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const CONSUMER_TRUST_ITEMS = [
  {
    icon: ThermometerSnowflake,
    title: "<35 °C Cold-Extracted",
    detail: "Unheated & unfiltered to preserve raw enzymes, pollen & aroma",
  },
  {
    icon: Droplets,
    title: "<18% Moisture (16.8% Avg)",
    detail: "Export Grade A vs. Codex CXS 12-1981 & KEBS KS EAS 36:2020 (≤20.0%)",
  },
  {
    icon: HeartHandshake,
    title: "50/50 Bee-First Rule",
    detail: "50% left inside the hive so bees eat first; 100% synthetic-miticide-free",
  },
  {
    icon: ShieldCheck,
    title: "843.0 kg / 423 Verified Batches",
    detail: "2020–2026 Kibwezi ledger; HoneyTrace QR verification on every jar",
  },
];

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "How does BeeYield prove its Kenyan honey is 100% pure and unadulterated?",
    answer:
      "Every jar carries a batch code verifiable at https://www.beeyield.com/traceability showing the exact Kibwezi apiary, floral source, harvest date, refractometer moisture below 18%, and cold-extraction record below 35 °C.",
  },
  {
    question: "What is BeeYield's 50/50 Ethical Harvest Rule?",
    answer:
      "We harvest at most half of a colony's surplus honey and always leave the other half for the bees first. This protects colony nutrition and survival through East Africa's dry season.",
  },
  {
    question: "Why does BeeYield cold-extract honey below 35 °C?",
    answer:
      "Wild beehive brood temperatures stay around 34 to 36 °C. Keeping extraction below 35 °C preserves natural enzymes, pollen grains, aroma compounds, and floral flavor without heat damage or ultrafiltration.",
  },
  {
    question: "Where is BeeYield single-origin raw honey harvested?",
    answer:
      "BeeYield raw honey is harvested in Kibwezi and Makueni County, Kenya, across indigenous acacia, wildflower, and orchard forage corridors managed by registered smallholder beekeepers.",
  },
  {
    question: "Does BeeYield honey crystallize over time, and is that normal?",
    answer:
      "Yes. Natural crystallization is a normal sign of raw, unheated honey that retains natural glucose and fine pollen. Place the sealed jar in a bowl of warm water (below 40 °C) to return it gently to a liquid state.",
  },
  {
    question: "How does buying traceable honey support Kenyan beekeepers and farms?",
    answer:
      "Each verified jar is linked to a registered apiary and farmer record, giving smallholder beekeepers fair, transparent market access while keeping healthy pollinator colonies active near local food crops.",
  },
  {
    question: "Can businesses and retailers order branded or wholesale traceable honey?",
    answer:
      "Yes. Brands, hospitality groups, and retailers can partner with BeeYield through our branded hive and wholesale supply programme, with every batch carrying QR-verified origin records for customers.",
  },
  {
    question: "How do I scan and verify a HoneyTrace QR code on my jar?",
    answer:
      "Point your smartphone camera at the QR label on the jar or enter the printed batch code (such as BEE-2026-01-0420) on our Traceability page. No mobile app download is required.",
  },
];

import { useCart } from "@/contexts/CartContext";
import { trackAddToCart, trackCtaClick } from "@/lib/analytics";
import { toast } from "sonner";

const QUICK_HONEY_PACKS = [
  {
    id: "kibwezi-raw-250g",
    variantId: "250g",
    name: "Kibwezi Raw Acacia Honey",
    size: "250g",
    price: 250,
    badge: "Taster Jar",
    note: "Cold-extracted <35 °C · VAT inclusive",
  },
  {
    id: "kibwezi-raw-500g",
    variantId: "500g",
    name: "Kibwezi Raw Acacia Honey",
    size: "500g",
    price: 500,
    badge: "Most Popular",
    note: "QR-verified batch · VAT inclusive",
  },
  {
    id: "kibwezi-raw-1kg",
    variantId: "1kg",
    name: "Kibwezi Raw Acacia Honey",
    size: "1kg",
    price: 1000,
    badge: "Family Value",
    note: "KES 1,000/kg · VAT inclusive",
  },
  {
    id: "kibwezi-family-3kg",
    variantId: "1kg",
    name: "Family Reserve (3 × 1kg)",
    size: "3 × 1kg",
    price: 2750,
    quantity: 1,
    badge: "Save KES 250 · Free Delivery",
    note: "Free nationwide delivery · VAT inclusive",
  },
];

const HoneyLanding = () => {
  const { addToCart, openCart } = useCart();

  const handleQuickAddPack = (pack: (typeof QUICK_HONEY_PACKS)[number]) => {
    addToCart({
      productId: pack.id,
      variantId: pack.variantId,
      name: pack.name,
      description: pack.note,
      size: pack.size,
      price: pack.price,
      quantity: 1,
      image: "/images/honey-jar-500g.jpg",
      badge: pack.badge,
      category: "honey",
    });
    trackAddToCart({
      item_id: pack.id,
      item_name: pack.name,
      item_category: "honey",
      item_variant: pack.size,
      price: pack.price,
      quantity: 1,
    }, "KES");
    trackCtaClick(`quick_add_${pack.size}`, "/checkout", "honey_landing_shelf");
    toast.success(`Added ${pack.name} (${pack.size}) to cart`);
    openCart();
  };
  return (
    <BeeYieldPageShell className="bg-[#FFF9F0] text-neutral-900 selection:bg-beeyield-gold/30 overflow-x-clip p-0 md:p-0 -m-4 md:-m-6">
      <SEO
        title="Traceable Kenyan Raw Honey & Hive Shares"
        description="Discover Kenyan honey traceability & benefits with BeeYield raw honey: cold-extracted <35 °C, <18% moisture, 50/50 bee-first rule, QR-verified in Kibwezi."
        keywords="Kenyan honey traceability, traceable honey benefits, Kenyan honey benefits, HoneyTrace QR, traceable raw honey Kenya, pure Kenyan honey, Kibwezi acacia honey, 50/50 ethical honey harvest, branded hive programme, BeeYield"
        url="/honey"
        modifiedTime="2026-12-21"
        image="/og-image.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Traceable Honey", path: "/honey" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: "BeeYield Traceable Raw Kenyan Honey",
          description:
            "Pure single-origin raw Kenyan honey cold-extracted below 35 °C under the 50/50 ethical rule, with QR-verified hive-to-jar traceability.",
          brand: { "@type": "Brand", name: "BeeYield" },
          url: "https://www.beeyield.com/honey",
          image: "https://www.beeyield.com/og-image.png",
          offers: {
            "@type": "AggregateOffer",
            url: "https://www.beeyield.com/shop",
            priceCurrency: "KES",
            lowPrice: 250,
            highPrice: 1000,
            offerCount: 3,
            availability: "https://schema.org/InStock",
          },
        }}
      />

      {/* Consumer Raw Honey Hero & Trust Bar */}
      <section className="pt-8 sm:pt-12 pb-12 sm:pb-16 bg-gradient-to-b from-[#FFF9F0] via-[#FFFBF4] to-white border-b border-amber-200/70">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Traceable Honey", path: "/honey" },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-4 min-w-0">
              <Badge className="bg-amber-100 text-amber-900 border border-amber-300/80 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
                100% Pure Raw Kenyan Honey · HoneyTrace QR Verified
              </Badge>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-neutral-900 leading-[1.08]">
                Pure Raw Kenyan Honey,{" "}
                <span className="text-beeyield-green">
                  Verified from Kibwezi Hive to Jar
                </span>
              </h1>
              <p
                data-aeo-summary="true"
                className="text-base sm:text-lg text-neutral-700 font-normal max-w-2xl leading-relaxed"
              >
                From BeeYield, your partner in pollination: single-origin raw honey from Kibwezi
                and Makueni County, totaling 843.0 kg across 423 verified batches (2020 to 2026),
                cold-extracted below 35 °C with Export Grade A moisture under 18% (16.8% 2026
                average vs. Codex CXS 12-1981 &amp; KEBS KS EAS 36:2020 &le;20.0% ceiling),
                harvested under our 50/50 bee-first rule and 100% synthetic-miticide-free organic IPM.
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                <Button
                  asChild
                  size="lg"
                  className="w-full h-12 justify-center bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shadow-md shadow-beeyield-green/20"
                >
                  <Link to="/shop">
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span>Shop Raw Honey</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  className="w-full h-12 justify-center bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-md shadow-amber-600/20"
                >
                  <Link to="/traceability">
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>Verify a Jar</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </Link>
                </Button>
              </div>
              <a
                href="#honey-partner-program"
                className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-neutral-600 hover:text-beeyield-green transition-colors py-1"
              >
                <span>Retailer or food brand? Explore Brand Partner Programme</span>
                <ArrowDown className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>

          {/* 4-Badge Purity & Verification Trust Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 pt-2">
            {CONSUMER_TRUST_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-xs flex items-start gap-3"
                >
                  <div className="h-9 w-9 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-neutral-900 leading-snug">
                      {item.title}
                    </p>
                    <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Direct-to-Cart Verified Raw Honey Shelf (Placed BEFORE B2B Partner Section for Consumer Buyers) */}
      <section className="py-10 sm:py-12 bg-white border-b border-amber-200/70">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Direct From Kibwezi · Guest M-Pesa Express Checkout
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                Order Verified Raw Honey (VAT-Inclusive Pricing)
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 mt-1">
                No account required · Free pickup in Nairobi, Mombasa &amp; Kisumu · Free delivery on orders KES 2,500+
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="border-amber-300 shrink-0">
              <Link to="/shop" onClick={() => trackCtaClick("view_full_shop", "/shop", "honey_landing_shelf")}>
                View Full Shop <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {QUICK_HONEY_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="rounded-2xl border border-amber-200/80 bg-[#FAF9F5] p-5 flex flex-col justify-between gap-4 hover:border-beeyield-green/60 transition-colors"
              >
                <div className="space-y-2">
                  <Badge className="bg-amber-100 text-amber-900 border border-amber-300/70 text-[11px] font-bold">
                    {pack.badge}
                  </Badge>
                  <h3 className="font-bold text-base text-neutral-900">{pack.name}</h3>
                  <p className="text-xs text-neutral-600">{pack.size} · {pack.note}</p>
                  <p className="text-2xl font-extrabold text-beeyield-green">
                    KES {pack.price.toLocaleString()}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => handleQuickAddPack(pack)}
                  className="w-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Add to Cart
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <HoneyBrandPartnerSection />

      {/* P4: Single-Origin & Floral Honey Hubs */}
      <section
        id="floral-honey-hubs"
        className="py-14 sm:py-16 bg-[#F9F7F2] border-t border-amber-200/70"
      >
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl space-y-2">
              <Badge className="bg-amber-100 text-amber-900 border border-amber-300/80 px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                Single-Origin Profiles · {FLORAL_HONEY_PSEO_PAGES.length} Floral Hubs
              </Badge>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                Single-Origin &amp; <span className="text-beeyield-green">Floral Honey Guides</span>
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                Inspect seasonal Kibwezi harvest ledgers, botanical forage sources, and KES 1,000/kg jar pricing across each verified origin.
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className="border-amber-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green shrink-0"
            >
              <Link to="/traceability">
                Verify Any Batch Code <ArrowRight className="w-4 h-4 ml-1" />
              </Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FLORAL_HONEY_PSEO_PAGES.map((origin) => (
              <Link
                key={origin.slug}
                to={`/honey/${origin.slug}`}
                className="group rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                      <Flower2 className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold text-beeyield-green">
                      {origin.isOrchardCorridorProfile
                        ? "Orchard Corridor"
                        : `${origin.standaloneKg.toFixed(1)} kg Verified`}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                    {origin.floralName}
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed line-clamp-2">
                    {origin.colorGradeRange}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  Read Origin Ledger <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-14 sm:py-20 bg-white border-t border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
          <ComparisonTable
            id="honey-purity-comparison"
            caption="BeeYield QR-Verified Raw Honey vs. Unverified Bulk Honey"
            subtext="Direct comparison of origin transparency, extraction controls, moisture thresholds, and bee-first harvesting standards."
            columns={["Standard", "Unverified Bulk Honey", "BeeYield QR-Verified Raw Honey"]}
            rows={[
              {
                feature: "Origin",
                values: [
                  "Often blended across undisclosed regions with no hive or beekeeper record",
                  "Single-origin Kibwezi and Makueni County apiaries linked to registered beekeepers and QR-tagged hives",
                ],
              },
              {
                feature: "Processing Temperature",
                values: [
                  "Frequently heated or pasteurized above 50 °C and ultrafiltered, stripping pollen and enzymes",
                  "Cold-extracted below 35 °C using food-grade stainless steel spinners to retain natural enzymes and aroma",
                ],
              },
              {
                feature: "Moisture",
                values: [
                  "Rarely disclosed per jar; high moisture increases fermentation risk",
                  "Refractometer-verified Export Grade A below 18% moisture (16.8% 2026 average), stricter than Codex CXS 12-1981 & KEBS KS EAS 36:2020 (≤20.0%)",
                ],
              },
              {
                feature: "Added Sugar",
                values: [
                  "Vulnerable to undisclosed rice, corn, or beet syrup dilution",
                  "0% added sugar, syrups, or artificial dilution across every verified harvest batch",
                ],
              },
              {
                feature: "Bee Reserve Policy",
                values: [
                  "No documented minimum colony reserve left in hives after extraction",
                  "50/50 Ethical Harvest Rule: at least 50% of honey stores stay inside the hive for colony nutrition",
                ],
              },
              {
                feature: "Verification",
                values: [
                  "Label claim only, with no public batch lookup",
                  "Scannable HoneyTrace QR code and printable batch certificate linking apiary, harvest date, and floral source",
                ],
              },
            ]}
          />

        </div>
      </section>

      {/* Traceable Honey Science & Origin Guides */}
      <section
        id="traceable-honey-guides"
        className="py-14 sm:py-16 bg-[#FAFAF8] border-t border-amber-200/70"
      >
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <Badge className="bg-amber-100 text-amber-900 border border-amber-300/80 px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                BeeYield Field Journal · 6 Honey Guides
              </Badge>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                Traceable Honey{" "}
                <span className="text-beeyield-green">Science &amp; Origin Guides</span>
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                Explore how Kenyan honey traceability protects raw nutrition, strengthens pollinator
                colonies, and verifies every Kibwezi batch against KEBS and Codex purity benchmarks.
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className="border-amber-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green shrink-0"
            >
              <Link to="/shop">
                <ShoppingBag className="w-4 h-4 mr-1" /> Shop Verified Honey
              </Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                to: "/blogs/the-science-behind-traceable-honey",
                tag: "Purity Science",
                title: "The Science Behind Traceable Honey",
                summary:
                  "Why cold extraction below 35 °C, <18% refractometer moisture, and batch ledgers protect natural enzymes and floral aroma.",
              },
              {
                to: "/blogs/traceable-honey-benefits-health-pollinators-farmers",
                tag: "Traceable Honey Benefits",
                title: "Traceable Honey Benefits: Health, Pollinators & Farmers",
                summary:
                  "How verified raw honey delivers unadulterated nutrition while sustaining 140+ active Langstroth hives and local beekeepers.",
              },
              {
                to: "/blogs/how-to-spot-fake-vs-pure-traceable-honey",
                tag: "Consumer Guide",
                title: "How to Spot Fake vs. Pure Traceable Honey",
                summary:
                  "Separating kitchen myths from lab-backed purity checks, natural crystallization, and scannable HoneyTrace QR proof.",
              },
              {
                to: "/blogs/why-kenyan-honey-is-the-best-choice",
                tag: "Kenyan Origin",
                title: "Why Kenyan Honey Is the Best Choice",
                summary:
                  "Inside Kibwezi and Makueni County's dryland acacia and wildflower forage corridors—producing naturally dense, low-moisture raw honey.",
              },
              {
                to: "/blogs/kenyan-honey-traceability-standards-kebs-codex-qr-ledgers",
                tag: "Quality Standards",
                title: "Kenyan Honey Traceability Standards: KEBS, Codex & QR Ledgers",
                summary:
                  "Comparing BeeYield's 16.8% 2026 moisture average against KEBS KS EAS 36:2020 and Codex CXS 12-1981 (≤20.0%) requirements.",
              },
              {
                to: "/blogs/from-kibwezi-hive-to-global-table-honeytrace-qr-ethical-harvest",
                tag: "50/50 Ethical Harvest",
                title: "From Kibwezi Hive to Global Table: HoneyTrace QR & Ethical Harvest",
                summary:
                  "Following 843.0 kg across 423 verified batches harvested under our 50/50 bee-first rule and organic synthetic-miticide-free IPM.",
              },
            ].map((guide) => (
              <Link
                key={guide.to}
                to={guide.to}
                className="group rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    <BookOpen className="h-3.5 w-3.5 text-beeyield-green" />
                    {guide.tag}
                  </span>
                  <h3 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug">
                    {guide.title}
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {guide.summary}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  {guide.tag} Guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <PageFaqSection
        id="faq"
        heading="Traceable Honey FAQs"
        subheading="Straight answers on purity testing, cold extraction, ethical harvesting, and QR verification."
        faqs={PAGE_FAQS}
        className="bg-[#F9F7F2] border-t border-amber-200/60 py-14 sm:py-20"
      />
    </BeeYieldPageShell>
  );
};

export default HoneyLanding;
