import React from "react";
import { ArrowUpRight, BookOpen, Quote } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AuthoritativeSource {
  id: string;
  title: string;
  organization: string;
  url: string;
  domainLabel: string;
  summary: string;
}

export const BEEYIELD_AUTHORITATIVE_SOURCES = {
  FAO_POLLINATION: {
    id: "fao-pollination",
    title: "FAO Global Action on Pollination Services",
    organization: "Food and Agriculture Organization of the United Nations",
    url: "https://www.fao.org/pollination/en/",
    domainLabel: "fao.org",
    summary:
      "International reference guidance on managing insect pollinators to sustain crop yields, farm biodiversity, and food security.",
  },
  COLOSS: {
    id: "coloss",
    title: "COLOSS Colony Loss Monitoring & Standards",
    organization: "COLOSS Honey Bee Research Association",
    url: "https://coloss.org/",
    domainLabel: "coloss.org",
    summary:
      "Global research network publishing standardized survey protocols and honey bee colony health monitoring methods.",
  },
  ICIPE: {
    id: "icipe",
    title: "African Pollinator & Apiculture Research",
    organization: "International Centre of Insect Physiology and Ecology",
    url: "https://www.icipe.org/",
    domainLabel: "icipe.org",
    summary:
      "Nairobi-headquartered research center advancing East African beekeeping science, pest management, and pollinator conservation.",
  },
  USDA_ARS: {
    id: "usda-ars",
    title: "Honey Bee Biology & Pollination Research",
    organization: "USDA Agricultural Research Service",
    url: "https://www.ars.usda.gov/",
    domainLabel: "ars.usda.gov",
    summary:
      "Public agricultural research covering Varroa mite biology, colony nutrition, and crop pollination management.",
  },
  IPBES: {
    id: "ipbes",
    title: "Pollinators, Pollination & Food Production Assessment",
    organization:
      "Intergovernmental Science-Policy Platform on Biodiversity and Ecosystem Services",
    url: "https://www.ipbes.net/",
    domainLabel: "ipbes.net",
    summary:
      "Peer-reviewed global assessment linking wild and managed pollinator health to agricultural output and ecosystem resilience.",
  },
  CODEX_HONEY: {
    id: "codex-honey",
    title: "Codex Standard for Honey & Food Quality",
    organization: "FAO/WHO Codex Alimentarius Commission",
    url: "https://www.fao.org/fao-who-codexalimentarius/",
    domainLabel: "fao.org",
    summary:
      "International food standards framework covering honey composition, moisture thresholds, authenticity, and labeling.",
  },
} as const satisfies Record<string, AuthoritativeSource>;

export interface ExpertQuoteBlockProps {
  quote: string;
  author: string;
  role: string;
  organization?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  className?: string;
}

/**
 * Semantic figure/blockquote/cite block for attributed expert and institutional
 * statements supporting Generative Engine Optimization (GEO) and E-E-A-T.
 */
export const ExpertQuoteBlock: React.FC<ExpertQuoteBlockProps> = ({
  quote,
  author,
  role,
  organization,
  sourceUrl,
  sourceLabel,
  className,
}) => {
  return (
    <figure
      className={cn(
        "rounded-2xl border border-emerald-200/80 bg-white p-5 sm:p-6 shadow-sm",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Quote
          aria-hidden="true"
          className="h-5 w-5 text-[#1B9157] shrink-0 mt-0.5 fill-[#1B9157]/15"
        />
        <blockquote
          cite={sourceUrl}
          className="text-sm sm:text-base font-medium leading-relaxed text-neutral-800"
        >
          <p>{quote}</p>
        </blockquote>
      </div>

      <figcaption className="mt-4 pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-neutral-600">
          <cite className="not-italic font-bold text-neutral-900">{author}</cite>
          <span>{role}</span>
          {organization && (
            <span className="text-neutral-500">({organization})</span>
          )}
        </div>

        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#1B9157] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B9157] rounded"
          >
            <span>{sourceLabel || "View Source"}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}
      </figcaption>
    </figure>
  );
};

export interface AuthoritativeSourcesStripProps {
  id?: string;
  heading?: string;
  subheading?: string;
  sources: AuthoritativeSource[];
  className?: string;
}

/**
 * Light-surface grid of outbound citations to recognized .org and .gov
 * agricultural and apiculture research institutions.
 */
export const AuthoritativeSourcesStrip: React.FC<
  AuthoritativeSourcesStripProps
> = ({
  id,
  heading = "Scientific References & Authoritative Research",
  subheading = "Peer-reviewed institutions and global standards informing our pollination, colony health, and honey quality practices.",
  sources,
  className,
}) => {
  const headingId = id ? `${id}-heading` : undefined;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "rounded-3xl border border-neutral-200 bg-[#FAFAF8] p-6 sm:p-8",
        className,
      )}
    >
      <div className="max-w-3xl mb-6 space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-white border border-neutral-200 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-neutral-700">
          <BookOpen className="h-3.5 w-3.5 text-[#1B9157]" aria-hidden="true" />
          Referenced Standards
        </div>
        <h3
          id={headingId}
          className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight"
        >
          {heading}
        </h3>
        {subheading && (
          <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
            {subheading}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {sources.map((source) => (
          <a
            key={source.id}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs transition-all hover:border-[#1B9157]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B9157]"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full bg-[#F9F7F2] border border-neutral-200 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">
                  {source.domainLabel}
                </span>
                <ArrowUpRight
                  className="h-4 w-4 text-neutral-400 group-hover:text-[#1B9157] transition-colors shrink-0"
                  aria-hidden="true"
                />
              </div>
              <h4 className="text-sm font-bold text-neutral-900 group-hover:text-[#1B9157] transition-colors leading-snug">
                {source.title}
              </h4>
              <p className="text-xs font-medium text-neutral-500 leading-snug">
                {source.organization}
              </p>
            </div>
            <p className="mt-3 pt-3 border-t border-neutral-200/80 text-xs text-neutral-700 leading-relaxed">
              {source.summary}
            </p>
          </a>
        ))}
      </div>
    </section>
  );
};

export default AuthoritativeSourcesStrip;
