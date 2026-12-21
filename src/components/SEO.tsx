import { useEffect } from "react";
import { ensureFavicons } from "@/lib/favicon";

export interface SEOBreadcrumb {
  name: string;
  path: string;
}

export interface SEOFaqItem {
  question: string;
  answer: string;
}

interface SEOProps {
  title: string;
  description?: string;
  /** @deprecated Meta keywords are ignored by search engines and no longer emitted. Kept optional for caller compatibility. */
  keywords?: string;
  image?: string;
  imageAlt?: string;
  url?: string;
  canonical?: string;
  schema?: object | object[];
  breadcrumbs?: SEOBreadcrumb[];
  faqs?: SEOFaqItem[];
  type?: string;
  publishedTime?: string;
  modifiedTime?: string;
  noindex?: boolean;
  speakable?: boolean;
}

const SITE_ORIGIN = "https://www.beeyield.com";
const BRAND = "BeeYield";
const TAGLINE = "Your Partner in Pollination";
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 160;
const DEFAULT_DATE_PUBLISHED = "2024-01-15";
const SITE_LAST_MODIFIED = "2026-12-21";
const DEFAULT_DESCRIPTION =
  "BeeYield, your partner in pollination: sensor-verified precision pollination, 24/7 IoT & Bee Health AI, and QR-traceable raw Kenyan honey.";

function clamp(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:|&-]+$/, "")}…`;
}

/** Longest brand form that fits in 60 chars: tagline > brand > bare title. */
function buildTitle(title: string): string {
  const base = title
    .replace(/\s*[|·\u2014-]\s*BeeYield(?:\s*-\s*Your Partner in Pollination)?\s*$/i, "")
    .trim();
  if (
    !base ||
    base.toLowerCase() === BRAND.toLowerCase() ||
    /^BeeYield\s*[|·\u2014-]\s*Your Partner in Pollination$/i.test(base)
  ) {
    return `${BRAND} | ${TAGLINE}`;
  }
  if (base.toLowerCase() === TAGLINE.toLowerCase()) {
    return `${TAGLINE} | ${BRAND}`;
  }
  const withTagline = `${base} | ${BRAND} - ${TAGLINE}`;
  if (withTagline.length <= MAX_TITLE) return withTagline;
  const withBrand = `${base} | ${BRAND}`;
  if (withBrand.length <= MAX_TITLE) return withBrand;
  return clamp(base, MAX_TITLE - BRAND.length - 3) + ` | ${BRAND}`;
}

function upsertMeta(selector: string, attributes: Record<string, string>) {
  if (typeof document === "undefined") return;

  let element = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!element) {
    element = document.createElement("meta");
    document.head.appendChild(element);
  }

  Object.entries(attributes).forEach(([key, value]) => {
    element?.setAttribute(key, value);
  });
}

function upsertLink(selector: string, attributes: Record<string, string>) {
  if (typeof document === "undefined") return;

  let element = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!element) {
    element = document.createElement("link");
    document.head.appendChild(element);
  }

  Object.entries(attributes).forEach(([key, value]) => {
    element?.setAttribute(key, value);
  });
}

function toAbsoluteUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl === "/" ? "/" : pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_ORIGIN}${normalized}`;
}

