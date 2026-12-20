/**
 * Build-time GEO / SEO / AEO generator.
 *
 * Reads all published articles from src/data/blogPosts.ts and writes:
 *  1. public/sitemap.xml   - Canonical https://www.beeyield.com URLs for all
 *                            public pages + every /blogs/<slug> article.
 *  2. public/llms-full.txt - Comprehensive machine-readable Markdown dossier
 *                            for AI search & answer engines (ChatGPT,
 *                            Perplexity, Claude, Gemini) with verified 2026
 *                            BeeYield facts, FAQs, site map, and full articles.
 *
 * Run via: node scripts/generate-geo-seo.mjs
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE_ORIGIN = "https://www.beeyield.com";
const TODAY = new Date().toISOString().slice(0, 10);

// Deterministic lastmod dates for static routes so unchanged pages stay stable across builds.
const STATIC_LASTMOD = {
  "/": "2026-12-19",
  "/precision-pollination": "2026-12-19",
  "/crops-we-pollinate": "2026-12-19",
  "/traceability": "2026-12-19",
  "/privacy": "2026-12-19",
  "/terms": "2026-12-19",
  "/pollination-services": "2026-12-18",
  "/in-land-pollination": "2026-12-18",
  "/pollination-solutions": "2026-12-18",
  "/partners": "2026-12-18",
  "/pollination-request": "2026-12-18",
  "/honey": "2026-12-18",
  "/shop": "2026-12-18",
  "/verify": "2026-12-18",
  "/blogs": "2026-12-18",
  "/technology": "2026-12-18",
  "/diseases": "2026-12-18",
  "/media": "2026-12-18",
  "/about": "2026-12-18",
  "/our-story": "2026-12-18",
  "/team": "2026-12-18",
  "/impact": "2026-12-18",
  "/esg": "2026-12-18",
  "/tools": "2026-12-18",
  "/panda-miti": "2026-12-18",
  "/careers": "2026-12-18",
  "/contact": "2026-12-18",
};

// Note: Duplicate alias routes (`/tools`, `/verify`, `/our-story`) are kept for
// backwards-compatibility so zero URLs break while canonical primary routes
// (`/about`, `/technology`, `/traceability`, `/partners`, `/panda-miti`,
// `/pollination-services`) remain clean.
const STATIC_ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/pollination-services", changefreq: "weekly", priority: "0.9" },
  { path: "/precision-pollination", changefreq: "weekly", priority: "0.9" },
  { path: "/in-land-pollination", changefreq: "weekly", priority: "0.9" },
  { path: "/pollination-solutions", changefreq: "weekly", priority: "0.8" },
  { path: "/partners", changefreq: "weekly", priority: "0.8" },
  { path: "/crops-we-pollinate", changefreq: "monthly", priority: "0.8" },
  { path: "/pollination-request", changefreq: "monthly", priority: "0.8" },
  { path: "/honey", changefreq: "weekly", priority: "0.9" },
  { path: "/shop", changefreq: "daily", priority: "0.9" },
  { path: "/traceability", changefreq: "weekly", priority: "0.8" },
  { path: "/verify", changefreq: "weekly", priority: "0.8" },
  { path: "/blogs", changefreq: "weekly", priority: "0.9" },
  { path: "/technology", changefreq: "weekly", priority: "0.9" },
  { path: "/diseases", changefreq: "monthly", priority: "0.8" },
  { path: "/media", changefreq: "weekly", priority: "0.7" },
  { path: "/about", changefreq: "monthly", priority: "0.8" },
  { path: "/our-story", changefreq: "monthly", priority: "0.7" },
  { path: "/team", changefreq: "monthly", priority: "0.7" },
  { path: "/impact", changefreq: "monthly", priority: "0.8" },
  { path: "/esg", changefreq: "monthly", priority: "0.8" },
  { path: "/tools", changefreq: "weekly", priority: "0.8" },
  { path: "/panda-miti", changefreq: "monthly", priority: "0.7" },
  { path: "/careers", changefreq: "monthly", priority: "0.6" },
  { path: "/contact", changefreq: "monthly", priority: "0.6" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  // Programmatic SEO Hubs (PRD_SEO_02)
  ...[
    "mangoes", "avocados", "citrus", "sunflower", "maize",
    "beans", "tomatoes", "onions", "sisal", "vegetables",
  ].map((slug) => ({ path: `/crops/${slug}`, changefreq: "monthly", priority: "0.8" })),
  ...[
    "varroa-destructor", "american-foulbrood", "european-foulbrood", "chalkbrood",
    "stonebrood", "nosema-ceranae", "small-hive-beetle", "wax-moth",
    "deformed-wing-virus", "sacbrood-virus",
  ].map((slug) => ({ path: `/diseases/${slug}`, changefreq: "monthly", priority: "0.8" })),
];

async function loadBlogPosts() {
  const filePath = path.join(ROOT, "src", "data", "blogPosts.ts");
  const raw = await fs.readFile(filePath, "utf8");
  // Stub static asset imports so the TS module can be evaluated cleanly in Node.
  const stubbed = raw.replace(
    /^import\s+(\w+)\s+from\s+["'][^"']+\.(png|jpe?g|webp|svg)["'];?/gm,
    'const $1 = "/logo.png";'
  );
  const { code } = transformSync(stubbed, {
    loader: "ts",
    format: "esm",
    target: "es2022",
  });
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
  const mod = await import(dataUrl);
  return Array.isArray(mod.BLOG_POSTS) ? mod.BLOG_POSTS : [];
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeDate(dateStr) {
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return dateStr.trim();
  }
  return TODAY;
}

function buildSitemapXml(posts) {
  const urls = [];

  for (const route of STATIC_ROUTES) {
    const loc = route.path === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${route.path}`;
    const lastmod = STATIC_LASTMOD[route.path] ?? "2026-12-18";
    urls.push(
      `  <url>\n` +
        `    <loc>${escapeXml(loc)}</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>${route.changefreq}</changefreq>\n` +
        `    <priority>${route.priority}</priority>\n` +
        `  </url>`
    );
  }

  for (const post of posts) {
    if (!post?.slug) continue;
    const loc = `${SITE_ORIGIN}/blogs/${post.slug}`;
    urls.push(
      `  <url>\n` +
        `    <loc>${escapeXml(loc)}</loc>\n` +
        `    <lastmod>${normalizeDate(post.date)}</lastmod>\n` +
        `    <changefreq>monthly</changefreq>\n` +
        `    <priority>0.8</priority>\n` +
        `  </url>`
    );
  }

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.join("\n") +
    `\n</urlset>\n`
  );
}

function cleanArticleMarkdown(markdown) {
  return String(markdown || "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "") // remove inline image tags
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function buildLlmsFullTxt(posts) {
  const lines = [
    "# BeeYield — Complete Knowledge Dossier (llms-full.txt)",
    "",
    "> BeeYield — Your Partner in Pollination & Traceable Honey. Founded in December 2020 in Kibwezi, Makueni County, Kenya by Timothy Nduva, Agatha Nduva, and Carole Nduva. BeeYield helps farmers maximize crop yields through Precision Pollination (our frames-per-acre model), protects bee colonies with 24/7 IoT monitoring, and produces pure, QR-traceable Kenyan honey.",
    "",
    `- Canonical Website: ${SITE_ORIGIN}/`,
    `- Short Directory: ${SITE_ORIGIN}/llms.txt`,
    `- Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    `- Contact: info@beeyield.com | +254 742 004 187 | Kibwezi Farm, Kibwezi, Makueni County, Kenya`,
    `- Last Updated: ${TODAY}`,
    "",
    "---",
    "",
    "## Verified 2026 Operational Facts",
    "",
    "- **Leadership & Biological Intelligence**: **Timothy Nduva** serves as **Chief AI Officer & CEO** (Co-Founder) at BeeYield, stepping up to lead the company's AI work, building Biological Intelligence: models that turn sensor, acoustic and satellite data into actionable insights for beekeepers, growers, and researchers worldwide. Co-founded with **Carole Mumbe** (COO & Co-Founder) and **Agatha Ndinda** (CTO & Co-Founder).",
    "- **Core Problem Solved (1st Priority)**: Commercial growers traditionally rent hive boxes with zero visibility into colony strength, queen status, or actual foraging activity during bloom.",
    "- **Secondary Problem Solved**: Severe honey bee colony losses across East Africa — **27.2%** seasonal colony losses in Kenya (icipe 2023/24) and **21.3%** across 9 Sub-Saharan African countries (PLOS ONE 2022/23).",
    "- **Unique Solution (Precision Pollination)**: BeeYield replaces blind hive-box rentals with a **frames-per-acre model** backed by live IoT telemetry. A strong 16-frame colony delivers ~30% more foraging force than two weak 8-frame hives.",
    "- **Managed Hives**: **140+ hives** (Langstroth 10-frame colonies) operating across Kibwezi and Makueni County, Kenya (6+ years of active beekeeping, 2020–2026).",
    "- **Live IoT Fleet**: **21 live IoT devices** deployed in Makueni hives since June 2026 — **20 Apisense** in-hive IoT devices plus **1 PLIP** (Pollination & Land Intelligence Platform) field unit.",
    "- **Technology Attribution**: **Apisense** (Poland) owns the VitalSensor in-hive hardware and Biological Intelligence software; BeeYield deploys Apisense hardware in East Africa under an official Global Field Partner agreement signed June 2026. **BeeYield** owns **PLIP**, **Ceba AI** (English, Kiswahili & Finnish), **BeeYield Dashboard**, **BeeVision / BeeHealthAI v2.0** (6-class photo screening + Varroa YOLO + FrameSense 4.9 mm comb scoring), **BeeSound Edge Acoustics v4.1**, **4-Modality Colony Fusion**, **Pan-African 7-AEZ Subspecies Calibration**, and **HoneyTrace QR**.",
    "- **Telemetry Monitored**: Brood temperature (optimal 34–36 °C), hive humidity, acoustic frequency signatures, colony weight via weight scales, and field microclimate.",
    "- **Pollination Impact**: **105+ acres** pollinated across 7 crops (mango — Apple & Ngowe, oranges, citrus, maize, vegetables, beans, sunflower), delivering an observed **9–18% yield lift**.",
    "- **Traceable Kenyan Honey**: **843.0 kg** of pure raw honey harvested across **423 verified batches** (2020–2026), cold-extracted below **35 °C**, low moisture (**<18%**, averaging **16.8%** in 2026), guided by the **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"*). Every jar carries a QR code verifiable at https://www.beeyield.com/verify.",
    "- **Conservation (Project Panda Miti)**: **2,500+ native bee-forage trees planted** toward a **45,000-tree** goal, sequestering an estimated **3.0 tonnes CO2/year**.",
    "",
    "---",
    "",
    "## Frequently Asked Questions (Quick Answers)",
    "",
    "### What is BeeYield?",
    "BeeYield is a Kenyan apiary technology company based in Kibwezi, Makueni County, Kenya (founded December 2020). BeeYield provides IoT-verified Precision Pollination services for commercial farms and produces pure, QR-traceable raw Kenyan honey.",
    "",
    "### How does BeeYield's Precision Pollination work?",
    "Instead of charging farmers per blind hive box, BeeYield uses a frames-per-acre model verified by 21 live IoT devices (20 Apisense in-hive devices and 1 BeeYield PLIP field unit). Farmers receive proof of colony strength, brood temperature, weight-scale trends, and foraging coverage throughout crop bloom.",
    "",
    "### How do I verify a jar of BeeYield honey?",
    "Scan the QR code on any BeeYield honey jar or enter its batch code at https://www.beeyield.com/verify to view its Kibwezi apiary origin, floral source, harvest date, moisture content, and cold-extraction record.",
    "",
    "### What is the BeeYield x Apisense partnership?",
    "Signed in June 2026, BeeYield is an official East African Global Field Partner of Apisense (Poland). Apisense provides VitalSensor in-hive hardware and Biological Intelligence, while BeeYield deploys the 20 Apisense IoT devices in Kenyan colonies alongside BeeYield's own PLIP field unit, Ceba AI, BeeYield Dashboard, Edge Sound Analysis, and HoneyTrace platform.",
    "",
    "### What crops does BeeYield pollinate in Kenya?",
    "BeeYield pollinates 105+ acres across mangoes (Apple and Ngowe), oranges, citrus, maize, vegetables, beans, and sunflowers in Makueni County and across Kenya, observing 9–18% yield improvements.",
    "",
    "---",
    "",
    "## Public Pages Directory",
    "",
    ...STATIC_ROUTES.map((r) => `- ${r.path === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${r.path}`}`),
    "",
    "---",
    "",
    `## Field Agronomy & Pollination Articles (${posts.length} Published Articles)`,
    "",
  ];

  for (const post of posts) {
    const url = `${SITE_ORIGIN}/blogs/${post.slug}`;
    lines.push(`### ${post.title}`);
    lines.push(`- URL: ${url}`);
    lines.push(`- Date: ${post.date} (${post.displayDate || post.date})`);
    lines.push(`- Category: ${post.category}`);
    lines.push(`- Author: ${post.author?.name || "Timothy Nduva"} — ${post.author?.role || "Chief AI Officer, CEO & Founder, BeeYield"}`);
    if (Array.isArray(post.tags) && post.tags.length > 0) {
      lines.push(`- Tags: ${post.tags.join(", ")}`);
    }
    if (post.excerpt) {
      lines.push("");
      lines.push(`**Summary:** ${post.excerpt}`);
    }
    const body = cleanArticleMarkdown(post.content);
    if (body) {
      lines.push("");
      lines.push(body);
    }
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  return lines.join("\n");
}

async function main() {
  const posts = await loadBlogPosts();
  const sitemapXml = buildSitemapXml(posts);
  const llmsFullTxt = buildLlmsFullTxt(posts);

  const sitemapPath = path.join(ROOT, "public", "sitemap.xml");
  const llmsFullPath = path.join(ROOT, "public", "llms-full.txt");

  await fs.writeFile(sitemapPath, sitemapXml, "utf8");
  await fs.writeFile(llmsFullPath, llmsFullTxt, "utf8");

  console.log(
    `[generate-geo-seo] Wrote public/sitemap.xml (${STATIC_ROUTES.length} static + ${posts.length} blog URLs) and public/llms-full.txt (${Buffer.byteLength(llmsFullTxt, "utf8")} bytes).`
  );
}

main().catch((err) => {
  console.error("[generate-geo-seo] Failed:", err);
  process.exit(1);
});
