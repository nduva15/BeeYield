const SITE_ORIGIN = "https://www.beeyield.com";

export interface BlogSchemaInput {
  slug: string;
  title: string;
  excerpt: string;
  content?: string;
  category?: string;
  tags?: string[];
  image?: string;
  datePublished?: string;
  authorName?: string;
  authorRole?: string;
}

export interface ExtractedFaq {
  question: string;
  answer: string;
}

function stripMarkdown(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*+]\s+/gm, "")
    .replace(/^\d+\.\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts visible Q&A pairs from Markdown content for FAQPage JSON-LD.
 * Matches `## ...?` or `### ...?` headings followed by answer paragraphs.
 */
export function extractFaqsFromMarkdown(markdown?: string): ExtractedFaq[] {
  if (!markdown) return [];

  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const faqs: ExtractedFaq[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const headingMatch = lines[i].match(/^#{2,3}\s+(.+\?)\s*$/);
    if (!headingMatch) continue;

    const question = stripMarkdown(headingMatch[1]);
    if (!question || seen.has(question.toLowerCase())) continue;

    const answerLines: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      if (/^#{1,3}\s+/.test(next) || /^---+$/.test(next.trim())) break;
      if (next.trim().startsWith("![")) continue;
      if (next.trim().startsWith("|")) continue;
      if (next.trim() === "") {
        if (answerLines.length > 0) break;
        continue;
      }
      answerLines.push(next.trim());
    }

    const answer = stripMarkdown(answerLines.join(" "));
    if (answer.length >= 25) {
      seen.add(question.toLowerCase());
      faqs.push({ question, answer });
      if (faqs.length >= 10) break;
    }
  }

  return faqs;
}

function toAbsoluteUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return `${SITE_ORIGIN}/logo.png`;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl;
  return `${SITE_ORIGIN}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

function toIsoDate(dateStr?: string): string {
  if (!dateStr) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return dateStr.slice(0, 10);
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

/**
 * Builds a Schema.org @graph containing BlogPosting/Article, BreadcrumbList,
 * and (when question headings are present) FAQPage structured data.
 */
export function buildBlogPostSchema(post: BlogSchemaInput): object {
  const canonicalUrl = `${SITE_ORIGIN}/blogs/${post.slug}`;
  const isoDate = toIsoDate(post.datePublished);
  const plainBody = stripMarkdown(post.content || post.excerpt || "");
  const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : undefined;
  const faqs = extractFaqsFromMarkdown(post.content);

  const graph: Record<string, unknown>[] = [
    {
      "@type": ["BlogPosting", "Article"],
      "@id": `${canonicalUrl}#article`,
      headline: post.title,
      description: post.excerpt,
      image: [toAbsoluteUrl(post.image)],
      datePublished: isoDate,
      dateModified: isoDate,
      inLanguage: "en",
      ...(wordCount ? { wordCount } : {}),
      ...(post.category ? { articleSection: post.category } : {}),
      ...(post.tags && post.tags.length > 0 ? { keywords: post.tags.join(", ") } : {}),
      author: {
        "@type": "Person",
        name: post.authorName || "Timothy Nduva",
        jobTitle: post.authorRole || "Founder & Lead Agronomist, BeeYield",
        url: `${SITE_ORIGIN}/team`,
        worksFor: {
          "@type": "Organization",
          "@id": `${SITE_ORIGIN}/#organization`,
          name: "BeeYield",
        },
        sameAs: ["https://www.linkedin.com/company/beeyield/"],
      },
      publisher: {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: "BeeYield",
        url: `${SITE_ORIGIN}/`,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_ORIGIN}/logo.png`,
        },
      },
      about: [
        { "@type": "Thing", name: "Precision Pollination" },
        { "@type": "Thing", name: "Honey Bee Health & Biosecurity" },
        { "@type": "Thing", name: "East African Agriculture" },
        { "@type": "Thing", name: "QR Honey Traceability" },
      ],
      speakable: {
        "@type": "SpeakableSpecification",
        cssSelector: ["h1", "[data-aeo-summary]"],
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": canonicalUrl,
      },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "Field Journal", item: `${SITE_ORIGIN}/blogs` },
        { "@type": "ListItem", position: 3, name: post.title, item: canonicalUrl },
      ],
    },
  ];

  if (faqs.length > 0) {
    graph.push({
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

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

/**
 * Builds a Schema.org Blog + ItemList JSON-LD for the /blogs index page.
 */
export function buildBlogIndexSchema(
  posts: Array<{ slug: string; title: string; date?: string; excerpt?: string }>
): object {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${SITE_ORIGIN}/blogs#blog`,
        name: "BeeYield Field Agronomy & Pollination Journal",
        url: `${SITE_ORIGIN}/blogs`,
        description:
          "Field research, precision pollination frames-per-acre insights, in-hive IoT bee health data, and Kenyan honey traceability guides by BeeYield.",
        publisher: {
          "@type": "Organization",
          name: "BeeYield",
          url: `${SITE_ORIGIN}/`,
          logo: {
            "@type": "ImageObject",
            url: `${SITE_ORIGIN}/logo.png`,
          },
        },
        blogPost: posts.map((post) => ({
          "@type": "BlogPosting",
          headline: post.title,
          url: `${SITE_ORIGIN}/blogs/${post.slug}`,
          ...(post.date ? { datePublished: toIsoDate(post.date) } : {}),
          ...(post.excerpt ? { description: post.excerpt } : {}),
        })),
      },
    ],
  };
}