const SEO = ({
  title,
  description = DEFAULT_DESCRIPTION,
  image = "/og-image.png",
  imageAlt,
  url,
  canonical,
  schema,
  breadcrumbs,
  faqs,
  type = "website",
  publishedTime,
  modifiedTime,
  noindex = false,
  speakable = true,
}: SEOProps) => {
  useEffect(() => {
    if (typeof document === "undefined") return;
    ensureFavicons();

    const siteUrl = SITE_ORIGIN;
    const rawPath = url ?? (window.location.pathname === "/" ? "/" : window.location.pathname.replace(/\/+$/, ""));
    const fullUrl = rawPath === "/" ? `${siteUrl}/` : toAbsoluteUrl(rawPath);
    const fullImage = toAbsoluteUrl(image);
    const canonicalUrl = canonical || fullUrl;
    const fullTitle = buildTitle(title);
    const clampedDescription = clamp(description, MAX_DESCRIPTION);
    const resolvedImageAlt = imageAlt || fullTitle;
    const resolvedPublishedTime = publishedTime || DEFAULT_DATE_PUBLISHED;
    const resolvedModifiedTime = modifiedTime || SITE_LAST_MODIFIED;

    document.title = fullTitle;

    upsertMeta('meta[name="description"]', { name: "description", content: clampedDescription });
    document.head.querySelector('meta[name="keywords"]')?.remove();
    upsertMeta('meta[name="robots"]', {
      name: "robots",
      content: noindex
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    });
    upsertLink('link[rel="canonical"]', { rel: "canonical", href: canonicalUrl });

    upsertMeta('meta[name="geo.region"]', { name: "geo.region", content: "KE" });
    upsertMeta('meta[name="geo.placename"]', { name: "geo.placename", content: "Kibwezi, Makueni County, Kenya" });
    upsertMeta('meta[name="geo.position"]', { name: "geo.position", content: "-2.4214;37.9545" });
    upsertMeta('meta[name="ICBM"]', { name: "ICBM", content: "-2.4214, 37.9545" });

    upsertMeta('meta[name="search-engine"]', { name: "search-engine", content: "beeyield-aeo-geo" });
    upsertMeta('meta[name="audience"]', {
      name: "audience",
      content: "farmers, commercial growers, beekeepers, honey buyers, agricultural researchers",
    });

    upsertMeta('meta[property="og:type"]', { property: "og:type", content: type });
    upsertMeta('meta[property="og:url"]', { property: "og:url", content: canonicalUrl });
    upsertMeta('meta[property="og:title"]', { property: "og:title", content: fullTitle });
    upsertMeta('meta[property="og:description"]', { property: "og:description", content: clampedDescription });
    upsertMeta('meta[property="og:image"]', { property: "og:image", content: fullImage });
    if (fullImage === `${SITE_ORIGIN}/og-image.png`) {
      upsertMeta('meta[property="og:image:width"]', { property: "og:image:width", content: "1200" });
      upsertMeta('meta[property="og:image:height"]', { property: "og:image:height", content: "630" });
    } else {
      document.head.querySelector('meta[property="og:image:width"]')?.remove();
      document.head.querySelector('meta[property="og:image:height"]')?.remove();
    }
    upsertMeta('meta[property="og:image:alt"]', { property: "og:image:alt", content: resolvedImageAlt });
    upsertMeta('meta[property="og:locale"]', { property: "og:locale", content: "en_KE" });
    upsertMeta('meta[property="og:site_name"]', { property: "og:site_name", content: "BeeYield - Your Partner in Pollination" });

    if (type === "article" && publishedTime) {
      upsertMeta('meta[property="article:published_time"]', { property: "article:published_time", content: publishedTime });
    } else {
      document.head.querySelector('meta[property="article:published_time"]')?.remove();
    }
    if (type === "article") {
      upsertMeta('meta[property="article:modified_time"]', {
        property: "article:modified_time",
        content: resolvedModifiedTime,
      });
    } else {
      document.head.querySelector('meta[property="article:modified_time"]')?.remove();
    }

    upsertMeta('meta[name="twitter:card"]', { name: "twitter:card", content: "summary_large_image" });
    upsertMeta('meta[name="twitter:url"]', { name: "twitter:url", content: canonicalUrl });
    upsertMeta('meta[name="twitter:title"]', { name: "twitter:title", content: fullTitle });
    upsertMeta('meta[name="twitter:description"]', { name: "twitter:description", content: clampedDescription });
    upsertMeta('meta[name="twitter:image"]', { name: "twitter:image", content: fullImage });
    upsertMeta('meta[name="twitter:image:alt"]', { name: "twitter:image:alt", content: resolvedImageAlt });
    upsertMeta('meta[name="twitter:label1"]', { name: "twitter:label1", content: "Region" });
    upsertMeta('meta[name="twitter:data1"]', { name: "twitter:data1", content: "Kenya & East Africa" });
    upsertMeta('meta[name="twitter:label2"]', { name: "twitter:label2", content: "Expertise" });
    upsertMeta('meta[name="twitter:data2"]', { name: "twitter:data2", content: "Precision Pollination, Bee Health AI & Traceable Honey" });

    const schemaId = "beeyield-seo-schema";
    const existingSchema = document.getElementById(schemaId);
    if (existingSchema) existingSchema.remove();

    const graphNodes: Record<string, unknown>[] = [];

    const addNode = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const rec = node as Record<string, unknown>;
      if (Array.isArray(rec["@graph"])) {
        for (const item of rec["@graph"]) {
          addNode(item);
        }
        return;
      }
      const { "@context": _ctx, ...rest } = rec;
      graphNodes.push(rest);
    };

    if (Array.isArray(schema)) {
      schema.forEach(addNode);
    } else if (schema) {
      addNode(schema);
    }

    // Add WebPage + SpeakableSpecification node if not already supplied
    const hasWebPage = graphNodes.some((n) => {
      const t = n["@type"];
      return t === "WebPage" || (Array.isArray(t) && t.includes("WebPage"));
    });
    if (!hasWebPage && !noindex) {
      graphNodes.push({
        "@type": "WebPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: fullTitle,
        description: clampedDescription,
        inLanguage: "en-KE",
        datePublished: resolvedPublishedTime,
        dateModified: resolvedModifiedTime,
        isPartOf: {
          "@type": "WebSite",
          "@id": `${SITE_ORIGIN}/#website`,
          name: "BeeYield",
          url: `${SITE_ORIGIN}/`,
        },
        ...(speakable
          ? {
              speakable: {
                "@type": "SpeakableSpecification",
                cssSelector: ["h1", "main p:first-of-type", "[data-aeo-summary]"],
              },
            }
          : {}),
      });
    }

    const MODIFIED_TYPES = new Set([
      "WebPage",
      "WebSite",
      "Article",
      "BlogPosting",
      "TechArticle",
      "ImageGallery",
    ]);
    const PUBLISHED_TYPES = new Set(["WebPage", "Article", "BlogPosting"]);

    for (const node of graphNodes) {
      const rawType = node["@type"];
      const types = Array.isArray(rawType) ? rawType : typeof rawType === "string" ? [rawType] : [];
      if (types.some((t) => MODIFIED_TYPES.has(String(t))) && !node.dateModified) {
        node.dateModified = resolvedModifiedTime;
      }
      if (types.some((t) => PUBLISHED_TYPES.has(String(t))) && !node.datePublished) {
        node.datePublished = resolvedPublishedTime;
      }
    }

    // Add BreadcrumbList JSON-LD when supplied
    const hasBreadcrumbs = graphNodes.some((n) => n["@type"] === "BreadcrumbList");
    if (!hasBreadcrumbs && breadcrumbs && breadcrumbs.length > 0) {
      graphNodes.push({
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbs.map((crumb, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: crumb.name,
          item: toAbsoluteUrl(crumb.path),
        })),
      });
    }

    // Add FAQPage JSON-LD when supplied
    const hasFaq = graphNodes.some((n) => n["@type"] === "FAQPage");
    if (!hasFaq && faqs && faqs.length > 0) {
      graphNodes.push({
        "@type": "FAQPage",
        "@id": `${canonicalUrl}#faq`,
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      });
    }

    if (graphNodes.length > 0) {
      const script = document.createElement("script");
      script.id = schemaId;
      script.type = "application/ld+json";
      script.text = JSON.stringify({
        "@context": "https://schema.org",
        "@graph": graphNodes,
      });
      document.head.appendChild(script);
    }

    document.documentElement.setAttribute("data-seo-ready", "1");
    return () => {
      document.documentElement.removeAttribute("data-seo-ready");
    };
  }, [
    breadcrumbs,
    canonical,
    description,
    faqs,
    image,
    imageAlt,
    modifiedTime,
    noindex,
    publishedTime,
    schema,
    speakable,
    title,
    type,
    url,
  ]);

  return null;
};

export default SEO;
