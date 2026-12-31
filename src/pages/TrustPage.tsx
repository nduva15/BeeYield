import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { TopicConversionRail } from "@/components/conversion/TopicConversionRail";
import { MobileOrganicStickyBar } from "@/components/conversion/MobileOrganicStickyBar";
import { resolveOrganicFunnel } from "@/lib/organicFunnelResolver";
import { trackCtaClick } from "@/lib/analytics";
import SEO from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getTrustPageByRoute,
  type TrustPageEntry,
} from "@/data/pseo/trustPages";
import NotFound from "@/pages/NotFound";

const SITE_ORIGIN = "https://www.beeyield.com";

export interface TrustPageProps {
  route?: string;
}

function normalizeRoute(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.replace(/\/+$/, "") || "/";
}

function getKeyFactsGridClass(count: number): string {
  if (count <= 2) return "grid-cols-1 sm:grid-cols-2";
  if (count === 3) return "grid-cols-1 sm:grid-cols-3";
  return "grid-cols-2 lg:grid-cols-4";
}

const TrustPage = ({ route }: TrustPageProps) => {
  const { pathname } = useLocation();
  const resolvedRoute = normalizeRoute(route ?? pathname);
  const entry: TrustPageEntry | undefined = useMemo(
    () => getTrustPageByRoute(resolvedRoute),
    [resolvedRoute]
  );

  const breadcrumbs = useMemo(() => {
    if (!entry) return [];
    return [
      { name: "Home", path: "/" },
      { name: "Trust & Proof", path: "/is-beeyield-legit" },
      { name: entry.h1, path: entry.route },
    ];
  }, [entry]);

  const articleSchema = useMemo(() => {
    if (!entry) return undefined;
    const canonicalUrl = `${SITE_ORIGIN}${entry.route}`;
    return {
      "@type": "Article",
      "@id": `${canonicalUrl}#article`,
      headline: entry.h1,
      name: entry.title,
      description: entry.metaDescription,
      url: canonicalUrl,
      inLanguage: "en-KE",
      articleSection: entry.category,
      dateModified: entry.lastUpdated,
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": `${canonicalUrl}#webpage`,
      },
      author: {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: "BeeYield",
        url: SITE_ORIGIN,
      },
      publisher: {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: "BeeYield",
        url: SITE_ORIGIN,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_ORIGIN}/og-image.png`,
        },
      },
    };
  }, [entry]);

  if (!entry) {
    return <NotFound />;
  }

  return (
    <BeeYieldPageShell className="min-h-screen bg-[#F9F7F2] p-0 overflow-x-clip">
      <SEO
        title={entry.title}
        description={entry.metaDescription}
        url={entry.route}
        type="article"
        modifiedTime={entry.lastUpdated}
        breadcrumbs={breadcrumbs}
        faqs={entry.faqs}
        schema={articleSchema}
      />

      {/* Hero Section */}
      <section className="relative bg-[#F9F7F2] border-b border-amber-200/50 py-10 md:py-16">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />

          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge className="bg-[#1B9157]/10 text-[#146c41] border border-[#1B9157]/25 hover:bg-[#1B9157]/15 rounded-full px-3.5 py-1 text-xs font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                {entry.eyebrow}
              </Badge>
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-900 border-amber-300/70 rounded-full px-3 py-1 text-xs font-medium"
              >
                {entry.category}
              </Badge>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-neutral-200/80 px-3 py-1 text-xs font-medium text-neutral-600 shadow-xs">
                <Calendar className="h-3.5 w-3.5 text-[#1B9157]" aria-hidden="true" />
                Last updated: {entry.lastUpdated}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight leading-[1.15] text-neutral-900">
              {entry.h1}
            </h1>

            <blockquote
              data-aeo-summary="true"
              className="mt-4 rounded-r-2xl border-l-4 border-[#1B9157] bg-white px-5 py-4 sm:px-6 sm:py-5 shadow-sm ring-1 ring-amber-200/60"
            >
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 mb-1.5">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick Verdict</span>
              </div>
              <p className="text-base sm:text-lg leading-relaxed text-neutral-800 font-medium">
                {entry.verdict}
              </p>
            </blockquote>

            {/* Verdict-Anchored Topic-Matched Next Step (Captures High-Intent Searchers Before Off-Site Links) */}
            <div className="pt-3">
              <TopicConversionRail
                context={{
                  routeType: "trust",
                  slug: entry.slug,
                  category: entry.category,
                  title: entry.h1,
                }}
                placement="verdict_strip"
                variant="full"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Key Facts Strip */}
      {entry.keyFacts.length > 0 && (
        <section aria-label="Key facts" className="py-8 sm:py-10 bg-white/70 border-b border-amber-200/40">
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <div className={`grid gap-3 sm:gap-4 ${getKeyFactsGridClass(entry.keyFacts.length)}`}>
              {entry.keyFacts.map((fact, idx) => (
                <Card
                  key={`${fact.label}-${idx}`}
                  className="border-amber-200/70 bg-white shadow-xs rounded-xl"
                >
                  <CardContent className="p-4 sm:p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                      {fact.label}
                    </p>
                    <p className="mt-1.5 text-lg sm:text-xl font-bold text-[#1B9157] leading-snug break-words">
                      {fact.value}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Structured Sections */}
      {entry.sections.length > 0 && (
        <section className="py-12 sm:py-16 bg-[#F9F7F2]">
          <div className="container mx-auto px-4 sm:px-6 max-w-4xl space-y-10 sm:space-y-12">
            {entry.sections.map((section, idx) => (
              <article key={`${section.heading}-${idx}`} className="space-y-4">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 border-b border-amber-200/60 pb-2.5">
                  {section.heading}
                </h2>
                <div className="space-y-3.5 text-[15px] sm:text-base leading-relaxed text-neutral-700">
                  {section.paragraphs.map((paragraph, pIdx) => (
                    <p key={pIdx}>{paragraph}</p>
                  ))}
                </div>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2.5 rounded-xl bg-white border border-amber-200/60 p-4 sm:p-5 shadow-xs">
                    {section.bullets.map((bullet, bIdx) => (
                      <li
                        key={bIdx}
                        className="flex items-start gap-2.5 text-sm sm:text-[15px] leading-relaxed text-neutral-800"
                      >
                        <CheckCircle2
                          className="h-4 w-4 text-[#1B9157] shrink-0 mt-1"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Semantic Comparison Table */}
      {entry.comparisonTable && entry.comparisonTable.headers.length > 0 && (
        <section className="py-10 sm:py-14 bg-white border-y border-amber-200/50">
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <div className="overflow-x-auto rounded-2xl border border-amber-200/80 shadow-xs bg-white">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <caption className="caption-top bg-[#F9F7F2] px-5 py-3.5 text-left text-base sm:text-lg font-bold text-neutral-900 border-b border-amber-200/70">
                  {entry.comparisonTable.caption}
                </caption>
                <thead className="bg-emerald-50/70 text-emerald-950">
                  <tr>
                    {entry.comparisonTable.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        scope="col"
                        className="px-4 py-3.5 font-semibold text-xs sm:text-sm uppercase tracking-wide border-b border-amber-200/70"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {entry.comparisonTable.rows.map((row, rIdx) => {
                    const rowCells = Array.isArray(row) ? row : [row.label, ...row.cells];
                    return (
                      <tr
                        key={rIdx}
                        className="even:bg-[#F9F7F2]/50 hover:bg-amber-50/40 transition-colors"
                      >
                        {rowCells.map((cell, cIdx) =>
                          cIdx === 0 ? (
                            <th
                              key={cIdx}
                              scope="row"
                              className="px-4 py-3.5 font-semibold text-neutral-900 align-top"
                            >
                              {cell}
                            </th>
                          ) : (
                            <td
                              key={cIdx}
                              className="px-4 py-3.5 text-neutral-700 align-top leading-relaxed"
                            >
                              {cell}
                            </td>
                          )
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* How You Can Verify This Yourself */}
      {entry.verificationSteps.length > 0 && (
        <section
          aria-labelledby="verification-heading"
          className="py-12 sm:py-16 bg-[#F9F7F2]"
        >
          <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-6 sm:p-8 shadow-sm">
              <div className="flex items-center gap-2.5 mb-2">
                <ShieldCheck className="h-5 w-5 text-[#1B9157]" aria-hidden="true" />
                <h2
                  id="verification-heading"
                  className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900"
                >
                  How You Can Verify This Yourself
                </h2>
              </div>
              <p className="text-sm sm:text-[15px] text-neutral-600 mb-6">
                Follow these independent checks before relying on any claim made on this page.
              </p>

              <ol className="space-y-4">
                {entry.verificationSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1B9157] text-xs font-bold text-white shadow-xs mt-0.5">
                      {idx + 1}
                    </span>
                    <p className="text-sm sm:text-[15px] leading-relaxed text-neutral-800 pt-0.5">
                      {step}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      )}

      {/* Authoritative External References */}
      {entry.authoritativeLinks && entry.authoritativeLinks.length > 0 && (
        <section
          aria-labelledby="references-heading"
          className="py-10 bg-white border-t border-amber-200/50"
        >
          <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
            <h2
              id="references-heading"
              className="text-lg sm:text-xl font-bold text-neutral-900 mb-4"
            >
              Authoritative External References
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {entry.authoritativeLinks.map((ref, idx) => (
                <a
                  key={`${ref.url}-${idx}`}
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-3 rounded-xl border border-amber-200/70 bg-[#F9F7F2]/60 px-4 py-3 text-sm font-medium text-neutral-800 hover:border-[#1B9157]/50 hover:bg-emerald-50/40 transition-colors"
                >
                  <span className="group-hover:text-[#146c41] transition-colors">
                    {ref.label}
                  </span>
                  <ExternalLink
                    className="h-4 w-4 shrink-0 text-neutral-400 group-hover:text-[#1B9157]"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Related Trust & Resource Links */}
      {entry.relatedRoutes.length > 0 && (
        <section
          aria-labelledby="related-heading"
          className="py-10 sm:py-14 bg-[#F9F7F2] border-t border-amber-200/40"
        >
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <h2
              id="related-heading"
              className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 mb-5"
            >
              Related Trust &amp; Resource Guides
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {entry.relatedRoutes.map((rel, idx) => (
                <Link
                  key={`${rel.path}-${idx}`}
                  to={rel.path}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-amber-200/70 bg-white px-4 py-3.5 text-sm font-semibold text-neutral-900 shadow-xs hover:border-[#1B9157]/50 hover:bg-emerald-50/30 transition-colors"
                >
                  <span className="group-hover:text-[#146c41] transition-colors">
                    {rel.label}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-amber-600 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1B9157]"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ Section (1:1 parity with FAQPage JSON-LD) */}
      <PageFaqSection faqs={entry.faqs} />

      {/* Topic-Matched Bottom CTA Bar */}
      {(() => {
        const funnel = resolveOrganicFunnel({
          routeType: "trust",
          slug: entry.slug,
          category: entry.category,
          title: entry.h1,
        });
        return (
          <section className="py-12 sm:py-16 bg-[#1B9157] text-white">
            <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    {funnel.badgeLabel}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {funnel.headline}
                  </h2>
                  <p className="text-sm sm:text-base text-emerald-50/90 leading-relaxed">
                    {funnel.subcopy}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto shrink-0">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto bg-amber-400 hover:bg-amber-300 text-neutral-950 font-semibold shadow-sm"
                    asChild
                  >
                    <Link
                      to={funnel.primaryCtaHref}
                      onClick={() =>
                        trackCtaClick(`trust_bottom_${funnel.track}`, funnel.primaryCtaHref, "bottom_cta", {
                          funnel_track: funnel.track,
                        })
                      }
                    >
                      {funnel.primaryCtaLabel}
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto border-white/60 bg-transparent text-white hover:bg-white/10 hover:text-white"
                    asChild
                  >
                    <Link
                      to="/contact"
                      onClick={() =>
                        trackCtaClick("trust_bottom_contact", "/contact", "bottom_cta", {
                          funnel_track: funnel.track,
                        })
                      }
                    >
                      <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                      Contact Kibwezi Team
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}
      <MobileOrganicStickyBar
        context={{
          routeType: "trust",
          slug: entry.slug,
          category: entry.category,
          title: entry.h1,
        }}
      />
    </BeeYieldPageShell>
  );
};

export default TrustPage;
