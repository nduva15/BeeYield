import { useEffect } from "react";
import { ensureFavicons } from "@/lib/favicon";

interface SEOProps {
  title: string;
  description?: string;
  keywords?: string;
  image?: string;
  url?: string;
  canonical?: string;
  schema?: object;
  type?: string;
}

const SITE_ORIGIN = "https://www.beeyield.com";
const BRAND = "BeeYield";
const TAGLINE = "Your Partner in Pollination";
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 160;
const DEFAULT_DESCRIPTION =
  "BeeYield, Your Partner in Pollination and traceable honey: we help pollinate farms with healthy colonies via our frames-per-acre model, tracing every jar.";

function clamp(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:|&-]+$/, "")}…`;
}

/** Longest brand form that fits in 60 chars: tagline > brand > bare title. */
function buildTitle(title: string): string {
  const base = title.replace(/\s*\|\s*BeeYield.*$/i, "").trim();
  const withTagline = `${base} | ${BRAND} - ${TAGLINE}`;
  if (withTagline.length <= MAX_TITLE) return withTagline;
  const withBrand = `${base} | ${BRAND}`;
  if (withBrand.length <= MAX_TITLE) return withBrand;
  return clamp(base, MAX_TITLE - BRAND.length - 3) + ` | ${BRAND}`;
}
const DEFAULT_KEYWORDS =
  "precision pollination, hives per acre model, bees, apiary, protecting bees, in hive pollination, in land pollination, BeeYield, honey traceability, sustainable beekeeping, Kibwezi, Makueni, Kenya honey, African agriculture, IoT hive monitoring";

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

const SEO = ({
  title,
  description = DEFAULT_DESCRIPTION,
  keywords = DEFAULT_KEYWORDS,
  image = "/logo.png",
  url,
  canonical,
  schema,
  type = "website",
}: SEOProps) => {
  useEffect(() => {
    if (typeof document === "undefined") return;
    ensureFavicons();

    const siteUrl = SITE_ORIGIN;
    const path = url ?? (window.location.pathname === "/" ? "" : window.location.pathname.replace(/\/+$/, ""));
    const fullUrl = `${siteUrl}${path}`;
    const fullImage = image.startsWith("http") ? image : `${siteUrl}${image}`;
    const canonicalUrl = canonical || fullUrl;
    const fullTitle = buildTitle(title);
    const clampedDescription = clamp(description, MAX_DESCRIPTION);

    document.title = fullTitle;

    upsertMeta('meta[name="description"]', { name: "description", content: clampedDescription });
    upsertMeta('meta[name="keywords"]', { name: "keywords", content: keywords });
    upsertLink('link[rel="canonical"]', { rel: "canonical", href: canonicalUrl });

    upsertMeta('meta[name="geo.region"]', { name: "geo.region", content: "KE" });
    upsertMeta('meta[name="geo.placename"]', { name: "geo.placename", content: "Kibwezi, Makueni County, Kenya" });
    upsertMeta('meta[name="geo.position"]', { name: "geo.position", content: "-2.4214;37.9545" });
    upsertMeta('meta[name="ICBM"]', { name: "ICBM", content: "-2.4214, 37.9545" });

    upsertMeta('meta[name="search-engine"]', { name: "search-engine", content: "beeyield-aeo" });
    upsertMeta('meta[name="audience"]', { name: "audience", content: "farmers, apiarists, sustainable consumers, global researchers" });

    upsertMeta('meta[property="og:type"]', { property: "og:type", content: type });
    upsertMeta('meta[property="og:url"]', { property: "og:url", content: fullUrl });
    upsertMeta('meta[property="og:title"]', { property: "og:title", content: fullTitle });
    upsertMeta('meta[property="og:description"]', { property: "og:description", content: clampedDescription });
    upsertMeta('meta[property="og:image"]', { property: "og:image", content: fullImage });
    upsertMeta('meta[property="og:locale"]', { property: "og:locale", content: "en_KE" });
    upsertMeta('meta[property="og:site_name"]', { property: "og:site_name", content: "BeeYield - Your Partner in Pollination" });

    upsertMeta('meta[property="twitter:card"]', { property: "twitter:card", content: "summary_large_image" });
    upsertMeta('meta[property="twitter:url"]', { property: "twitter:url", content: fullUrl });
    upsertMeta('meta[property="twitter:title"]', { property: "twitter:title", content: fullTitle });
    upsertMeta('meta[property="twitter:description"]', { property: "twitter:description", content: clampedDescription });
    upsertMeta('meta[property="twitter:image"]', { property: "twitter:image", content: fullImage });
    upsertMeta('meta[name="twitter:label1"]', { name: "twitter:label1", content: "Region" });
    upsertMeta('meta[name="twitter:data1"]', { name: "twitter:data1", content: "Kenya, Africa" });
    upsertMeta('meta[name="twitter:label2"]', { name: "twitter:label2", content: "Expertise" });
    upsertMeta('meta[name="twitter:data2"]', { name: "twitter:data2", content: "Precision Pollination & Apiary Management" });

    const schemaId = "beeyield-seo-schema";
    const existingSchema = document.getElementById(schemaId);
    if (existingSchema) existingSchema.remove();

    if (schema) {
      const script = document.createElement("script");
      script.id = schemaId;
      script.type = "application/ld+json";
      script.text = JSON.stringify(schema);
      document.head.appendChild(script);
    }
  }, [canonical, description, image, keywords, schema, title, type, url]);

  return null;
};

export default SEO;
