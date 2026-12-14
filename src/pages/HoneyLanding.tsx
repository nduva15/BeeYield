import SEO from "@/components/SEO";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HoneyBrandPartnerSection } from "@/components/honey/HoneyBrandPartnerSection";

const HoneyLanding = () => {
  return (
    <BeeYieldPageShell className="bg-[#FFF9F0] text-neutral-900 selection:bg-beeyield-gold/30 overflow-x-clip p-0 md:p-0 -m-4 md:-m-6">
      <SEO
        title="Traceable Kenyan Raw Honey & Branded Hive Programmes"
        description="100% pure raw Kenyan honey—cold-extracted below 35 °C under our 50/50 ethical harvest rule and QR-verified from Kibwezi hive to jar."
        keywords="traceable raw honey Kenya, pure Kenyan honey, HoneyTrace QR, Kibwezi acacia honey, 50/50 ethical honey harvest, branded hive programme, BeeYield"
        url="/honey"
        image="/og-image.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Traceable Honey", path: "/honey" },
        ]}
        faqs={[
          {
            question: "How does BeeYield prove its Kenyan honey is 100% pure and unadulterated?",
            answer: "Every jar is linked to a batch code verifiable at https://www.beeyield.com/traceability showing the exact Kibwezi apiary, floral source, harvest date, refractometer moisture (<18%), and cold-extraction record (<35 °C)."
          },
          {
            question: "What is BeeYield's 50/50 Ethical Harvest Rule?",
            answer: "We harvest at most half of a colony's surplus honey and always leave the rest for the bees first—protecting colony survival through East Africa's dry season."
          }
        ]}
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
    </BeeYieldPageShell>
  );
};

export default HoneyLanding;
