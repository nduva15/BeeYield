import SEO from "@/components/SEO";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HoneyBrandPartnerSection } from "@/components/honey/HoneyBrandPartnerSection";

const HoneyLanding = () => {
  return (
    <BeeYieldPageShell className="bg-[#FFF9F0] text-neutral-900 selection:bg-beeyield-gold/30 overflow-x-clip p-0 md:p-0 -m-4 md:-m-6">
      <SEO
        title="BeeYield Honey Brand Partner Program | Traceable Kenyan Raw Honey"
        description="Turn beekeeping into a platform for branded hive programmes, premium single-origin Kenyan honey products, and QR-linked consumer origin stories."
        keywords="honey brand partner Kenya, traceable raw honey, branded beekeeping programme, Makueni honey origin, QR honey traceability, sustainable honey sourcing"
        url="/honey"
        image="/og-image.png"
        schema={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: "BeeYield Honey Brand Partner Program",
          description:
            "Branded beekeeping programmes, single-origin Kenyan honey innovation, field storytelling, and QR-connected consumer experiences.",
          provider: {
            "@type": "Organization",
            name: "BeeYield",
            url: "https://www.beeyield.com",
          },
          areaServed: "East Africa",
        }}
      />

      <HoneyBrandPartnerSection />
    </BeeYieldPageShell>
  );
};

export default HoneyLanding;
