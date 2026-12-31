import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, Truck, Sprout, ShoppingBag, Building2, type LucideIcon } from "lucide-react";

/* ═══════════════════════════════════════════════════════════════
   "Tech that works for everyone": audience segments (4 personas)
   Shared across Home, Our Story and In-Land Pollination pages.
═══════════════════════════════════════════════════════════════ */

interface AudienceSegment {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  body: string;
  image: string;
  imageAlt: string;
  width: number;
  height: number;
  caption: string;
  cta: { label: string; to: string };
  secondaryCta?: { label: string; to: string; isAppPortal?: boolean };
  accent: string; // tailwind classes for icon chip
}

const SEGMENTS: AudienceSegment[] = [
  {
    id: "commercial-beekeepers",
    icon: Truck,
    eyebrow: "Beekeepers",
    title: "For Smallholder & Commercial Beekeepers",
    body:
      "Know which hives need you before you travel out to the apiary. Use Ceba AI on WhatsApp (English & Kiswahili) and the BeeYield Dashboard for colony alerts, comb checks, and better pollination seasons.",
    image: "/images/story/deployed-hive-antenna-2.png",
    imageAlt: "IoT-monitored BeeYield hive with solar antenna mounted on a field stand in Kenya",
    width: 461,
    height: 1024,
    caption: "Field-deployed beehive with solar telemetry antenna",
    cta: { label: "Ceba AI on WhatsApp", to: "/whatsapp" },
    secondaryCta: { label: "Beekeeper Dashboard", to: "/beeyield-dashboard", isAppPortal: true },
    accent: "bg-amber-500/15 text-amber-700 border border-amber-200/70",
  },
  {
    id: "growers-and-farms",
    icon: Sprout,
    eyebrow: "Growers",
    title: "For Growers and Farms",
    body:
      "If your crop depends on bees, you should be able to see what you are paying for. Talk to us about your crop, acreage, region, and flowering window.",
    image: "/images/pollination/mango-orchard-flowering.jpg",
    imageAlt: "Flowering mango orchard in Makueni ready for precision honeybee pollination",
    width: 1024,
    height: 461,
    caption: "Makueni mango orchard during peak flowering",
    cta: { label: "Request Farm Pollination Plan", to: "/pollination-request" },
    accent: "bg-beeyield-green/10 text-beeyield-green border border-beeyield-green/20",
  },
  {
    id: "honey-buyers",
    icon: ShoppingBag,
    eyebrow: "Honey Buyers",
    title: "For Raw Honey Buyers",
    body:
      "100% pure raw Kenyan honey—cold-extracted below 35 °C, under 18% moisture, harvested under our 50/50 bee-first rule, and traceable to the apiary batch via HoneyTrace QR.",
    image: "/images/products/beeyield_honey_500g.png",
    imageAlt: "BeeYield 500g jar of pure raw traceable Kenyan honey from Kibwezi, Makueni County",
    width: 1024,
    height: 1024,
    caption: "Cold-extracted 50/50 raw honey with HoneyTrace QR",
    cta: { label: "Shop Traceable Raw Honey", to: "/shop" },
    secondaryCta: { label: "Verify a jar (HoneyTrace)", to: "/traceability" },
    accent: "bg-orange-500/15 text-orange-700 border border-orange-200/70",
  },
  {
    id: "corporate-and-investors",
    icon: Building2,
    eyebrow: "Corporate & Investors",
    title: "For Corporate and Investors",
    body:
      "We are a data company building the infrastructure for agriculture that depends on bees, one connected system from hive to harvest. If that dependency matters to your supply chain or your portfolio, we should talk.",
    image: "/images/pollination/gateway-solar-node.png",
    imageAlt: "Solar-powered BeeYield LTE gateway relaying beehive sensor data to the cloud",
    width: 461,
    height: 1024,
    caption: "Solar LTE gateway relaying apiary sensor readings",
    cta: { label: "Partner & Investor Inquiries", to: "/contact" },
    accent: "bg-neutral-100 text-neutral-900 border border-neutral-200",
  },
];

interface AudienceSegmentsSectionProps {
  className?: string;
}

export const AudienceSegmentsSection: React.FC<AudienceSegmentsSectionProps> = ({ className = "" }) => {
  const navigate = useNavigate();

  return (
  <section
    id="tech-for-everyone"
    aria-labelledby="tech-for-everyone-heading"
    className={`py-14 sm:py-24 bg-gradient-to-b from-[#FFFDF8] via-white to-[#F4F9F4] border-y border-neutral-200/70 relative overflow-hidden ${className}`}
  >
    <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-amber-300/20 blur-3xl pointer-events-none" />
    <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-beeyield-green/15 blur-3xl pointer-events-none" />

    <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
      <div className="mx-auto max-w-3xl text-center mb-10 sm:mb-16">
        <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
          Who We Serve
        </Badge>
        <h2
          id="tech-for-everyone-heading"
          className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900 leading-tight"
        >
          Tech that works <span className="text-beeyield-green">for everyone</span>
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 sm:gap-6">
        {SEGMENTS.map((seg, i) => (
          <motion.article
            key={seg.id}
            id={`segment-${seg.id}`}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5, delay: i * 0.08 }}
            className="group flex flex-col min-w-0 rounded-2xl overflow-hidden bg-white border border-neutral-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
          >
            <figure className="m-0">
              <div className="relative aspect-[16/10] overflow-hidden bg-neutral-100 border-b border-neutral-200">
                <img
                  src={seg.image}
                  alt={seg.imageAlt}
                  width={seg.width}
                  height={seg.height}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
              </div>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 bg-[#F9F7F2] border-b border-neutral-200/80 px-4 py-2.5">
                <span className="inline-flex items-center rounded-full bg-white border border-neutral-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-beeyield-green shadow-xs">
                  {seg.eyebrow}
                </span>
                <span className="text-xs text-neutral-600 leading-snug">{seg.caption}</span>
              </figcaption>
            </figure>

            <div className="flex flex-col flex-1 p-5 sm:p-6 min-w-0">
              <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ${seg.accent}`}>
                <seg.icon className="h-5 w-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-2.5">{seg.title}</h3>
              <p className="text-sm sm:text-[15px] text-neutral-700 leading-relaxed flex-1">{seg.body}</p>
              <div className="mt-6 flex flex-col gap-2">
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="w-full justify-between border-neutral-200 text-neutral-900 hover:border-beeyield-green hover:bg-beeyield-cream/50 hover:text-beeyield-green"
                >
                  <Link id={`segment-cta-${seg.id}`} to={seg.cta.to}>
                    <span>{seg.cta.label}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 group-hover:translate-x-1 transition-transform" />
                  </Link>
                </Button>
                {seg.secondaryCta && (
                  seg.secondaryCta.isAppPortal ? (
                    <button
                      type="button"
                      onClick={() => navigate(seg.secondaryCta!.to)}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-beeyield-green py-1.5 transition-colors cursor-pointer"
                    >
                      <span>{seg.secondaryCta.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  ) : (
                    <Link
                      to={seg.secondaryCta.to}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-beeyield-green py-1.5 transition-colors"
                    >
                      <span>{seg.secondaryCta.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                  )
                )}
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  </section>
  );
};

export default AudienceSegmentsSection;
