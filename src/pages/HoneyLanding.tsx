import SEO from "@/components/SEO";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { HoneyBrandPartnerSection } from "@/components/honey/HoneyBrandPartnerSection";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQS = [
  {
    question: "How does BeeYield prove its Kenyan honey is 100% pure and unadulterated?",
    answer: "Every jar is linked to a batch code verifiable at https://www.beeyield.com/traceability showing the exact Kibwezi apiary, floral source, harvest date, refractometer moisture (<18%), and cold-extraction record (<35 °C).",
  },
  {
    question: "What is BeeYield's 50/50 Ethical Harvest Rule?",
    answer: "We harvest at most half of a colony's surplus honey and always leave the rest for the bees first—protecting colony survival through East Africa's dry season.",
  },
];

const HoneyLanding = () => {
  return (
    <BeeYieldPageShell className="bg-[#FFF9F0] text-neutral-900 selection:bg-beeyield-gold/30 overflow-x-clip p-0 md:p-0 -m-4 md:-m-6">
      <SEO
        title="Traceable Kenyan Raw Honey & Hive Shares"
        description="100% pure raw Kenyan honey—cold-extracted below 35 °C under our 50/50 ethical harvest rule and QR-verified from Kibwezi hive to jar."
        keywords="traceable raw honey Kenya, pure Kenyan honey, HoneyTrace QR, Kibwezi acacia honey, 50/50 ethical honey harvest, branded hive programme, BeeYield"
        url="/honey"
        image="/og-image.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Traceable Honey", path: "/honey" },
        ]}
        faqs={FAQS}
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

      {/* ═══ FAQ SECTION (1:1 parity with FAQPage JSON-LD) ═══ */}
      <section
        id="faq"
        aria-labelledby="honey-faq-heading"
        className="bg-[#F9F7F2] border-t border-amber-200/60 py-16 md:py-20"
      >
        <div className="container mx-auto max-w-3xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Frequently Asked Questions
            </p>
            <h2
              id="honey-faq-heading"
              className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900"
            >
              Traceable Honey FAQs
            </h2>
          </div>

          <Accordion
            type="single"
            collapsible
            className="w-full space-y-3"
          >
            {FAQS.map((faq, idx) => (
              <AccordionItem
                key={faq.question}
                value={`faq-${idx}`}
                className="rounded-2xl border border-amber-200/70 bg-white px-5 shadow-sm"
              >
                <AccordionTrigger className="text-left text-base font-semibold text-neutral-900 hover:text-beeyield-green hover:no-underline py-5">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-sm sm:text-base text-neutral-600 leading-relaxed pb-5">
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

export default HoneyLanding;
