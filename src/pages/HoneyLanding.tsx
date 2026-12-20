import SEO, { type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HoneyBrandPartnerSection } from "@/components/honey/HoneyBrandPartnerSection";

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

const HoneyLanding = () => {
  return (
    <BeeYieldPageShell className="bg-[#FFF9F0] text-neutral-900 selection:bg-beeyield-gold/30 overflow-x-clip p-0 md:p-0 -m-4 md:-m-6">
      <SEO
        title="Traceable Kenyan Raw Honey & Hive Shares"
        description="100% pure raw Kenyan honey, cold-extracted below 35 °C under our 50/50 ethical harvest rule and QR-verified from Kibwezi hive to jar."
        keywords="traceable raw honey Kenya, pure Kenyan honey, HoneyTrace QR, Kibwezi acacia honey, 50/50 ethical honey harvest, branded hive programme, BeeYield"
        url="/honey"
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
            "@type": "Offer",
            url: "https://www.beeyield.com/shop",
            priceCurrency: "KES",
            availability: "https://schema.org/InStock",
          },
        }}
      />

      <HoneyBrandPartnerSection />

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
