/**
 * Build-time GEO / SEO / AEO generator.
 *
 * Dynamically bundles and reads:
 *  - src/data/blogPosts.ts (BLOG_POSTS)
 *  - src/data/pseo/cropsPseo.ts (CROP_PSEO_PAGES)
 *  - src/data/pseo/diseasesPseo.ts (DISEASE_PSEO_PAGES)
 *  - src/data/pseo/countiesPseo.ts (COUNTY_PSEO_PAGES)
 *  - src/data/pseo/honeyFloralPseo.ts (FLORAL_HONEY_PSEO_PAGES)
 *
 * Writes:
 *  1. public/sitemap.xml   - Canonical https://www.beeyield.com URLs for all
 *                            canonical public pages, 4 pSEO verticals, and
 *                            every /blogs/<slug> article (zero 308 redirects,
 *                            zero non-canonical aliases).
 *  2. public/llms-full.txt - Comprehensive machine-readable Markdown dossier
 *                            for AI search & answer engines (ChatGPT,
 *                            Perplexity, Claude, Gemini) with verified 2026
 *                            BeeYield facts, FAQs, all 4 pSEO verticals,
 *                            site map, and full articles.
 *  3. public/llms.txt      - Concise AI directory linking directly to EVERY
 *                            generated .md mirror, grouped cleanly.
 *  4. public/.../*.md      - Clean, zero-HTML-noise Markdown mirror files for
 *                            every canonical static page, blog post, crop,
 *                            disease, county, floral honey pSEO page, and
 *                            high-intent comparison page (/vs/*.md).
 *  5. public/data/beeyield-index.{json,md}
 *                          - Cite-worthy structured data index built directly
 *                            from live repo datasets and verified 2026 metrics.
 *
 * Run via: node scripts/generate-geo-seo.mjs
 */
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE_ORIGIN = "https://www.beeyield.com";
const DEFAULT_LASTMOD = "2026-12-21";

// Deterministic fallback lastmod dates for canonical static routes.
const STATIC_LASTMOD = {
  "/": "2026-12-21",
  "/pollination-services": "2026-12-21",
  "/precision-pollination": "2026-12-21",
  "/in-land-pollination": "2026-12-21",
  "/partners": "2026-12-21",
  "/crops-we-pollinate": "2026-12-21",
  "/pollination-request": "2026-12-21",
  "/honey": "2026-12-21",
  "/shop": "2026-12-21",
  "/traceability": "2026-12-21",
  "/blogs": "2026-12-21",
  "/technology": "2026-12-21",
  "/whatsapp": "2026-12-21",
  "/diseases": "2026-12-21",
  "/media": "2026-12-21",
  "/about": "2026-12-21",
  "/team": "2026-12-21",
  "/impact": "2026-12-21",
  "/esg": "2026-12-21",
  "/panda-miti": "2026-12-21",
  "/careers": "2026-12-21",
  "/contact": "2026-12-21",
  "/privacy": "2026-12-21",
  "/terms": "2026-12-21",
};

// Canonical public routes only (308-redirect paths `/tools`, `/ourstory`,
// `/our-story`, `/pandamiti`, `/commitment`, `/sdg`, `/learn` and non-canonical
// HTTP 200 aliases `/verify`, `/pollination-solutions` are intentionally excluded
// from sitemap.xml while remaining handled by vercel.json / router mounts).
const STATIC_ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0", files: ["src/pages/PollinationServices.tsx"] },
  { path: "/pollination-services", changefreq: "weekly", priority: "0.9", files: ["src/pages/PollinationServices.tsx"] },
  { path: "/precision-pollination", changefreq: "weekly", priority: "0.9", files: ["src/pages/PrecisionPollination.tsx"] },
  { path: "/in-land-pollination", changefreq: "weekly", priority: "0.9", files: ["src/pages/InLandPollinationPlatform.tsx"] },
  { path: "/partners", changefreq: "weekly", priority: "0.8", files: ["src/pages/PollinationSolutions.tsx"] },
  { path: "/crops-we-pollinate", changefreq: "monthly", priority: "0.8", files: ["src/pages/CropsWePollinate.tsx"] },
  { path: "/pollination-request", changefreq: "monthly", priority: "0.8", files: ["src/pages/PollinationRequest.tsx"] },
  { path: "/honey", changefreq: "weekly", priority: "0.9", files: ["src/pages/HoneyLanding.tsx"] },
  { path: "/shop", changefreq: "daily", priority: "0.9", files: ["src/pages/Shop.tsx"] },
  { path: "/traceability", changefreq: "weekly", priority: "0.8", files: ["src/pages/Traceability.tsx"] },
  { path: "/blogs", changefreq: "weekly", priority: "0.9", files: ["src/pages/Blogs.tsx", "src/data/blogPosts.ts"] },
  { path: "/technology", changefreq: "weekly", priority: "0.9", files: ["src/pages/Tools.tsx"] },
  { path: "/whatsapp", changefreq: "weekly", priority: "0.8", files: ["src/pages/WhatsAppOnboarding.tsx"] },
  { path: "/diseases", changefreq: "monthly", priority: "0.8", files: ["src/pages/Diseases.tsx"] },
  { path: "/media", changefreq: "weekly", priority: "0.7", files: ["src/pages/Media.tsx"] },
  { path: "/about", changefreq: "monthly", priority: "0.8", files: ["src/pages/OurStory.tsx"] },
  { path: "/team", changefreq: "monthly", priority: "0.7", files: ["src/pages/Team.tsx"] },
  { path: "/impact", changefreq: "monthly", priority: "0.8", files: ["src/pages/Impact.tsx"] },
  { path: "/esg", changefreq: "monthly", priority: "0.8", files: ["src/pages/ESG.tsx"] },
  { path: "/panda-miti", changefreq: "monthly", priority: "0.7", files: ["src/pages/PandaMiti.tsx"] },
  { path: "/careers", changefreq: "monthly", priority: "0.6", files: ["src/pages/Careers.tsx"] },
  { path: "/contact", changefreq: "monthly", priority: "0.6", files: ["src/pages/Contact.tsx"] },
  { path: "/privacy", changefreq: "yearly", priority: "0.3", files: ["src/pages/Privacy.tsx"] },
  { path: "/terms", changefreq: "yearly", priority: "0.3", files: ["src/pages/Terms.tsx"] },
  { path: "/is-beeyield-legit", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-precision-pollination-worth-it", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/does-pesticide-spraying-kill-rented-bees", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-beeyield-honey-pure-or-adulterated", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-bee-health-ai-accurate", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-it-safe-to-share-farm-data", changefreq: "monthly", priority: "0.7", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/cancel-and-refunds", changefreq: "monthly", priority: "0.6", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/security-and-data", changefreq: "monthly", priority: "0.7", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/reviews", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/status", changefreq: "weekly", priority: "0.6", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/research/methodology", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/do-bees-increase-mango-yield", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/how-many-hives-per-acre-do-i-need", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/are-rented-bees-dangerous-to-workers", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/how-much-does-precision-pollination-cost", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/how-to-tell-if-honey-is-pure-in-kenya", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-raw-honey-safe-for-babies", changefreq: "monthly", priority: "0.7", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/does-beekeeping-work-in-dry-areas", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/is-beeyield-ceba-ai-free", changefreq: "monthly", priority: "0.7", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/how-does-apisense-sensor-work", changefreq: "monthly", priority: "0.8", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
  { path: "/does-beeyield-ship-honey-outside-nairobi", changefreq: "monthly", priority: "0.7", files: ["src/data/pseo/trustPages.ts", "src/pages/TrustPage.tsx"] },
];

const STATIC_LABELS = {
  "/": "BeeYield Home",
  "/pollination-services": "Commercial Orchard Beehive Rental",
  "/precision-pollination": "Frames-Per-Acre Precision Pollination",
  "/in-land-pollination": "In-Land Pollination Platform (PLIP)",
  "/partners": "Partners & Solutions",
  "/crops-we-pollinate": "Crops We Pollinate",
  "/pollination-request": "Request Pollination",
  "/honey": "Traceable Raw Honey",
  "/shop": "Online Honey Shop",
  "/traceability": "HoneyTrace QR Verification",
  "/blogs": "Field Agronomy & Pollination Blog",
  "/technology": "Technology & AI Stack",
  "/whatsapp": "Ceba AI on WhatsApp",
  "/diseases": "Bee Diseases & Pests",
  "/media": "Media & Field Dispatches",
  "/about": "About BeeYield & Our Story",
  "/team": "Team & Leadership",
  "/impact": "Impact Report (2020-2026)",
  "/esg": "ESG & UN SDGs",
  "/panda-miti": "Project Panda Miti",
  "/careers": "Careers",
  "/contact": "Contact Us",
  "/privacy": "Privacy Policy",
  "/terms": "Terms of Service",
};

const moduleCache = new Map();

function resolveTsPath(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.jsx`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
  ];
  return candidates.find((p) => fsSync.existsSync(p) && fsSync.statSync(p).isFile());
}

async function bundleTsModule(relPath) {
  if (moduleCache.has(relPath)) return moduleCache.get(relPath);
  const entry = path.join(ROOT, relPath);
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "es2022",
    logLevel: "silent",
    plugins: [
      {
        name: "beeyield-geo-seo-loader",
        setup(pluginBuild) {
          pluginBuild.onResolve(
            { filter: /\.(png|jpe?g|webp|svg|ico|woff2?|css)(\?.*)?$/i },
            (args) => ({ path: args.path, namespace: "asset-stub" })
          );

          pluginBuild.onResolve(
            { filter: /^(jspdf|html2canvas|qrcode|leaflet|recharts|framer-motion)$/ },
            (args) => ({ path: args.path, namespace: "browser-lib-stub" })
          );

          pluginBuild.onResolve({ filter: /^@\// }, (args) => {
            const sub = args.path.slice(2);
            const resolved = resolveTsPath(path.join(ROOT, "src", sub));
            if (resolved) return { path: resolved };
            return { path: args.path, namespace: "missing-stub" };
          });

          pluginBuild.onLoad({ filter: /.*/, namespace: "asset-stub" }, () => ({
            contents: 'export default "/logo.png";',
            loader: "js",
          }));

          pluginBuild.onLoad({ filter: /.*/, namespace: "browser-lib-stub" }, () => ({
            contents: "export default {};",
            loader: "js",
          }));

          pluginBuild.onLoad({ filter: /.*/, namespace: "missing-stub" }, () => ({
            contents: "export default {};",
            loader: "js",
          }));
        },
      },
    ],
  });

  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
  const mod = await import(dataUrl);
  moduleCache.set(relPath, mod);
  return mod;
}

const gitDateCache = new Map();

function getGitLastMod(files, fallback = DEFAULT_LASTMOD) {
  const key = `${files.join("|")}::${fallback}`;
  if (gitDateCache.has(key)) return gitDateCache.get(key);
  let resolved = fallback;
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", ...files], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) {
      resolved = out;
    }
  } catch {
    // Keep deterministic fallback when git metadata is unavailable
  }
  gitDateCache.set(key, resolved);
  return resolved;
}

function normalizeDate(dateStr, fallback = DEFAULT_LASTMOD) {
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return dateStr.trim();
  }
  return fallback;
}

function filterIndexable(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.filter((entry) => entry && entry.slug && entry.indexable !== false);
}

async function loadAllContent() {
  const [blogsMod, cropsMod, diseasesMod, countiesMod, honeyMod] = await Promise.all([
    bundleTsModule("src/data/blogPosts.ts"),
    bundleTsModule("src/data/pseo/cropsPseo.ts"),
    bundleTsModule("src/data/pseo/diseasesPseo.ts"),
    bundleTsModule("src/data/pseo/countiesPseo.ts"),
    bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
  ]);

  return {
    posts: Array.isArray(blogsMod.BLOG_POSTS) ? blogsMod.BLOG_POSTS : [],
    crops: filterIndexable(cropsMod.CROP_PSEO_PAGES),
    diseases: filterIndexable(diseasesMod.DISEASE_PSEO_PAGES),
    counties: filterIndexable(countiesMod.COUNTY_PSEO_PAGES),
    florals: filterIndexable(honeyMod.FLORAL_HONEY_PSEO_PAGES),
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function routeToMdRelPath(routePath) {
  if (routePath === "/" || routePath === "") return "index.md";
  return `${routePath.replace(/^\/+|\/+$/g, "")}.md`;
}

function routeToCanonicalUrl(routePath) {
  return routePath === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${routePath}`;
}

function routeToMdUrl(routePath) {
  return `${SITE_ORIGIN}/${routeToMdRelPath(routePath)}`;
}

/**
 * Strip raw HTML tags and embedded non-markdown blocks (<script>, <style>,
 * <svg>, <iframe>) while preserving numeric inequalities like `<18%` or `<35 C`.
 */
function stripHtmlNoise(input) {
  return String(input || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|tr|section|article|blockquote|ul|ol|table)>/gi, "\n")
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeMdCell(text) {
  return stripHtmlNoise(text).replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
}

function mdHeader(title, routePath, lastmod) {
  return [
    `# ${stripHtmlNoise(title)}`,
    "",
    `> Canonical: ${routeToCanonicalUrl(routePath)}`,
    `> Markdown: ${routeToMdUrl(routePath)}`,
    `> Updated: ${lastmod}`,
    "",
  ].join("\n");
}

function mdFooter() {
  return [
    "---",
    "",
    "## Machine-Readable Resources & Contact",
    "",
    `- [BeeYield llms.txt Directory](${SITE_ORIGIN}/llms.txt)`,
    `- [Complete Knowledge Dossier (llms-full.txt)](${SITE_ORIGIN}/llms-full.txt)`,
    `- [Homepage Markdown Mirror](${SITE_ORIGIN}/index.md)`,
    `- [XML Sitemap](${SITE_ORIGIN}/sitemap.xml)`,
    "- Contact: [info@beeyield.com](mailto:info@beeyield.com) | [+254 742 004 187](tel:+254742004187) | WhatsApp: https://wa.me/254742004187 | Kibwezi Farm, Kibwezi, Makueni County, Kenya",
    "",
  ].join("\n");
}

function formatFaqSection(faqs) {
  if (!Array.isArray(faqs) || faqs.length === 0) return "";
  const lines = ["## Frequently Asked Questions", ""];
  for (const faq of faqs) {
    if (!faq?.question || !faq?.answer) continue;
    lines.push(`### ${stripHtmlNoise(faq.question)}`);
    lines.push(stripHtmlNoise(faq.answer));
    lines.push("");
  }
  return lines.join("\n");
}

function buildSitemapXml({ posts, crops, diseases, counties, florals }) {
  const urls = [];
  const seenLocs = new Set();

  const pushUrl = (routePath, lastmod, changefreq, priority) => {
    const loc = routeToCanonicalUrl(routePath);
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    urls.push(
      `  <url>\n` +
        `    <loc>${escapeXml(loc)}</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>${changefreq}</changefreq>\n` +
        `    <priority>${priority}</priority>\n` +
        `  </url>`
    );
  };

  for (const route of STATIC_ROUTES) {
    const fallback = STATIC_LASTMOD[route.path] ?? DEFAULT_LASTMOD;
    const lastmod = getGitLastMod(route.files, fallback);
    pushUrl(route.path, lastmod, route.changefreq, route.priority);
  }

  const cropsLastMod = getGitLastMod(
    ["src/data/pseo/cropsPseo.ts", "src/pages/pseo/CropPollinationGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const crop of crops) {
    pushUrl(`/crops/${crop.slug}`, normalizeDate(crop.updatedAt, cropsLastMod), "monthly", "0.8");
  }

  const countiesLastMod = getGitLastMod(
    ["src/data/pseo/countiesPseo.ts", "src/pages/pseo/CountyPollinationGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const county of counties) {
    pushUrl(`/pollination/${county.slug}`, normalizeDate(county.updatedAt, countiesLastMod), "monthly", "0.8");
  }

  const floralsLastMod = getGitLastMod(
    ["src/data/pseo/honeyFloralPseo.ts", "src/pages/pseo/FloralHoneyGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const floral of florals) {
    pushUrl(`/honey/${floral.slug}`, normalizeDate(floral.updatedAt, floralsLastMod), "monthly", "0.8");
  }

  const diseasesLastMod = getGitLastMod(
    ["src/data/pseo/diseasesPseo.ts", "src/pages/pseo/DiseaseGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const disease of diseases) {
    pushUrl(`/diseases/${disease.slug}`, normalizeDate(disease.updatedAt, diseasesLastMod), "monthly", "0.8");
  }

  for (const post of posts) {
    if (!post?.slug) continue;
    pushUrl(`/blogs/${post.slug}`, normalizeDate(post.date), "monthly", "0.8");
  }

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.join("\n") +
    `\n</urlset>\n`
  );
}

function cleanArticleMarkdown(markdown) {
  return stripHtmlNoise(String(markdown || "").replace(/!\[([^\]]*)\]\([^)]+\)/g, ""));
}

function buildStaticMirror(routePath, lastmod, content) {
  const { posts, crops, diseases, counties, florals } = content;
  const countyLinks = counties.map((c) => `- [${c.countyName} County Pollination Guide](${SITE_ORIGIN}/pollination/${c.slug}.md)`).join("\n");
  const cropLinks = crops.map((c) => `- [${c.cropName} Pollination Guide](${SITE_ORIGIN}/crops/${c.slug}.md)`).join("\n");
  const floralLinks = florals.map((f) => `- [${f.floralName}](${SITE_ORIGIN}/honey/${f.slug}.md)`).join("\n");
  const diseaseLinks = diseases.map((d) => `- [${d.name} (${d.scientificName})](${SITE_ORIGIN}/diseases/${d.slug}.md)`).join("\n");
  const blogLinks = posts.map((p) => `- [${p.title}](${SITE_ORIGIN}/blogs/${p.slug}.md) (${p.date})`).join("\n");

  const builders = {
    "/": () => [
      mdHeader("BeeYield: Your Partner in Pollination", "/", lastmod),
      "> **In one sentence:** BeeYield is **your partner in pollination**, helping Kenyan and East African farmers raise crop yields by 9-18% with sensor-verified bee colonies, keeping honey bees healthy with 21 live IoT units and Bee Health AI, and proving every jar of raw Kenyan honey is 100% pure via HoneyTrace QR verification.",
      "",
      "- **Headquarters:** Kibwezi Farm, Kibwezi, Makueni County, Kenya (founded December 2020)",
      "- **Email:** [info@beeyield.com](mailto:info@beeyield.com) | **Phone:** [+254 742 004 187](tel:+254742004187) | **WhatsApp:** https://wa.me/254742004187",
      "",
      "## Verified Snapshot (2020-2026)",
      "",
      "| Metric | Verified Value | Source / Standard |",
      "|---|---|---|",
      "| **Managed Hives** | **140+ active Langstroth hives** (184 Kibwezi stands) | `canonicalHarvests.ts` / Kibwezi Field Ledger |",
      "| **Pollinated Footprint** | **105+ acres** (mangoes Apple & Ngowe, avocado, citrus, oranges, sunflower, beans, maize, vegetables) | BeeYield Grower Records |",
      "| **Observed Yield Lift** | **9-18% crop yield increase** | Partner-farm observational records |",
      "| **Live IoT Telemetry** | **21 live IoT units in Makueni** (20 Apisense VitalSensors + 1 BeeYield PLIP station with 2 Intelligent Hives scales) | June 2026 Global Field Partner deployment |",
      "| **Verified Raw Honey** | **843.0 kg across 423 verified batches** (2020-2026) | HoneyTrace & `YEAR_PLANS` |",
      "| **Extraction & Purity** | Cold-extracted **<35 C**, **<18% moisture** (**16.8%** 2026 avg), **50/50 Ethical Harvest Rule** | Codex CXS 12-1981 & KEBS KS EAS 36:2020 |",
      "| **Habitat Restoration** | **2,500+ native bee-forage trees planted** toward **45,000** goal (~**3.0 tonnes CO2/year**) | Project Panda Miti, Makueni |",
      "",
      "## The 3 Problems BeeYield Solves",
      "",
      "1. **Blind hive rentals waste farmers' money:** Farmers usually pay per hive box without knowing if the bees inside are healthy, strong, or actually visiting flowers during bloom.",
      "2. **High bee colony losses go unseen until it is too late:** Kenyan beekeepers lose an average of **27.2%** of colonies in a single active season (*icipe*, 2023/24) and **21.3%** across 9 Sub-Saharan African countries (*PLOS ONE*, 2022/23) to *Varroa destructor* mites, pests, drought/dearth, absconding, heat stress, and queen failure.",
      "3. **Fake honey hurts honest farmers and buyers:** Adulterated honey mixed with sugar syrup makes consumers distrust labels and pushes down farm-gate prices.",
      "",
      "## The BeeYield Solution",
      "",
      "### 1. Precision Pollination (Frames-Per-Acre, Not Empty Boxes)",
      "Instead of guessing box counts, BeeYield counts **active frames of bees and brood per acre** and matches colony placement to each crop's bloom window and weather. A strong 16-frame Langstroth colony delivers roughly **30% more foraging force** than two weak 8-frame hives (*Farrar, 1937; Delaplane & Mayer, 2000*).",
      "",
      "### 2. Connected Hives, Smartphone Bee Health AI & Ceba AI",
      "- **21 live IoT units in Makueni:** **20 Apisense VitalSensors** (June 2026 Global Field Partner agreement with Apisense, Poland) + **1 BeeYield PLIP** cellular field station paired with **2 Intelligent Hives** (Poland) under-hive load-cell weight scales.",
      "- **BeeVision v3.0 / BeeHealthAI & FrameSense v2 (4.9 mm):** Smartphone image screening calibrated for *Apis mellifera scutellata*.",
      "- **BeeSound Edge Acoustics v5.0:** Fast acoustic screening for queenlessness, swarming, and colony stress.",
      "- **Clinical & IPM Disclosure:** Tier 1 screening aids that complement, and never replace, Tier 2 **COLOSS BEEBOOK** confirmatory physical diagnostics (such as 300-bee mite washes).",
      "- **Ceba AI Copilot:** English, Kiswahili, and Finnish on the Web Dashboard; English & Kiswahili on [WhatsApp](https://www.beeyield.com/whatsapp).",
      "",
      "### 3. Pure, QR-Traceable Raw Kenyan Honey (HoneyTrace)",
      "**843.0 kg** harvested across **423 verified batches** (2020-2026), cold-extracted below **35 C**, **100% synthetic-miticide-free (organic IPM only)**, tested to **<18% moisture** (**16.8%** 2026 avg; Codex CXS 12-1981 & KEBS **KS EAS 36:2020** <=20.0%), under our **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"*). Retail benchmark: **KES 1,000/kg** (250g KES 250, 500g KES 500, 1kg KES 1,000). Verify at https://www.beeyield.com/traceability.",
      "",
      "### 4. Habitat Restoration (Project Panda Miti)",
      "**2,500+ indigenous and drought-adapted dryland bee-forage trees planted** toward our **45,000-tree** goal in Makueni County, capturing ~**3.0 tonnes CO2/year**.",
      "",
      "### 5. Leadership & Biological Intelligence",
      "**Timothy Nduva** (Chief AI Officer, CEO & Co-Founder), **Carole Mumbe** (COO & Co-Founder), and **Agatha Ndinda** (CTO & Co-Founder).",
      "",
      formatFaqSection([
        {
          question: "What makes BeeYield different from traditional hive rental?",
          answer: "Traditional rentals charge per box with zero proof of bee strength. As your partner in pollination, BeeYield verifies active frames per acre, tracks colony health with 21 live IoT units, and gives farmers clear pollination reports from bloom start to harvest.",
        },
        {
          question: "How many hives do I need per acre?",
          answer: "Stocking rates depend on crop biology and bloom length: Mango typically needs 2-4 hives/acre (24 target FPA), Avocado 2-4 hives/acre, Citrus 2-3 hives/acre, and Sunflower 1.5-3 hives/acre. Request a farm plan at https://www.beeyield.com/pollination-request.",
        },
        {
          question: "How do I verify a jar of BeeYield honey?",
          answer: "Scan the QR label on the jar or enter the batch code at https://www.beeyield.com/traceability to inspect its Kibwezi apiary origin, floral source, harvest date, moisture reading, and cold-extraction record.",
        },
        {
          question: "Where does BeeYield operate?",
          answer: "BeeYield is headquartered at Kibwezi Farm, Kibwezi, Makueni County, Kenya, serving orchards, smallholder growers, and partners across Kenya and East Africa.",
        },
      ]),
      "## Key Hubs (Markdown Mirrors)",
      "",
      `- [Commercial Orchard Beehive Rental](${SITE_ORIGIN}/pollination-services.md)`,
      `- [Frames-Per-Acre Precision Pollination](${SITE_ORIGIN}/precision-pollination.md)`,
      `- [Crops We Pollinate](${SITE_ORIGIN}/crops-we-pollinate.md)`,
      `- [Traceable Raw Honey](${SITE_ORIGIN}/honey.md)`,
      `- [Bee Diseases & Pests](${SITE_ORIGIN}/diseases.md)`,
      `- [Field Agronomy & Pollination Blog](${SITE_ORIGIN}/blogs.md)`,
      `- [Technology & AI Stack](${SITE_ORIGIN}/technology.md)`,
      `- [HoneyTrace QR Verification](${SITE_ORIGIN}/traceability.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/pollination-services": () => [
      mdHeader("Commercial Orchard Beehive Rental in Kenya", "/pollination-services", lastmod),
      "> **Your partner in pollination.** Managed Langstroth beehive rental contracts across Kenya backed by live IoT telemetry and our frames-per-acre model.",
      "",
      "## Key Service Highlights",
      "",
      "- **Active Managed Fleet:** 140+ active managed Langstroth hives (184 Kibwezi stands) protecting 2.4M+ honey bees.",
      "- **Pollinated Footprint:** 105+ contracted acres across mangoes (Apple & Ngowe), avocado, citrus, oranges, sunflower, beans, and vegetables.",
      "- **Observed Yield Lift:** 9-18% higher crop yields on partner-farm observational records.",
      "- **Live Telemetry:** 21 live IoT units in Makueni (20 Apisense VitalSensors + 1 BeeYield PLIP station paired with 2 Intelligent Hives load-cell scales).",
      "- **Colony Protection:** 12-hour spray guard alerts and mid-bloom colony swaps when needed.",
      "",
      "## Next Steps",
      "",
      `- [Request a Custom Pollination Plan](${SITE_ORIGIN}/pollination-request.md)`,
      `- [Explore Precision Pollination Methodology](${SITE_ORIGIN}/precision-pollination.md)`,
      `- [Browse Crops We Pollinate](${SITE_ORIGIN}/crops-we-pollinate.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/precision-pollination": () => [
      mdHeader("Frames-Per-Acre Precision Pollination", "/precision-pollination", lastmod),
      "> **Your partner in pollination.** BeeYield replaces blind hive-box rentals with a **frames-per-acre (FPA)** model verified by live IoT hive sensors.",
      "",
      "## Why Frames-Per-Acre Beats Counting Boxes",
      "",
      "A strong 16-frame Langstroth colony delivers roughly **30% more foraging force** than two weak 8-frame hives (*Farrar, 1937; Delaplane & Mayer, 2000*). Grading active brood and worker frames before delivery ensures farmers pay for working pollinators, not empty boxes.",
      "",
      "## Verified Telemetry Stack",
      "",
      "- **21 live IoT units** deployed in Makueni since June 2026 (20 Apisense VitalSensors + 1 BeeYield PLIP cellular field station with 2 Intelligent Hives load-cell weight scales).",
      "- Tracks brood temperature (optimal 34-36 C), hive humidity, acoustic frequency signatures, colony weight, and field microclimate.",
      "",
      `## Kenyan County Pollination Guides (${counties.length} Counties)`,
      "",
      countyLinks,
      "",
      mdFooter(),
    ].join("\n"),

    "/in-land-pollination": () => [
      mdHeader("In-Land Pollination Platform (PLIP)", "/in-land-pollination", lastmod),
      "> **Your partner in pollination.** Field-level colony placement, flight coverage mapping, and weather-adjusted bloom tracking powered by BeeYield's Pollination & Land Intelligence Platform (PLIP).",
      "",
      "## What PLIP Monitors",
      "",
      "- **Live Field Station:** 1 BeeYield PLIP cellular field station paired with **2 Intelligent Hives** (Poland) under-hive load-cell weight scales.",
      "- **Companion Fleet:** Integrates telemetry from **20 Apisense VitalSensors** deployed in Makueni County hives since June 2026.",
      "- **Metrics:** Brood temperature (34-36 C), hive humidity, colony weight trends, acoustic foraging signatures, and local microclimate.",
      "- **Attribution:** Intelligent Hives supplies load-cell scale hardware; BeeYield owns and operates the PLIP software and cloud platform.",
      "",
      `- [Full Technology & AI Stack](${SITE_ORIGIN}/technology.md)`,
      `- [Commercial Orchard Beehive Rental](${SITE_ORIGIN}/pollination-services.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/partners": () => [
      mdHeader("BeeYield Partners & Solutions", "/partners", lastmod),
      "> **Your partner in pollination.** BeeYield collaborates with hardware, research, and agricultural partners to bring sensor-verified pollination and pure Kenyan honey to East Africa.",
      "",
      "## Technology & Field Partners",
      "",
      "- **Apisense (Poland):** Official Global Field Partner agreement signed June 2026. Apisense provides VitalSensor in-hive hardware and Biological Intelligence software; BeeYield deploys 20 Apisense devices in Makueni hives.",
      "- **Intelligent Hives (Poland):** Supplies under-hive load-cell weight scale hardware integrated into BeeYield's Pollination & Land Intelligence Platform (PLIP) cellular field station.",
      "- **Kenyan Farmers & Growers:** 105+ contracted acres across Makueni County and surrounding regions observing 9-18% yield lifts.",
      "",
      "## BeeYield-Owned Stack",
      "",
      "BeeYield owns and operates **PLIP software/cloud**, **Ceba AI** (Web & WhatsApp), **BeeYield Dashboard**, **BeeVision v3.0 / BeeHealthAI + FrameSense v2**, **BeeSound Edge Acoustics v5.0**, and **HoneyTrace QR**.",
      "",
      `- [Contact Partnerships](${SITE_ORIGIN}/contact.md)`,
      `- [Technology & AI Stack](${SITE_ORIGIN}/technology.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/crops-we-pollinate": () => [
      mdHeader("Crops We Pollinate in Kenya", "/crops-we-pollinate", lastmod),
      "> **Your partner in pollination.** Exact frames-per-acre (FPA) and hives-per-acre guides for commercial and smallholder crops across Kenya.",
      "",
      "## Verified Pollination Footprint",
      "",
      "- **105+ acres pollinated** across mangoes (Apple & Ngowe), avocado, citrus, oranges, sunflower, beans, and vegetables (plus maize-legume/vegetable intercrop forage).",
      "- **Observed Yield Lift:** 9-18% higher crop yields on partner-farm observational records.",
      "",
      `## Crop Pollination Guides (${crops.length} Crops)`,
      "",
      cropLinks,
      "",
      mdFooter(),
    ].join("\n"),

    "/pollination-request": () => [
      mdHeader("Request a Pollination Plan", "/pollination-request", lastmod),
      "> **Your partner in pollination.** Book graded Langstroth colonies and request a tailored frames-per-acre pollination plan for your Kenyan farm.",
      "",
      "## What to Prepare",
      "",
      "- **Crop type & variety** (e.g., Apple or Ngowe mango, Hass avocado, citrus, sunflower, beans)",
      "- **Total acreage & county location** (e.g., Makueni, Machakos, Kiambu, Murang'a, Meru)",
      "- **Expected bloom window** (target colony delivery at 10-15% open bloom)",
      "- **Recent spray history** (broad-spectrum insecticides must finish at least 10 days before hive arrival)",
      "",
      "## Direct Contact",
      "",
      "- Email: [info@beeyield.com](mailto:info@beeyield.com)",
      "- Phone: [+254 742 004 187](tel:+254742004187)",
      "- WhatsApp: https://wa.me/254742004187",
      "",
      mdFooter(),
    ].join("\n"),

    "/honey": () => [
      mdHeader("Traceable Kenyan Raw Honey & Floral Origins", "/honey", lastmod),
      "> **Your partner in pollination.** Pure, single-origin and multifloral Kenyan raw honey verified via HoneyTrace QR codes.",
      "",
      "## Verified Honey Ledger (2020-2026)",
      "",
      "| Metric | Verified Value |",
      "|---|---|",
      "| **Total Harvested** | **843.0 kg** across **423 verified batches** |",
      "| **Extraction Method** | Cold-extracted **<35 C** |",
      "| **Moisture Standard** | **<18%** internal target (**16.8%** 2026 avg; KEBS **KS EAS 36:2020** & Codex CXS 12-1981 <=20.0%) |",
      "| **Chemical Policy** | **100% synthetic-miticide-free (organic IPM only)** |",
      "| **Ethical Rule** | **50/50 Ethical Harvest Rule** (\"the bees always eat first\") |",
      "| **Retail Benchmark** | **KES 1,000/kg** (250g KES 250, 500g KES 500, 1kg KES 1,000) |",
      "",
      `## Floral Honey Guides (${florals.length} Origins)`,
      "",
      floralLinks,
      "",
      `- [Verify a Honey Batch (HoneyTrace)](${SITE_ORIGIN}/traceability.md)`,
      `- [Order Online at the BeeYield Shop](${SITE_ORIGIN}/shop.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/shop": () => [
      mdHeader("BeeYield Online Honey Shop", "/shop", lastmod),
      "> **Your partner in pollination.** Order pure, HoneyTrace QR-verified raw Kenyan honey directly from Kibwezi, Makueni County.",
      "",
      "## Pack Sizes & Retail Benchmark Pricing",
      "",
      "| Pack Size | Price (KES) |",
      "|---|---|",
      "| **250g Jar** | **KES 250** |",
      "| **500g Jar** | **KES 500** |",
      "| **1kg Jar** | **KES 1,000** |",
      "",
      "## Purity Guarantee",
      "",
      "- **843.0 kg** traced across **423 verified batches** (2020-2026).",
      "- Cold-extracted below **35 C**, **<18% moisture** (**16.8%** 2026 avg; KEBS **KS EAS 36:2020** compliant).",
      "- Every jar includes a QR code verifiable at https://www.beeyield.com/traceability.",
      "",
      `- [Explore Floral Honey Origins](${SITE_ORIGIN}/honey.md)`,
      `- [Verify Any Honey Batch](${SITE_ORIGIN}/traceability.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/traceability": () => [
      mdHeader("HoneyTrace QR Verification", "/traceability", lastmod),
      "> **Your partner in pollination.** Scan the QR code on any BeeYield honey jar or enter its batch code to verify Kibwezi apiary origin, floral source, harvest date, moisture content, and cold-extraction record.",
      "",
      "## What HoneyTrace Verifies",
      "",
      "- **Verified Ledger:** **843.0 kg** harvested across **423 verified batches** (2020-2026).",
      "- **Moisture Standard:** Internal Export Grade A **<18%** (averaging **16.8%** in 2026; compliant with Codex CXS 12-1981 & KEBS **KS EAS 36:2020** <=20.0%).",
      "- **Extraction Temperature:** Cold-extracted below **35 C**.",
      "- **Ethical Reserve:** **50/50 Ethical Harvest Rule** (\"the bees always eat first\").",
      "- **Purity:** **100% synthetic-miticide-free (organic IPM only)**.",
      "",
      `- [Browse Floral Honey Guides](${SITE_ORIGIN}/honey.md)`,
      `- [Order Verified Raw Honey](${SITE_ORIGIN}/shop.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/blogs": () => [
      mdHeader("Field Agronomy & Pollination Blog", "/blogs", lastmod),
      "> **Your partner in pollination.** Research-backed articles on precision pollination, African honey production, hive temperature, bee health AI, and honey traceability.",
      "",
      `## Published Articles (${posts.length})`,
      "",
      blogLinks,
      "",
      mdFooter(),
    ].join("\n"),

    "/technology": () => [
      mdHeader("BeeYield Technology & AI Stack", "/technology", lastmod),
      "> **Your partner in pollination.** Connecting 21 live IoT hive units, smartphone Bee Health AI, Ceba AI, and HoneyTrace QR across Makueni County, Kenya.",
      "",
      "## Technology Layers & Clear Attribution",
      "",
      "| Layer | System / Partner | Purpose |",
      "|---|---|---|",
      "| **In-Hive IoT Hardware** | **20 Apisense VitalSensors** (Apisense, Poland; June 2026 Global Field Partner) | Continuous brood temperature (34-36 C), humidity, acoustics, and Biological Intelligence |",
      "| **Weight & Field Station** | **1 BeeYield PLIP Station** + **2 Intelligent Hives** load-cell scales (Poland) | Cellular telemetry, colony weight trends, and local microclimate |",
      "| **Vision AI** | **BeeVision v3.0 / BeeHealthAI** + **FrameSense v2** (3-pass, 4.9 mm) | Comb scoring calibrated for *Apis mellifera scutellata* |",
      "| **Acoustic AI** | **BeeSound Edge Acoustics v5.0** (browser runtime v3.0) | Early screening for queenlessness, swarming, and colony stress |",
      "| **Fusion & Dashboard** | **4-Modality Colony Fusion** & **BeeYield Dashboard** | Combines vision, sound, air, and weight into clear alerts |",
      "| **AI Copilot** | **Ceba AI** (Web: EN, SW, FI; WhatsApp: EN, SW) | Plain-language field guidance grounded in COLOSS BEEBOOK IPM |",
      "| **Traceability** | **HoneyTrace QR** | Batch-level honey verification across 423 batches (843.0 kg) |",
      "",
      "## Clinical & IPM Disclosure",
      "",
      "BeeVision, FrameSense, and BeeSound are **Tier 1 screening aids** that complement, and never replace, **Tier 2 COLOSS BEEBOOK** confirmatory physical diagnostics (such as 300-bee alcohol/soap washes). Published Apisense VitalSensor benchmarks (up to 95% recognition / 85% spread prediction) represent laboratory validation alongside ongoing 2026 Makueni field trials.",
      "",
      `- [Ceba AI on WhatsApp](${SITE_ORIGIN}/whatsapp.md)`,
      `- [In-Land Pollination Platform (PLIP)](${SITE_ORIGIN}/in-land-pollination.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/whatsapp": () => [
      mdHeader("Ceba AI on WhatsApp", "/whatsapp", lastmod),
      "> **Your partner in pollination.** Plain-language apiary copilot available in **English and Kiswahili** on WhatsApp (plus Finnish on the Web Dashboard).",
      "",
      "## Capabilities",
      "",
      "- **Voice & Text Checklists:** Log hive inspections, brood status, and floral conditions directly from the apiary.",
      "- **Spray Guard Alerts:** Timely reminders to protect foraging bees during crop bloom.",
      "- **Tier 1 Comb & Audio Screening:** Triage colonies before scheduling Tier 2 **COLOSS BEEBOOK** confirmatory physical inspections.",
      "- **Direct Access:** https://wa.me/254742004187",
      "",
      `- [BeeYield Technology & AI Stack](${SITE_ORIGIN}/technology.md)`,
      `- [Bee Diseases & Pests](${SITE_ORIGIN}/diseases.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/diseases": () => [
      mdHeader("Honey Bee Diseases, Pests & IPM Guides", "/diseases", lastmod),
      "> **Your partner in pollination.** Plain-English identification, COLOSS BEEBOOK testing thresholds, and organic IPM management across East African apiaries.",
      "",
      "Kenya lost **27.2%** of managed colonies in a single active season (*icipe*, 2023/24) and **21.3%** across 9 Sub-Saharan African countries (*PLOS ONE*, 2022/23). Early screening protects both pollination strength and residue-free honey.",
      "",
      `## Diagnostic Guides (${diseases.length} Guides)`,
      "",
      diseaseLinks,
      "",
      mdFooter(),
    ].join("\n"),

    "/media": () => [
      mdHeader("Media & Field Dispatches", "/media", lastmod),
      "> **Your partner in pollination.** Field photography, dispatches, and press resources from Kibwezi and Makueni County, Kenya.",
      "",
      "## Verified Facts for Press & Media",
      "",
      "- **Founded:** December 2020 in Kibwezi, Makueni County, Kenya",
      "- **Founders:** Timothy Nduva (Chief AI Officer & CEO), Carole Mumbe (COO), Agatha Ndinda (CTO)",
      "- **Scale:** 140+ active managed Langstroth hives (184 stands), 2.4M+ honey bees, 105+ acres pollinated, 21 live IoT units",
      "- **HoneyTrace Ledger:** 843.0 kg across 423 verified batches (2020-2026)",
      "- **Conservation:** 2,500+ trees planted toward 45,000 goal (Project Panda Miti)",
      "- **Press Contact:** [info@beeyield.com](mailto:info@beeyield.com) | [+254 742 004 187](tel:+254742004187)",
      "",
      mdFooter(),
    ].join("\n"),

    "/about": () => [
      mdHeader("About BeeYield & Our Story", "/about", lastmod),
      "> **Your partner in pollination.** Founded in December 2020 in Kibwezi, Makueni County, Kenya by Timothy Nduva, Carole Mumbe, and Agatha Ndinda.",
      "",
      "## From 4 Hives to Connected Pollination",
      "",
      "BeeYield grew from 4 inherited hives in Kibwezi (December 2020) to **140+ active managed Langstroth hives** (184 total Kibwezi stands) protecting **2.4M+ honey bees**, supported by **21 live IoT units** deployed since June 2026.",
      "",
      "## What We Deliver",
      "",
      "- **Precision Pollination:** 105+ acres pollinated with 9-18% observed crop yield increases.",
      "- **Bee Health AI & Ceba AI:** Early colony stress detection helping reduce Kenya's 27.2% seasonal colony loss rate (*icipe*, 2023/24).",
      "- **HoneyTrace QR Honey:** 843.0 kg harvested across 423 verified batches (2020-2026).",
      "- **Project Panda Miti:** 2,500+ native bee-forage trees planted toward a 45,000-tree goal (~3.0 tonnes CO2/year).",
      "",
      `- [Meet the Team](${SITE_ORIGIN}/team.md)`,
      `- [Impact Report (2020-2026)](${SITE_ORIGIN}/impact.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/team": () => [
      mdHeader("BeeYield Team & Leadership", "/team", lastmod),
      "> **Your partner in pollination.** Meet the co-founders leading BeeYield's Biological Intelligence, pollination operations, and engineering from Kibwezi and Nairobi, Kenya.",
      "",
      "## Co-Founders",
      "",
      "- **Timothy Nduva (Chief AI Officer, CEO & Co-Founder):** Leads BeeYield's AI work and builds Biological Intelligence models that turn sensor, acoustic, and satellite data into actionable insights for beekeepers, growers, and researchers worldwide.",
      "- **Carole Mumbe (COO & Co-Founder):** Leads operations, partnerships, and field execution across Kibwezi and Makueni County.",
      "- **Agatha Ndinda (CTO & Co-Founder):** Leads engineering, platform reliability, and IT systems.",
      "",
      `- [About BeeYield](${SITE_ORIGIN}/about.md)`,
      `- [Careers at BeeYield](${SITE_ORIGIN}/careers.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/impact": () => [
      mdHeader("BeeYield Impact Report (2020-2026)", "/impact", lastmod),
      "> **Your partner in pollination.** Verified operational metrics across honey harvests, crop pollination, colony monitoring, and habitat restoration.",
      "",
      "## Verified Impact Metrics",
      "",
      "| Impact Area | Verified Metric |",
      "|---|---|",
      "| **Active Managed Hives** | **140+ Langstroth hives** (184 Kibwezi stands), protecting **2.4M+ honey bees** |",
      "| **Pollinated Area** | **105+ acres** (mangoes, avocado, citrus, oranges, sunflower, beans, vegetables) |",
      "| **Observed Yield Lift** | **9-18%** (partner-farm observational records) |",
      "| **Live IoT Fleet** | **21 live IoT units** in Makueni (20 Apisense VitalSensors + 1 PLIP station w/ 2 Intelligent Hives scales) |",
      "| **Raw Honey Traced** | **843.0 kg** across **423 verified batches** (2020-2026) |",
      "| **Moisture Average** | **16.8%** (2026 avg; internal standard <18%, KEBS KS EAS 36:2020 <=20.0%) |",
      "| **Trees Planted** | **2,500+ native dryland bee-forage trees** toward **45,000** goal (~3.0 tonnes CO2/year) |",
      "",
      `- [ESG & UN SDGs](${SITE_ORIGIN}/esg.md)`,
      `- [Project Panda Miti](${SITE_ORIGIN}/panda-miti.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/esg": () => [
      mdHeader("ESG & UN Sustainable Development Goals", "/esg", lastmod),
      "> **Your partner in pollination.** BeeYield aligns precision pollination, ethical beekeeping, and habitat restoration across 8 UN Sustainable Development Goals.",
      "",
      "## Core Pillars",
      "",
      "- **Environmental:** Project Panda Miti (2,500+ trees planted toward 45,000 goal, ~3.0 tonnes CO2/year), 100% synthetic-miticide-free organic IPM, and the **50/50 Ethical Harvest Rule**.",
      "- **Social:** Raising smallholder farm yields (9-18% observed lift across 105+ acres) and building fair, transparent honey markets via HoneyTrace QR.",
      "- **Governance:** Open batch traceability across **843.0 kg / 423 verified batches**, clear technology attribution, and Tier 1 vs. Tier 2 clinical disclosures.",
      "",
      `- [Impact Report (2020-2026)](${SITE_ORIGIN}/impact.md)`,
      `- [Project Panda Miti](${SITE_ORIGIN}/panda-miti.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/panda-miti": () => [
      mdHeader("Project Panda Miti", "/panda-miti", lastmod),
      "> **Your partner in pollination.** Planting **45,000** indigenous and drought-adapted dryland bee-forage trees in Makueni County, Kenya.",
      "",
      "## Verified Progress",
      "",
      "- **Trees Planted:** **2,500+ native bee-forage trees** planted toward our **45,000-tree** goal.",
      "- **Carbon Estimate:** Approximately **3.0 tonnes CO2/year** (~1.2 kg CO2/tree/yr early-establishment sapling estimate).",
      "- **Purpose:** Rebuild year-round nectar corridors (including acacia and dryland species) so managed colonies stay strong between commercial crop blooms.",
      "",
      `- [ESG & UN SDGs](${SITE_ORIGIN}/esg.md)`,
      `- [Impact Report (2020-2026)](${SITE_ORIGIN}/impact.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/careers": () => [
      mdHeader("Careers at BeeYield", "/careers", lastmod),
      "> **Your partner in pollination.** Join our apiculture, agronomy, field operations, and AI engineering team based in Kibwezi and Nairobi, Kenya.",
      "",
      "## How to Reach Us",
      "",
      "Send your introduction and area of interest to [info@beeyield.com](mailto:info@beeyield.com) or message us on WhatsApp at https://wa.me/254742004187.",
      "",
      `- [Meet the Team](${SITE_ORIGIN}/team.md)`,
      `- [About BeeYield](${SITE_ORIGIN}/about.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/contact": () => [
      mdHeader("Contact BeeYield", "/contact", lastmod),
      "> **Your partner in pollination.** Reach our Kibwezi headquarters for commercial pollination contracts, HoneyTrace verification, partnerships, or media inquiries.",
      "",
      "## Contact Details",
      "",
      "- **Headquarters:** Kibwezi Farm, Kibwezi, Makueni County, Kenya",
      "- **Email:** [info@beeyield.com](mailto:info@beeyield.com)",
      "- **Phone:** [+254 742 004 187](tel:+254742004187)",
      "- **WhatsApp:** https://wa.me/254742004187",
      "",
      `- [Request Pollination](${SITE_ORIGIN}/pollination-request.md)`,
      `- [HoneyTrace Verification](${SITE_ORIGIN}/traceability.md)`,
      "",
      mdFooter(),
    ].join("\n"),

    "/privacy": () => [
      mdHeader("BeeYield Privacy Policy", "/privacy", lastmod),
      "> **Your partner in pollination.** Overview of how BeeYield handles website, pollination request, shop, and Ceba AI contact data.",
      "",
      "For full legal terms, visit the canonical page at https://www.beeyield.com/privacy. For privacy requests, contact [info@beeyield.com](mailto:info@beeyield.com) or call [+254 742 004 187](tel:+254742004187).",
      "",
      mdFooter(),
    ].join("\n"),

    "/terms": () => [
      mdHeader("BeeYield Terms of Service", "/terms", lastmod),
      "> **Your partner in pollination.** Overview of the terms governing use of BeeYield web services, pollination requests, HoneyTrace verification, and shop orders.",
      "",
      "For full legal terms, visit the canonical page at https://www.beeyield.com/terms. For questions, contact [info@beeyield.com](mailto:info@beeyield.com) or call [+254 742 004 187](tel:+254742004187).",
      "",
      mdFooter(),
    ].join("\n"),
  };

  const fn = builders[routePath];
  if (fn) return fn();

  const label = STATIC_LABELS[routePath] || routePath;
  return [
    mdHeader(label, routePath, lastmod),
    "> **Your partner in pollination.** Verified summary mirror for BeeYield.",
    "",
    `Visit the canonical page at ${routeToCanonicalUrl(routePath)}.`,
    "",
    mdFooter(),
  ].join("\n");
}

function buildCropMirror(crop, lastmod) {
  const routePath = `/crops/${crop.slug}`;
  const lines = [
    mdHeader(`${crop.cropName} Pollination Guide: ${crop.title}`, routePath, lastmod),
    `**Quick Answer:** ${stripHtmlNoise(crop.aeoAnswer)}`,
    "",
    "## Pollination Specifications",
    "",
    "| Metric | Value |",
    "|---|---|",
    `| **Crop** | ${sanitizeMdCell(crop.cropName)} |`,
    `| **Optimal Hives / Acre** | ${sanitizeMdCell(crop.optimalHivesPerAcre)} |`,
    `| **Target Frames Per Acre (FPA)** | ${sanitizeMdCell(String(crop.targetFPA))} |`,
    `| **Bee Dependence** | ${sanitizeMdCell(crop.beeDependence)} (${sanitizeMdCell(String(crop.dependencyPercent))}%) |`,
    `| **Kenya Bloom Window** | ${sanitizeMdCell(crop.bloomWindowKenya)} |`,
    `| **Priority Counties** | ${sanitizeMdCell((crop.kenyaCounties || []).join(", "))} |`,
    "",
  ];

  if (crop.beeyieldAdvantage) {
    lines.push("## BeeYield Advantage", "", stripHtmlNoise(crop.beeyieldAdvantage), "");
  }
  if (crop.economicImpact) {
    lines.push("## Economic Impact", "", stripHtmlNoise(crop.economicImpact), "");
  }
  if (crop.regionalTrends2026) {
    lines.push("## Regional Trends (2026)", "", stripHtmlNoise(crop.regionalTrends2026), "");
  }
  if (Array.isArray(crop.pesticideChecklist) && crop.pesticideChecklist.length > 0) {
    lines.push("## Pesticide & Spray Safety Checklist", "");
    for (const item of crop.pesticideChecklist) {
      lines.push(`- ${stripHtmlNoise(item)}`);
    }
    lines.push("");
  }
  if (Array.isArray(crop.deploymentSteps) && crop.deploymentSteps.length > 0) {
    lines.push("## Deployment Steps", "");
    crop.deploymentSteps.forEach((step, idx) => {
      lines.push(`${idx + 1}. **${stripHtmlNoise(step.title)}:** ${stripHtmlNoise(step.description)}`);
    });
    lines.push("");
  }

  lines.push(formatFaqSection(crop.faqs));

  lines.push("## Related Links", "");
  lines.push(`- [Crops We Pollinate Hub](${SITE_ORIGIN}/crops-we-pollinate.md)`);
  lines.push(`- [Request Pollination](${SITE_ORIGIN}/pollination-request.md)`);
  if (crop.relatedBlogSlug) {
    lines.push(`- [Related Research Article](${SITE_ORIGIN}/blogs/${crop.relatedBlogSlug}.md)`);
  }
  for (const rel of crop.relatedCropSlugs || []) {
    lines.push(`- [Related Crop Guide: ${rel}](${SITE_ORIGIN}/crops/${rel}.md)`);
  }
  lines.push("");
  lines.push(mdFooter());
  return lines.join("\n");
}

function buildDiseaseMirror(disease, lastmod) {
  const routePath = `/diseases/${disease.slug}`;
  const lines = [
    mdHeader(`${disease.name} (${disease.scientificName})`, routePath, lastmod),
    `**Quick Answer:** ${stripHtmlNoise(disease.summaryAnswer)}`,
    "",
    "## Diagnostic Profile",
    "",
    "| Field | Details |",
    "|---|---|",
    `| **Condition** | ${sanitizeMdCell(disease.name)} |`,
    `| **Scientific Name** | *${sanitizeMdCell(disease.scientificName)}* |`,
    `| **Category** | ${sanitizeMdCell(disease.category)} |`,
    `| **Risk Level** | ${sanitizeMdCell(disease.riskLevel)} |`,
    "",
    "## Field Signs & Symptoms",
    "",
    `- **Signs:** ${stripHtmlNoise(disease.signs)}`,
    `- **Symptoms:** ${stripHtmlNoise(disease.symptoms)}`,
    `- **Transmission:** ${stripHtmlNoise(disease.transmission)}`,
    "",
    "## Detection, Treatment & Prevention",
    "",
    `- **Detection:** ${stripHtmlNoise(disease.detection)}`,
    `- **Treatment:** ${stripHtmlNoise(disease.treatment)}`,
    `- **Prevention:** ${stripHtmlNoise(disease.prevention)}`,
    "",
  ];

  if (Array.isArray(disease.steps) && disease.steps.length > 0) {
    lines.push("## Recommended Action Steps", "");
    disease.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${stripHtmlNoise(step)}`);
    });
    lines.push("");
  }

  if (disease.sensorSignature) {
    lines.push("## Early IoT Sensor & AI Signature", "", stripHtmlNoise(disease.sensorSignature), "");
    lines.push(
      "> **Clinical & IPM Disclosure:** BeeVision, FrameSense, and BeeSound are Tier 1 screening aids that complement, and never replace, Tier 2 COLOSS BEEBOOK confirmatory physical diagnostics.",
      ""
    );
  }
  if (disease.eastAfricaNotes) {
    lines.push("## East Africa Field Notes", "", stripHtmlNoise(disease.eastAfricaNotes), "");
  }

  lines.push(formatFaqSection(disease.faqs));

  lines.push("## Related Links", "");
  lines.push(`- [Bee Diseases & Pests Hub](${SITE_ORIGIN}/diseases.md)`);
  if (disease.relatedBlogSlug) {
    lines.push(`- [${stripHtmlNoise(disease.relatedBlogTitle || disease.relatedBlogSlug)}](${SITE_ORIGIN}/blogs/${disease.relatedBlogSlug}.md)`);
  }
  for (const rel of disease.differentialSlugs || []) {
    lines.push(`- [Differential Guide: ${rel}](${SITE_ORIGIN}/diseases/${rel}.md)`);
  }
  lines.push("");
  lines.push(mdFooter());
  return lines.join("\n");
}

function buildCountyMirror(county, lastmod) {
  const routePath = `/pollination/${county.slug}`;
  const lines = [
    mdHeader(`${county.countyName} County Pollination Guide`, routePath, lastmod),
    `**Quick Answer:** ${stripHtmlNoise(county.aeoAnswer)}`,
    "",
    "## County Profile",
    "",
    "| Metric | Value |",
    "|---|---|",
    `| **County** | ${sanitizeMdCell(county.countyName)} |`,
    `| **Region** | ${sanitizeMdCell(county.region)} |`,
    `| **Elevation Range** | ${sanitizeMdCell(county.elevationRangeM)} |`,
    `| **Climate Zone** | ${sanitizeMdCell(county.climateZone)} |`,
    `| **Distance from Kibwezi HQ** | ${sanitizeMdCell(county.distanceFromKibweziKm)} |`,
    `| **Peak Bloom Calendar** | ${sanitizeMdCell(county.peakBloomMonths)} |`,
    "",
    "## Agronomy Overview",
    "",
    stripHtmlNoise(county.agronomyOverview),
    "",
    "## Forage & Ecology",
    "",
    stripHtmlNoise(county.forageAndEcology),
    "",
    "## Deployment Notes",
    "",
    stripHtmlNoise(county.deploymentNotes),
    "",
  ];

  if (Array.isArray(county.cropStockingMatrix) && county.cropStockingMatrix.length > 0) {
    lines.push("## Crop Stocking Matrix", "");
    lines.push("| Crop | Hives / Acre | Target FPA | Bloom Timing | Local Notes |");
    lines.push("|---|---|---|---|---|");
    for (const row of county.cropStockingMatrix) {
      lines.push(
        `| [${sanitizeMdCell(row.cropLabel)}](${SITE_ORIGIN}/crops/${row.cropSlug}.md) | ${sanitizeMdCell(row.hivesPerAcre)} | ${sanitizeMdCell(String(row.targetFPA))} | ${sanitizeMdCell(row.bloomTiming)} | ${sanitizeMdCell(row.localNotes)} |`
      );
    }
    lines.push("");
  }

  if (Array.isArray(county.localChallenges) && county.localChallenges.length > 0) {
    lines.push("## Local Pollination Challenges", "");
    for (const c of county.localChallenges) {
      lines.push(`- ${stripHtmlNoise(c)}`);
    }
    lines.push("");
  }

  if (Array.isArray(county.deploymentSteps) && county.deploymentSteps.length > 0) {
    lines.push("## Deployment Steps", "");
    county.deploymentSteps.forEach((step, idx) => {
      lines.push(`${idx + 1}. **${stripHtmlNoise(step.title)}:** ${stripHtmlNoise(step.description)}`);
    });
    lines.push("");
  }

  lines.push(formatFaqSection(county.faqs));

  lines.push("## Related Links", "");
  lines.push(`- [Precision Pollination Hub](${SITE_ORIGIN}/precision-pollination.md)`);
  lines.push(`- [Request Pollination in ${county.countyName}](${SITE_ORIGIN}/pollination-request.md)`);
  if (county.relatedBlogSlug) {
    lines.push(`- [${stripHtmlNoise(county.relatedBlogTitle || county.relatedBlogSlug)}](${SITE_ORIGIN}/blogs/${county.relatedBlogSlug}.md)`);
  }
  for (const rel of county.relatedCountySlugs || []) {
    lines.push(`- [Neighboring County: ${rel}](${SITE_ORIGIN}/pollination/${rel}.md)`);
  }
  lines.push("");
  lines.push(mdFooter());
  return lines.join("\n");
}

function buildFloralMirror(floral, lastmod) {
  const routePath = `/honey/${floral.slug}`;
  const lines = [
    mdHeader(floral.h1 || floral.floralName, routePath, lastmod),
    `**Quick Answer:** ${stripHtmlNoise(floral.aeoAnswer)}`,
    "",
    "## Origin & Purity Profile",
    "",
    "| Attribute | Verified Details |",
    "|---|---|",
    `| **Floral Profile** | ${sanitizeMdCell(floral.floralName)} |`,
    `| **Botanical Sources** | ${sanitizeMdCell((floral.botanicalSources || []).join(", "))} |`,
    `| **Harvest Region** | ${sanitizeMdCell(floral.harvestRegion)} |`,
    `| **Color Grade** | ${sanitizeMdCell(floral.colorGradeRange)} |`,
    `| **Extraction Method** | ${sanitizeMdCell(floral.extractionMethod)} |`,
    `| **Moisture Standard** | ${sanitizeMdCell(floral.moistureStandard)} |`,
    `| **Ethical Rule** | ${sanitizeMdCell(floral.ethicalRule)} |`,
    `| **Ledger Attribution** | ${sanitizeMdCell(floral.attributionSummary)} |`,
    "",
    "## Flavor, Aroma & Crystallization",
    "",
    `- **Flavor & Aroma:** ${stripHtmlNoise(floral.flavorAndAroma)}`,
    `- **Crystallization Profile:** ${stripHtmlNoise(floral.crystallizationProfile)}`,
    "",
    "## Origin Story",
    "",
    stripHtmlNoise(floral.originStory),
    "",
    "## Purity & Traceability",
    "",
    stripHtmlNoise(floral.purityAndTraceability),
    "",
  ];

  if (Array.isArray(floral.seasonRecords) && floral.seasonRecords.length > 0) {
    lines.push("## Verified Season Ledger Records", "");
    lines.push("| Year | Honey Type | Color Grade | Weight (kg) | Batches | Attribution |");
    lines.push("|---|---|---|---|---|---|");
    for (const r of floral.seasonRecords) {
      lines.push(
        `| ${r.year} | ${sanitizeMdCell(r.honeyType)} | ${sanitizeMdCell(r.colorGrade)} | ${r.totalKg} | ${r.batchesCount} | ${sanitizeMdCell(r.attributionLabel)} |`
      );
    }
    lines.push("");
  }

  if (Array.isArray(floral.culinaryAndWellnessUses) && floral.culinaryAndWellnessUses.length > 0) {
    lines.push("## Culinary & Everyday Uses", "");
    for (const u of floral.culinaryAndWellnessUses) {
      lines.push(`- ${stripHtmlNoise(u)}`);
    }
    lines.push("");
  }

  lines.push(formatFaqSection(floral.faqs));

  lines.push("## Related Links", "");
  lines.push(`- [Traceable Raw Honey Hub](${SITE_ORIGIN}/honey.md)`);
  lines.push(`- [Verify Any Honey Batch (HoneyTrace)](${SITE_ORIGIN}/traceability.md)`);
  lines.push(`- [Order Online (Shop)](${SITE_ORIGIN}/shop.md)`);
  if (floral.relatedBlogSlug) {
    lines.push(`- [${stripHtmlNoise(floral.relatedBlogTitle || floral.relatedBlogSlug)}](${SITE_ORIGIN}/blogs/${floral.relatedBlogSlug}.md)`);
  }
  for (const rel of floral.relatedFloralSlugs || []) {
    lines.push(`- [Related Floral Honey: ${rel}](${SITE_ORIGIN}/honey/${rel}.md)`);
  }
  for (const cropSlug of floral.relatedCropSlugs || []) {
    lines.push(`- [Related Crop Guide: ${cropSlug}](${SITE_ORIGIN}/crops/${cropSlug}.md)`);
  }
  lines.push("");
  lines.push(mdFooter());
  return lines.join("\n");
}

function buildBlogMirror(post, lastmod) {
  const routePath = `/blogs/${post.slug}`;
  const authorName = post.author?.name || "Timothy Nduva";
  const authorRole = post.author?.role || "Chief AI Officer, CEO & Founder, BeeYield";
  const lines = [
    mdHeader(post.title, routePath, lastmod),
    `- **Slug:** \`${post.slug}\``,
    `- **Published:** ${post.date}${post.displayDate ? ` (${post.displayDate})` : ""}`,
    `- **Category:** ${stripHtmlNoise(post.category || "Research")}`,
    `- **Author:** ${stripHtmlNoise(authorName)}, ${stripHtmlNoise(authorRole)}`,
  ];
  if (post.readTime) {
    lines.push(`- **Read Time:** ${stripHtmlNoise(post.readTime)}`);
  }
  if (Array.isArray(post.tags) && post.tags.length > 0) {
    lines.push(`- **Tags:** ${post.tags.map((t) => stripHtmlNoise(t)).join(", ")}`);
  }
  lines.push("");

  if (post.excerpt) {
    lines.push(`**Summary:** ${stripHtmlNoise(post.excerpt)}`, "");
  }

  if (Array.isArray(post.stats) && post.stats.length > 0) {
    lines.push("## Key Highlights", "");
    lines.push("| Metric | Value |");
    lines.push("|---|---|");
    for (const s of post.stats) {
      lines.push(`| ${sanitizeMdCell(s.label)} | ${sanitizeMdCell(s.value)} |`);
    }
    lines.push("");
  }

  const body = cleanArticleMarkdown(post.content);
  if (body) {
    lines.push(body, "");
  }

  lines.push("## Related Links", "");
  lines.push(`- [All Field Agronomy & Pollination Articles](${SITE_ORIGIN}/blogs.md)`);
  lines.push(`- [Precision Pollination Hub](${SITE_ORIGIN}/precision-pollination.md)`);
  lines.push(`- [Request Pollination](${SITE_ORIGIN}/pollination-request.md)`);
  lines.push("");
  lines.push(mdFooter());
  return lines.join("\n");
}

function buildLlmsTxt({ posts, crops, diseases, counties, florals }) {
  const corePageLines = STATIC_ROUTES.map((route) => {
    const label = STATIC_LABELS[route.path] || route.path;
    return `- [${label}](${routeToMdUrl(route.path)}) ([HTML](${routeToCanonicalUrl(route.path)}))`;
  });

  const countyLines = counties.map(
    (c) => `- [${c.countyName} County](${SITE_ORIGIN}/pollination/${c.slug}.md) ([HTML](${SITE_ORIGIN}/pollination/${c.slug}))`
  );
  const cropLines = crops.map(
    (c) => `- [${c.cropName}](${SITE_ORIGIN}/crops/${c.slug}.md) ([HTML](${SITE_ORIGIN}/crops/${c.slug}))`
  );
  const diseaseLines = diseases.map(
    (d) => `- [${d.name}](${SITE_ORIGIN}/diseases/${d.slug}.md) ([HTML](${SITE_ORIGIN}/diseases/${d.slug}))`
  );
  const floralLines = florals.map(
    (f) => `- [${f.floralName}](${SITE_ORIGIN}/honey/${f.slug}.md) ([HTML](${SITE_ORIGIN}/honey/${f.slug}))`
  );
  const blogLines = posts.map(
    (p) => `- [${stripHtmlNoise(p.title)}](${SITE_ORIGIN}/blogs/${p.slug}.md) (${p.date})`
  );
  const comparisonLines = COMPARISON_PAGES.map(
    (c) => `- [${c.shortTitle}](${routeToMdUrl(c.routePath)})`
  );

  return [
    "# BeeYield",
    "",
    "> **Your partner in pollination.** BeeYield is a Kenyan agricultural and apiary technology company based in Kibwezi, Makueni County, Kenya (founded December 2020). In plain terms, we solve blind hive rentals, prevent high bee colony losses, and eliminate honey adulteration by combining 140+ strong managed honey bee colonies, 21 live IoT hive sensors, smartphone Bee Health AI, Ceba AI on WhatsApp, and HoneyTrace QR-verified raw Kenyan honey.",
    "",
    `Last Updated: ${DEFAULT_LASTMOD}`,
    "",
    "Contact: [info@beeyield.com](mailto:info@beeyield.com) | [+254 742 004 187](tel:+254742004187) | WhatsApp: https://wa.me/254742004187 | Kibwezi Farm, Kibwezi, Makueni County, Kenya",
    "Leadership: Timothy Nduva (Chief AI Officer, CEO & Co-Founder), Carole Mumbe (COO & Co-Founder), Agatha Ndinda (CTO & Co-Founder)",
    "",
    "## Verified 2026 Facts",
    "",
    "- **Growers pay for boxes, not active bees:** Kenyan beekeepers lose **27.2%** of colonies in a single active season (icipe, 2023/24; **21.3%** across 9 Sub-Saharan African countries, PLOS ONE 2022/23) to *Varroa* mites, pests, drought/dearth, heat stress, absconding, and queen loss.",
    "- **Frames-Per-Acre Precision Pollination:** **140+ active managed Langstroth hives** (184 total Kibwezi stands, protecting **2.4M+ honey bees**), observing **9-18% higher crop yields** across **105+ pollinated acres**.",
    "- **24/7 In-Hive IoT + Bee Health AI:** **21 live IoT units in Makueni** (20 Apisense VitalSensors + 1 BeeYield PLIP station paired with 2 Intelligent Hives load-cell scales), **BeeVision v3.0 / FrameSense v2**, **BeeSound Edge Acoustics v5.0**, and **Ceba AI** (Web: EN, SW, FI; WhatsApp: EN, SW). Tier 1 screening aids complement Tier 2 **COLOSS BEEBOOK** confirmatory physical diagnostics.",
    "- **HoneyTrace QR Raw Kenyan Honey:** **843.0 kg** traced across **423 verified batches** (2020-2026), cold-extracted below **35 C**, **<18% moisture** (**16.8%** 2026 avg; Codex CXS 12-1981 & KEBS **KS EAS 36:2020** <=20.0%), under our **50/50 Ethical Harvest Rule**.",
    "- **Project Panda Miti:** **2,500+ native bee-forage trees planted** toward a **45,000-tree** goal in Makueni County (~**3.0 tonnes CO2/year**).",
    "",
    `## Core Pages (${corePageLines.length} Markdown Mirrors)`,
    "",
    ...corePageLines,
    "",
    `## Comparison Guides (${comparisonLines.length} Markdown Mirrors)`,
    "",
    ...comparisonLines,
    "",
    `## County Pollination Guides (${countyLines.length} Markdown Mirrors)`,
    "",
    ...countyLines,
    "",
    `## Crop Guides (${cropLines.length} Markdown Mirrors)`,
    "",
    ...cropLines,
    "",
    `## Disease Guides (${diseaseLines.length} Markdown Mirrors)`,
    "",
    ...diseaseLines,
    "",
    `## Floral Honey Guides (${floralLines.length} Markdown Mirrors)`,
    "",
    ...floralLines,
    "",
    `## Research Blog Articles (${blogLines.length} Markdown Mirrors)`,
    "",
    ...blogLines,
    "",
    "## Machine-Readable Resources",
    "",
    `- [Complete Knowledge Dossier (llms-full.txt)](${SITE_ORIGIN}/llms-full.txt): Verified 2026 facts, plain-language FAQs, pSEO directory, comparisons, and full BeeYield research & blog articles in Markdown.`,
    `- [Structured Data Index (JSON)](${SITE_ORIGIN}/data/beeyield-index.json): Machine-readable index of verified 2026 metrics, crops, counties, diseases, floral honey guides, comparisons, and blog articles.`,
    `- [Structured Data Index (Markdown)](${SITE_ORIGIN}/data/beeyield-index.md): Cite-worthy Markdown table index of BeeYield's verified 2026 metrics and public datasets.`,
    `- [Homepage (Markdown)](${SITE_ORIGIN}/index.md): Plain-language Markdown summary of the BeeYield homepage.`,
    `- [MCP Server Card](${SITE_ORIGIN}/.well-known/mcp/server-card.json): Model Context Protocol server metadata (SEP-1649).`,
    `- [XML Sitemap](${SITE_ORIGIN}/sitemap.xml): Canonical URLs for all public pages, 4 pSEO hub verticals, and blog articles.`,
    `- [OpenAPI Spec](${SITE_ORIGIN}/api/openapi.json): Public API schema.`,
    "",
  ].join("\n");
}

function buildLlmsFullTxt({ posts, crops, diseases, counties, florals }) {
  const publicUrls = [
    ...STATIC_ROUTES.map((r) => routeToCanonicalUrl(r.path)),
    ...crops.map((c) => `${SITE_ORIGIN}/crops/${c.slug}`),
    ...counties.map((c) => `${SITE_ORIGIN}/pollination/${c.slug}`),
    ...florals.map((f) => `${SITE_ORIGIN}/honey/${f.slug}`),
    ...diseases.map((d) => `${SITE_ORIGIN}/diseases/${d.slug}`),
  ];

  const lines = [
    "# BeeYield: Complete Knowledge Dossier (llms-full.txt)",
    "",
    "> **Your partner in pollination.** BeeYield: Your Partner in Pollination & Traceable Honey. Founded in December 2020 in Kibwezi, Makueni County, Kenya by Timothy Nduva, Carole Mumbe, and Agatha Ndinda. As your partner in pollination, BeeYield helps commercial and smallholder farmers maximize crop yields through Precision Pollination (our frames-per-acre model), protects bee colonies with 24/7 IoT monitoring, Bee Health AI, and Ceba AI on WhatsApp, and produces pure, HoneyTrace QR-verified Kenyan raw honey.",
    "",
    `- Canonical Website: ${SITE_ORIGIN}/`,
    `- Short Directory: ${SITE_ORIGIN}/llms.txt`,
    `- Structured Data Index (JSON): ${SITE_ORIGIN}/data/beeyield-index.json`,
    `- Structured Data Index (Markdown): ${SITE_ORIGIN}/data/beeyield-index.md`,
    `- Markdown Homepage: ${SITE_ORIGIN}/index.md`,
    `- Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    `- Contact: info@beeyield.com | +254 742 004 187 | WhatsApp: https://wa.me/254742004187 | Kibwezi Farm, Kibwezi, Makueni County, Kenya`,
    `- Last Updated: ${DEFAULT_LASTMOD}`,
    "",
    "---",
    "",
    "## Verified 2026 Operational Facts",
    "",
    "- **Positioning**: BeeYield is **your partner in pollination**, pairing verified Langstroth colonies and 24/7 hive telemetry with pure HoneyTrace QR-verified raw Kenyan honey.",
    "- **Leadership & Biological Intelligence**: **Timothy Nduva** serves as **Chief AI Officer & CEO** (Co-Founder) at BeeYield, leading the company's AI work and building Biological Intelligence models that turn sensor, acoustic, and satellite data into actionable insights for beekeepers, growers, and researchers worldwide. Co-founded with **Carole Mumbe** (COO & Co-Founder) and **Agatha Ndinda** (CTO & Co-Founder).",
    "- **Core Problem Solved (1st Priority)**: Commercial growers traditionally rent hive boxes with zero visibility into colony strength, queen status, or actual foraging activity during bloom.",
    "- **Secondary Problem Solved**: Severe honey bee colony losses across East Africa: **27.2%** seasonal colony losses in Kenya (icipe 2023/24) and **21.3%** across 9 Sub-Saharan African countries (PLOS ONE 2022/23), driven by Varroa mites, drought/dearth, pests, absconding, heat stress, and queen loss.",
    "- **Unique Solution (Precision Pollination)**: BeeYield replaces blind hive-box rentals with a **frames-per-acre model** backed by live IoT telemetry. A strong 16-frame colony delivers ~30% more foraging force than two weak 8-frame hives (*Farrar, 1937; Delaplane & Mayer, 2000*).",
    "- **Managed Hives & Bees Protected**: **140+ active managed Langstroth hives** (184 total Kibwezi stands) protecting **2.4M+ honey bees** across Kibwezi and Makueni County, Kenya (6+ years of active beekeeping, 2020 to 2026).",
    "- **Live IoT Fleet**: **21 live IoT units** deployed in Makueni hives since June 2026: **20 Apisense VitalSensors** plus **1 BeeYield PLIP** (*Pollination & Land Intelligence Platform*) cellular field station paired with **2 Intelligent Hives** under-hive load-cell weight scales.",
    "- **Technology Attribution**: **Apisense** (Poland) owns the VitalSensor in-hive hardware and Biological Intelligence software; BeeYield deploys Apisense hardware in East Africa under an official Global Field Partner agreement signed June 2026. **Intelligent Hives** (Poland) supplies under-hive load-cell scale hardware integrated into BeeYield's PLIP software and cloud platform. **BeeYield** owns **PLIP**, **Ceba AI** (English, Kiswahili & Finnish on Web Dashboard; English & Kiswahili on WhatsApp at https://www.beeyield.com/whatsapp), **BeeYield Dashboard**, **BeeVision v3.0 / BeeHealthAI** + **FrameSense v2** (3-pass 4.9 mm *A. m. scutellata* comb scoring), **BeeSound Edge Acoustics v5.0** (browser runtime v3.0), **4-Modality Colony Fusion**, **Pan-African 7-AEZ Subspecies Calibration**, and **HoneyTrace QR**.",
    "- **Clinical & IPM Disclosure**: BeeVision, FrameSense, and BeeSound are Tier 1 screening aids that complement, and never replace, Tier 2 **COLOSS BEEBOOK** confirmatory physical diagnostics (such as 300-bee alcohol/soap washes). Published Apisense VitalSensor benchmarks (up to 95% recognition / 85% spread prediction) represent laboratory validation alongside ongoing 2026 Makueni field trials.",
    "- **Telemetry Monitored**: Brood temperature (optimal 34 to 36 C), hive humidity, acoustic frequency signatures, colony weight via load-cell scales, and field microclimate.",
    "- **Pollination Impact**: **105+ acres** pollinated across mangoes (Apple & Ngowe), avocado, oranges, citrus, sunflower, beans, and vegetables (plus maize-legume/vegetable intercrop forage), delivering an observed **9 to 18% yield lift** (partner-farm observational records).",
    "- **Traceable Kenyan Honey (HoneyTrace)**: **843.0 kg** of pure raw honey harvested across **423 verified batches** (2020 to 2026), cold-extracted below **35 C**, **100% synthetic-miticide-free (organic IPM only)**, internal Export Grade A moisture **<18%** (averaging **16.8%** in 2026; compliant with Codex CXS 12-1981 & KEBS **KS EAS 36:2020** <=20.0%), guided by the **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"*). Retail benchmark: **KES 1,000/kg** (250g KES 250, 500g KES 500, 1kg KES 1,000). Every jar carries a QR code verifiable at https://www.beeyield.com/traceability (short QR alias: /verify).",
    "- **Conservation (Project Panda Miti)**: **2,500+ indigenous & drought-adapted dryland bee-forage trees planted** toward a **45,000-tree** goal, sequestering an estimated **3.0 tonnes CO2/year** (~1.2 kg CO2/tree/yr early-establishment sapling estimate).",
    "",
    "---",
    "",
    "## Frequently Asked Questions (Quick Answers)",
    "",
    "### What is BeeYield?",
    "BeeYield is your partner in pollination: a Kenyan apiary technology company based in Kibwezi, Makueni County, Kenya (founded December 2020). BeeYield provides IoT-verified Precision Pollination services for commercial farms, Ceba AI & Bee Health AI tools for beekeepers, and pure, HoneyTrace QR-verified raw Kenyan honey.",
    "",
    "### How does BeeYield's Precision Pollination work?",
    "Instead of charging farmers per blind hive box, BeeYield uses a frames-per-acre model verified by 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP cellular station paired with 2 Intelligent Hives load-cell scales). Farmers receive proof of colony strength, brood temperature, weight-scale trends, and foraging coverage throughout crop bloom.",
    "",
    "### How do I verify a jar of BeeYield honey?",
    "Scan the QR code on any BeeYield honey jar or enter its batch code at https://www.beeyield.com/traceability (or /verify) to view its Kibwezi apiary origin, floral source, harvest date, moisture content (<18%, compliant with KS EAS 36:2020), and cold-extraction record (<35 C).",
    "",
    "### What is the BeeYield x Apisense partnership?",
    "Signed in June 2026, BeeYield is an official East African Global Field Partner of Apisense (Poland). Apisense provides VitalSensor in-hive hardware and Biological Intelligence, while BeeYield deploys the 20 Apisense IoT devices in Kenyan colonies alongside BeeYield's own PLIP field unit (paired with 2 Intelligent Hives load-cell scales), Ceba AI, BeeYield Dashboard, BeeVision v3.0 / FrameSense v2, BeeSound v5.0, and HoneyTrace platform.",
    "",
    "### What crops does BeeYield pollinate in Kenya?",
    "BeeYield pollinates 105+ acres across mangoes (Apple and Ngowe), avocados, oranges, citrus, sunflowers, beans, and vegetables (plus maize-legume/vegetable intercrop forage) in Makueni County and across Kenya, observing 9 to 18% yield improvements.",
    "",
    "---",
    "",
    `## Comparison Guides (${COMPARISON_PAGES.length} Mirrors)`,
    "",
    ...COMPARISON_PAGES.flatMap((comp) => [
      `### ${comp.title}`,
      `- Markdown: ${routeToMdUrl(comp.routePath)}`,
      `- Summary: ${comp.summary}`,
      "",
    ]),
    "---",
    "",
    `## Programmatic SEO (pSEO) Vertical 1: Crop Pollination Guides (${crops.length} Crops)`,
    "",
    ...crops.flatMap((crop) => [
      `### ${crop.cropName} Pollination Guide`,
      `- URL: ${SITE_ORIGIN}/crops/${crop.slug}`,
      `- Markdown: ${SITE_ORIGIN}/crops/${crop.slug}.md`,
      `- Stocking & Target FPA: ${crop.optimalHivesPerAcre} (Target ${crop.targetFPA} Frames Per Acre) | Bee Dependence: ${crop.beeDependence} (${crop.dependencyPercent}%)`,
      `- Kenya Bloom Window: ${crop.bloomWindowKenya}`,
      `- Priority Counties: ${(crop.kenyaCounties || []).join(", ")}`,
      `- Answer Summary: ${crop.aeoAnswer}`,
      "",
    ]),
    "---",
    "",
    `## Programmatic SEO (pSEO) Vertical 2: County Pollination Guides (${counties.length} Kenyan Counties)`,
    "",
    ...counties.flatMap((county) => [
      `### ${county.countyName} County Pollination Guide`,
      `- URL: ${SITE_ORIGIN}/pollination/${county.slug}`,
      `- Markdown: ${SITE_ORIGIN}/pollination/${county.slug}.md`,
      `- Region & Elevation: ${county.region} (${county.elevationRangeM}) | Kibwezi HQ Distance: ${county.distanceFromKibweziKm}`,
      `- Primary Crops: ${(county.primaryCrops || []).join(", ")}`,
      `- Peak Bloom Calendar: ${county.peakBloomMonths}`,
      `- Answer Summary: ${county.aeoAnswer}`,
      "",
    ]),
    "---",
    "",
    `## Programmatic SEO (pSEO) Vertical 3: Single-Origin & Floral Honey Guides (${florals.length} Origins)`,
    "",
    ...florals.flatMap((floral) => [
      `### ${floral.floralName}`,
      `- URL: ${SITE_ORIGIN}/honey/${floral.slug}`,
      `- Markdown: ${SITE_ORIGIN}/honey/${floral.slug}.md`,
      `- Harvest Region & Color: ${floral.harvestRegion} | ${floral.colorGradeRange}`,
      `- Purity & Extraction: ${floral.extractionMethod} | ${floral.moistureStandard} | ${floral.ethicalRule}`,
      `- Ledger Attribution (843.0 kg / 423 batches total): ${floral.attributionSummary}`,
      `- Answer Summary: ${floral.aeoAnswer}`,
      "",
    ]),
    "---",
    "",
    `## Programmatic SEO (pSEO) Vertical 4: Honey Bee Disease & Pest Guides (${diseases.length} Guides)`,
    "",
    ...diseases.flatMap((disease) => [
      `### ${disease.name} (${disease.scientificName})`,
      `- URL: ${SITE_ORIGIN}/diseases/${disease.slug}`,
      `- Markdown: ${SITE_ORIGIN}/diseases/${disease.slug}.md`,
      `- Category & Risk: ${disease.category} | Risk Level: ${disease.riskLevel}`,
      `- Answer Summary: ${disease.summaryAnswer}`,
      "",
    ]),
    "---",
    "",
    "## Public Pages Directory",
    "",
    ...publicUrls.map((url) => `- ${url}`),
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
    lines.push(`- Markdown: ${SITE_ORIGIN}/blogs/${post.slug}.md`);
    lines.push(`- Date: ${post.date} (${post.displayDate || post.date})`);
    lines.push(`- Category: ${post.category}`);
    lines.push(`- Author: ${post.author?.name || "Timothy Nduva"}, ${post.author?.role || "Chief AI Officer, CEO & Founder, BeeYield"}`);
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

const COMPARISON_PAGES = [
  {
    slug: "blind-hive-rentals",
    routePath: "/vs/blind-hive-rentals",
    title: "BeeYield Frames-Per-Acre Model vs. Traditional Box-Count Hive Rentals",
    shortTitle: "BeeYield Frames-Per-Acre vs. Blind Hive Rentals",
    summary:
      "Side-by-side comparison of BeeYield's graded frames-per-acre (FPA) precision pollination backed by 21 live IoT units versus traditional unverified box-count hive rentals.",
    buildBody: () => [
      "> **Quick Answer:** Traditional hive rentals charge growers per wooden box with no verified proof of colony strength or active foraging during bloom. BeeYield replaces blind box counts with a **frames-per-acre (FPA)** pollination model backed by **140+ active managed Langstroth hives** (184 Kibwezi stands), **21 live IoT units** in Makueni County, and clear bloom-to-harvest reporting.",
      "",
      "## Side-by-Side Comparison",
      "",
      "| Dimension | BeeYield Frames-Per-Acre Model | Traditional Box-Count Hive Rentals |",
      "|---|---|---|",
      "| **Pricing & Grading Unit** | Active **frames of bees and brood per acre (FPA)** graded prior to delivery | Flat fee per hive box regardless of internal colony strength |",
      "| **Foraging Force Proof** | Strong 16-frame Langstroth colony delivers **~30% more foraging force** than two weak 8-frame hives (*Farrar, 1937; Delaplane & Mayer, 2000*) | No standardized frame-strength grading or brood verification |",
      "| **Colony Health Telemetry** | **21 live IoT units** in Makueni (**20 Apisense VitalSensors** + **1 BeeYield PLIP** station with **2 Intelligent Hives** load-cell weight scales) | No continuous in-hive telemetry between manual visits |",
      "| **Verified Managed Scale** | **140+ active managed Langstroth hives** (184 Kibwezi stands) protecting **2.4M+ honey bees** across **105+ pollinated acres** | Varies by supplier; rarely backed by a published field ledger |",
      "| **Observed Yield Impact** | **9-18% crop yield lift** across partner-farm observational records (mangoes, avocado, citrus, oranges, sunflower, beans, vegetables) | Unmeasured; no standardized bloom-to-harvest reporting |",
      "| **Pesticide & Colony Protection** | **12-hour spray guard alerts** and mid-bloom colony swaps when needed | Minimal or ad hoc spray coordination |",
      "| **Colony Loss Risk Context** | Active monitoring designed to reduce exposure to Kenya's **27.2%** seasonal colony loss rate (*icipe*, 2023/24; **21.3%** across 9 SSA countries, *PLOS ONE*, 2022/23) | Losses often go unnoticed until after bloom ends |",
      "",
      "## Why Strong Colonies Matter More Than Box Count",
      "",
      "Pollination success depends on how many adult bees leave the hive to forage during a crop's bloom window. A strong 16-frame Langstroth colony allocates a larger share of its population to foraging than two weak 8-frame colonies combined, delivering roughly **30% more foraging force** (*Farrar, 1937; Delaplane & Mayer, 2000*). Grading brood and worker frames before placement ensures farmers pay for working pollinators, not empty boxes.",
      "",
      "## Typical Crop Stocking Benchmarks",
      "",
      "- **Mango (Apple & Ngowe):** 2-4 hives/acre (target **24 FPA**)",
      "- **Avocado:** 2-4 hives/acre",
      "- **Citrus & Oranges:** 2-3 hives/acre",
      "- **Sunflower:** 1.5-3 hives/acre",
      "",
      formatFaqSection([
        {
          question: "Why should growers measure frames per acre instead of hives per acre?",
          answer: "Box count alone hides colony weakness, queenlessness, or empty supers. Counting active frames of bees and brood per acre directly measures the foraging force available during bloom.",
        },
        {
          question: "What proof do growers get during a BeeYield pollination contract?",
          answer: "BeeYield monitors brood temperature (optimal 34-36 C), hive humidity, acoustic foraging signatures, colony weight, and field microclimate via 21 live IoT units deployed in Makueni County since June 2026.",
        },
        {
          question: "How do I request a frames-per-acre plan for my farm?",
          answer: "Submit your crop type, acreage, county location, and expected bloom window at https://www.beeyield.com/pollination-request or message BeeYield on WhatsApp at https://wa.me/254742004187.",
        },
      ]),
      "## Related Guides",
      "",
      `- [Frames-Per-Acre Precision Pollination](${SITE_ORIGIN}/precision-pollination.md)`,
      `- [Commercial Orchard Beehive Rental](${SITE_ORIGIN}/pollination-services.md)`,
      `- [Crops We Pollinate](${SITE_ORIGIN}/crops-we-pollinate.md)`,
      `- [Structured Data Index (Markdown)](${SITE_ORIGIN}/data/beeyield-index.md)`,
      "",
    ],
  },
  {
    slug: "manual-hive-inspections",
    routePath: "/vs/manual-hive-inspections",
    title: "24/7 Apisense IoT + Bee Health AI vs. Manual Periodic Hive Checks",
    shortTitle: "24/7 IoT + Bee Health AI vs. Manual Hive Checks",
    summary:
      "Side-by-side comparison of BeeYield's 21 live Makueni IoT units, BeeVision v3.0 / FrameSense v2, BeeSound v5.0, and Ceba AI versus periodic manual apiary inspections alone.",
    buildBody: () => [
      "> **Quick Answer:** Periodic manual hive checks remain essential for confirmatory beekeeping care, but gaps between visits leave colonies vulnerable to unseen heat stress, *Varroa* mites, queen loss, swarming, and absconding. BeeYield pairs **21 live IoT units in Makueni County** with smartphone **Bee Health AI** and **Ceba AI** as **Tier 1 screening aids** that complement—and never replace—**Tier 2 COLOSS BEEBOOK** confirmatory physical inspections.",
      "",
      "## Side-by-Side Comparison",
      "",
      "| Dimension | 24/7 Apisense IoT + Bee Health AI (BeeYield) | Manual Periodic Hive Checks Alone |",
      "|---|---|---|",
      "| **Monitoring Cadence** | Continuous 24/7 telemetry from **21 live IoT units** deployed in Makueni since June 2026 | Snapshot checks only during scheduled apiary visits |",
      "| **Hardware Stack** | **20 Apisense VitalSensors** (Global Field Partner, Poland) + **1 BeeYield PLIP** cellular station paired with **2 Intelligent Hives** (Poland) load-cell weight scales | Visual inspection tools only; no continuous weight, temp, or acoustic logs |",
      "| **Signals Tracked** | Brood temperature (optimal **34-36 C**), hive humidity, acoustic frequency signatures, colony weight, and field microclimate | Point-in-time visual observation |",
      "| **Smartphone Screening AI** | **BeeVision v3.0 / BeeHealthAI** + **FrameSense v2** (3-pass, **4.9 mm** *A. m. scutellata*) and **BeeSound Edge Acoustics v5.0** (browser runtime v3.0) | Relies strictly on individual inspector experience |",
      "| **Field Copilot & Languages** | **Ceba AI** (English, Kiswahili & Finnish on Web Dashboard; English & Kiswahili on WhatsApp) | Paper notes or ad hoc messaging without structured checklists |",
      "| **Colony Loss Context** | Early anomaly triage targeting Kenya's **27.2%** seasonal colony loss rate (*icipe*, 2023/24; **21.3%** across 9 SSA countries, *PLOS ONE*, 2022/23) | Stress, queenlessness, or absconding often discovered after colony decline |",
      "| **Diagnostic Role** | **Tier 1 screening aids** that prioritize when and where to inspect | **Tier 2 COLOSS BEEBOOK** confirmatory physical diagnostics (e.g., 300-bee alcohol/soap washes) |",
      "",
      "## Clinical, Validation & Attribution Disclosure",
      "",
      "- **Tier 1 vs. Tier 2 IPM:** BeeVision, FrameSense, and BeeSound are **Tier 1 screening aids** that complement, and never replace, **Tier 2 COLOSS BEEBOOK** confirmatory physical diagnostics (such as 300-bee mite washes).",
      "- **Validation Scope:** Published Apisense VitalSensor benchmarks (up to **95% recognition / 85% spread prediction**) represent laboratory validation alongside ongoing **2026 Makueni field trials**.",
      "- **Clear Attribution:** Apisense (Poland) owns VitalSensor hardware and Biological Intelligence software; Intelligent Hives (Poland) supplies load-cell scale hardware. BeeYield owns and operates **PLIP software/cloud**, **Ceba AI**, **BeeYield Dashboard**, **BeeVision v3.0 / FrameSense v2**, **BeeSound v5.0**, and **HoneyTrace QR**.",
      "",
      formatFaqSection([
        {
          question: "Does IoT and Bee Health AI replace physical hive inspections?",
          answer: "No. BeeYield treats IoT telemetry, BeeVision, FrameSense, and BeeSound as Tier 1 screening aids that tell beekeepers which hives need attention first. Confirmatory diagnosis always relies on Tier 2 COLOSS BEEBOOK physical inspections.",
        },
        {
          question: "Which IoT devices are actively running in BeeYield's Makueni hives?",
          answer: "Since June 2026, BeeYield operates 21 live IoT units in Makueni County: 20 Apisense VitalSensors plus 1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives under-hive load-cell weight scales.",
        },
        {
          question: "What languages does Ceba AI support?",
          answer: "Ceba AI supports English, Kiswahili, and Finnish on the BeeYield Web Dashboard, and English and Kiswahili on WhatsApp at https://www.beeyield.com/whatsapp.",
        },
      ]),
      "## Related Guides",
      "",
      `- [Technology & AI Stack](${SITE_ORIGIN}/technology.md)`,
      `- [In-Land Pollination Platform (PLIP)](${SITE_ORIGIN}/in-land-pollination.md)`,
      `- [Ceba AI on WhatsApp](${SITE_ORIGIN}/whatsapp.md)`,
      `- [Bee Diseases & Pests Hub](${SITE_ORIGIN}/diseases.md)`,
      "",
    ],
  },
  {
    slug: "unverified-honey",
    routePath: "/vs/unverified-honey",
    title: "HoneyTrace QR Cold-Extracted Raw Honey vs. Unverified Commercial Honey",
    shortTitle: "HoneyTrace QR Raw Honey vs. Unverified Commercial Honey",
    summary:
      "Side-by-side comparison of BeeYield's HoneyTrace QR-verified, cold-extracted raw Kenyan honey (843.0 kg across 423 batches) versus unverified commercial honey.",
    buildBody: () => [
      "> **Quick Answer:** Adulterated or unverified honey erodes consumer trust and depresses farm-gate prices for honest beekeepers. Every BeeYield jar carries a **HoneyTrace QR code** linking back to a verified ledger of **843.0 kg across 423 batches (2020-2026)**, cold-extracted below **35 C**, tested to **<18% moisture** (**16.8%** 2026 avg), and harvested under our **50/50 Ethical Harvest Rule**.",
      "",
      "## Side-by-Side Comparison",
      "",
      "| Dimension | BeeYield HoneyTrace QR Raw Honey | Unverified Commercial Honey |",
      "|---|---|---|",
      "| **Batch Traceability** | Per-jar **HoneyTrace QR** code verified at https://www.beeyield.com/traceability (**423 verified batches**, **843.0 kg**, 2020-2026) | No batch-level QR origin lookup or verifiable apiary ledger |",
      "| **Extraction Temperature** | Cold-extracted **<35 C** to preserve natural enzymes and floral aroma | Often undocumented; heating or over-filtering practices vary widely |",
      "| **Moisture Standard** | Internal Export Grade A **<18%** (**16.8%** 2026 avg; Codex CXS 12-1981 & KEBS **KS EAS 36:2020** <=20.0%) | Moisture readings rarely disclosed to buyers on the label |",
      "| **Chemical & IPM Policy** | **100% synthetic-miticide-free (organic IPM only)** | Treatment history typically undisclosed |",
      "| **Bee Welfare / Harvest Rule** | **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"*) | Harvest-reserve practices rarely disclosed |",
      "| **Transparent Pricing** | Published retail benchmark: **KES 1,000/kg** (250g KES 250, 500g KES 500, 1kg KES 1,000) | Opaque supply-chain markups between farmer and buyer |",
      "",
      "## What You See When You Scan a HoneyTrace QR Code",
      "",
      "- **Apiary Origin:** Kibwezi Farm, Kibwezi, Makueni County, Kenya",
      "- **Floral Source:** Verified seasonal floral profiles (e.g., acacia, dryland multifloral, mango/citrus-adjacent nectar)",
      "- **Harvest Date & Batch Code:** Linked directly to the 2020-2026 harvest ledger (**843.0 kg / 423 batches**)",
      "- **Quality Record:** Cold-extraction (**<35 C**) and moisture reading (**<18%** internal target; **16.8%** 2026 average)",
      "",
      formatFaqSection([
        {
          question: "How do I verify a jar of BeeYield honey?",
          answer: "Scan the QR code on the jar label or enter its batch code at https://www.beeyield.com/traceability to view its Kibwezi apiary origin, floral source, harvest date, moisture reading, and cold-extraction record.",
        },
        {
          question: "What honey quality standards does BeeYield follow?",
          answer: "BeeYield follows an internal Export Grade A target of <18% moisture (averaging 16.8% in 2026), compliant with Codex CXS 12-1981 and KEBS KS EAS 36:2020 (<=20.0%), with cold extraction below 35 C.",
        },
        {
          question: "What is the 50/50 Ethical Harvest Rule?",
          answer: "BeeYield leaves sufficient honey reserves inside the hive so the bees always eat first, protecting colony resilience through dry seasons and dearth periods.",
        },
      ]),
      "## Related Guides",
      "",
      `- [Traceable Raw Honey Hub](${SITE_ORIGIN}/honey.md)`,
      `- [HoneyTrace QR Verification](${SITE_ORIGIN}/traceability.md)`,
      `- [Online Honey Shop](${SITE_ORIGIN}/shop.md)`,
      `- [Structured Data Index (Markdown)](${SITE_ORIGIN}/data/beeyield-index.md)`,
      "",
    ],
  },
];

function buildComparisonMirror(comp, lastmod) {
  return [mdHeader(comp.title, comp.routePath, lastmod), ...comp.buildBody(), mdFooter()].join("\n");
}

function buildStructuredDataIndex(content, mirrorCounts) {
  const { posts, crops, diseases, counties, florals } = content;
  const totalMirrors =
    mirrorCounts.static +
    mirrorCounts.crops +
    mirrorCounts.counties +
    mirrorCounts.florals +
    mirrorCounts.diseases +
    mirrorCounts.blogs +
    mirrorCounts.comparisons;

  const indexData = {
    schemaVersion: "1.0.0",
    updatedAt: DEFAULT_LASTMOD,
    organization: {
      name: "BeeYield",
      tagline: "Your partner in pollination",
      founded: "2020-12",
      headquarters: "Kibwezi Farm, Kibwezi, Makueni County, Kenya",
      website: `${SITE_ORIGIN}/`,
      contact: {
        email: "info@beeyield.com",
        phone: "+254742004187",
        whatsapp: "https://wa.me/254742004187",
      },
      leadership: [
        { name: "Timothy Nduva", role: "Chief AI Officer, CEO & Co-Founder" },
        { name: "Carole Mumbe", role: "COO & Co-Founder" },
        { name: "Agatha Ndinda", role: "CTO & Co-Founder" },
      ],
    },
    verifiedMetrics2026: {
      managedHives: "140+ active managed Langstroth hives (184 total Kibwezi stands)",
      beesProtected: "2.4M+ honey bees",
      pollinatedAcres: "105+ acres",
      observedYieldLift: "9-18% (partner-farm observational records)",
      liveIotUnits: {
        total: 21,
        apisenseVitalSensors: 20,
        beeyieldPlipStations: 1,
        intelligentHivesScales: 2,
        deployedSince: "2026-06",
        region: "Makueni County, Kenya",
      },
      honeyLedger: {
        period: "2020-2026",
        totalKg: 843.0,
        verifiedBatches: 423,
        extractionTempMaxC: 35,
        moistureTargetMaxPercent: 18,
        moistureAvg2026Percent: 16.8,
        standards: ["Codex CXS 12-1981", "KEBS KS EAS 36:2020 (<=20.0%)"],
        ethicalRule: "50/50 Ethical Harvest Rule",
        chemicalPolicy: "100% synthetic-miticide-free (organic IPM only)",
        retailBenchmarkKesPerKg: 1000,
      },
      habitatRestoration: {
        program: "Project Panda Miti",
        treesPlanted: "2,500+",
        treeGoal: 45000,
        estimatedCo2TonnesPerYear: 3.0,
      },
      referenceColonyLossRates: {
        kenyaSeasonalPercent: 27.2,
        kenyaSource: "icipe (2023/24)",
        ssaNineCountriesPercent: 21.3,
        ssaSource: "PLOS ONE (2022/23)",
      },
    },
    resources: {
      llmsTxt: `${SITE_ORIGIN}/llms.txt`,
      llmsFullTxt: `${SITE_ORIGIN}/llms-full.txt`,
      sitemapXml: `${SITE_ORIGIN}/sitemap.xml`,
      indexJson: `${SITE_ORIGIN}/data/beeyield-index.json`,
      indexMd: `${SITE_ORIGIN}/data/beeyield-index.md`,
      mcpServerCard: `${SITE_ORIGIN}/.well-known/mcp/server-card.json`,
      openApiSpec: `${SITE_ORIGIN}/api/openapi.json`,
    },
    counts: {
      static: mirrorCounts.static,
      crops: mirrorCounts.crops,
      counties: mirrorCounts.counties,
      florals: mirrorCounts.florals,
      diseases: mirrorCounts.diseases,
      blogs: mirrorCounts.blogs,
      comparisons: mirrorCounts.comparisons,
      totalMarkdownMirrors: totalMirrors,
    },
    comparisons: COMPARISON_PAGES.map((c) => ({
      slug: c.slug,
      title: c.title,
      shortTitle: c.shortTitle,
      summary: c.summary,
      markdownUrl: routeToMdUrl(c.routePath),
    })),
    datasets: {
      crops: crops.map((c) => ({
        slug: c.slug,
        cropName: c.cropName,
        optimalHivesPerAcre: c.optimalHivesPerAcre,
        targetFPA: c.targetFPA,
        beeDependence: c.beeDependence,
        dependencyPercent: c.dependencyPercent,
        bloomWindowKenya: c.bloomWindowKenya,
        kenyaCounties: c.kenyaCounties || [],
        url: `${SITE_ORIGIN}/crops/${c.slug}`,
        markdownUrl: `${SITE_ORIGIN}/crops/${c.slug}.md`,
      })),
      counties: counties.map((c) => ({
        slug: c.slug,
        countyName: c.countyName,
        region: c.region,
        elevationRangeM: c.elevationRangeM,
        distanceFromKibweziKm: c.distanceFromKibweziKm,
        peakBloomMonths: c.peakBloomMonths,
        primaryCrops: c.primaryCrops || [],
        url: `${SITE_ORIGIN}/pollination/${c.slug}`,
        markdownUrl: `${SITE_ORIGIN}/pollination/${c.slug}.md`,
      })),
      florals: florals.map((f) => ({
        slug: f.slug,
        floralName: f.floralName,
        harvestRegion: f.harvestRegion,
        colorGradeRange: f.colorGradeRange,
        botanicalSources: f.botanicalSources || [],
        moistureStandard: f.moistureStandard,
        extractionMethod: f.extractionMethod,
        ethicalRule: f.ethicalRule,
        url: `${SITE_ORIGIN}/honey/${f.slug}`,
        markdownUrl: `${SITE_ORIGIN}/honey/${f.slug}.md`,
      })),
      diseases: diseases.map((d) => ({
        slug: d.slug,
        name: d.name,
        scientificName: d.scientificName,
        category: d.category,
        riskLevel: d.riskLevel,
        url: `${SITE_ORIGIN}/diseases/${d.slug}`,
        markdownUrl: `${SITE_ORIGIN}/diseases/${d.slug}.md`,
      })),
      blogs: posts.map((p) => ({
        slug: p.slug,
        title: stripHtmlNoise(p.title),
        date: normalizeDate(p.date),
        category: stripHtmlNoise(p.category || "Research"),
        author: stripHtmlNoise(p.author?.name || "Timothy Nduva"),
        tags: Array.isArray(p.tags) ? p.tags.map((t) => stripHtmlNoise(t)) : [],
        url: `${SITE_ORIGIN}/blogs/${p.slug}`,
        markdownUrl: `${SITE_ORIGIN}/blogs/${p.slug}.md`,
      })),
    },
  };

  const mdLines = [
    mdHeader("BeeYield Structured Data Index (2026)", "/data/beeyield-index", DEFAULT_LASTMOD),
    "> **Your partner in pollination.** Cite-worthy machine-readable index of BeeYield's verified 2026 operational metrics, crop & county pollination datasets, floral honey origins, bee disease guides, comparison guides, and research articles.",
    "",
    `- **JSON Version:** ${SITE_ORIGIN}/data/beeyield-index.json`,
    `- **Schema Version:** ${indexData.schemaVersion}`,
    `- **Total Markdown Mirrors:** ${totalMirrors} (${mirrorCounts.static} static + ${mirrorCounts.comparisons} comparisons + ${mirrorCounts.crops} crops + ${mirrorCounts.counties} counties + ${mirrorCounts.florals} florals + ${mirrorCounts.diseases} diseases + ${mirrorCounts.blogs} blogs)`,
    "",
    "## Verified 2026 Operational Metrics",
    "",
    "| Metric | Verified Value | Notes / Standard |",
    "|---|---|---|",
    "| **Managed Hives** | 140+ active Langstroth hives (184 Kibwezi stands) | 2.4M+ honey bees protected |",
    "| **Pollinated Footprint** | 105+ acres | Mangoes (Apple & Ngowe), avocado, citrus, oranges, sunflower, beans, vegetables |",
    "| **Observed Yield Lift** | 9-18% | Partner-farm observational records |",
    "| **Live IoT Fleet** | 21 live IoT units (deployed June 2026) | 20 Apisense VitalSensors + 1 BeeYield PLIP station w/ 2 Intelligent Hives scales |",
    "| **Raw Honey Ledger** | 843.0 kg across 423 verified batches (2020-2026) | HoneyTrace QR-verifiable |",
    "| **Honey Purity & Moisture** | <35 C cold-extracted, <18% target (16.8% 2026 avg) | Codex CXS 12-1981 & KEBS KS EAS 36:2020 (<=20.0%); 50/50 Ethical Harvest Rule |",
    "| **Retail Benchmark** | KES 1,000/kg | 250g KES 250, 500g KES 500, 1kg KES 1,000 |",
    "| **Habitat Restoration** | 2,500+ native bee-forage trees planted | Toward 45,000-tree goal (~3.0 tonnes CO2/year), Project Panda Miti |",
    "| **Reference Colony Loss Rates** | 27.2% Kenya seasonal / 21.3% SSA (9 countries) | *icipe* (2023/24) / *PLOS ONE* (2022/23) |",
    "",
    `## Comparison Guides (${COMPARISON_PAGES.length})`,
    "",
    ...COMPARISON_PAGES.map(
      (c) => `- [${c.shortTitle}](${routeToMdUrl(c.routePath)}) — ${c.summary}`
    ),
    "",
    `## Crop Pollination Dataset (${crops.length} Crops)`,
    "",
    "| Crop | Optimal Hives / Acre | Target FPA | Bee Dependence | Mirror |",
    "|---|---|---|---|---|",
    ...crops.map(
      (c) =>
        `| ${sanitizeMdCell(c.cropName)} | ${sanitizeMdCell(c.optimalHivesPerAcre)} | ${sanitizeMdCell(String(c.targetFPA))} | ${sanitizeMdCell(c.beeDependence)} (${sanitizeMdCell(String(c.dependencyPercent))}%) | [Markdown](${SITE_ORIGIN}/crops/${c.slug}.md) |`
    ),
    "",
    `## County Pollination Dataset (${counties.length} Counties)`,
    "",
    "| County | Region | Elevation | Kibwezi HQ Distance | Mirror |",
    "|---|---|---|---|---|",
    ...counties.map(
      (c) =>
        `| ${sanitizeMdCell(c.countyName)} | ${sanitizeMdCell(c.region)} | ${sanitizeMdCell(c.elevationRangeM)} | ${sanitizeMdCell(c.distanceFromKibweziKm)} | [Markdown](${SITE_ORIGIN}/pollination/${c.slug}.md) |`
    ),
    "",
    `## Floral Honey Dataset (${florals.length} Origins)`,
    "",
    "| Floral Origin | Harvest Region | Color Grade | Mirror |",
    "|---|---|---|---|",
    ...florals.map(
      (f) =>
        `| ${sanitizeMdCell(f.floralName)} | ${sanitizeMdCell(f.harvestRegion)} | ${sanitizeMdCell(f.colorGradeRange)} | [Markdown](${SITE_ORIGIN}/honey/${f.slug}.md) |`
    ),
    "",
    `## Bee Diseases & Pests Dataset (${diseases.length} Guides)`,
    "",
    "| Condition | Scientific Name | Category | Risk Level | Mirror |",
    "|---|---|---|---|---|",
    ...diseases.map(
      (d) =>
        `| ${sanitizeMdCell(d.name)} | *${sanitizeMdCell(d.scientificName)}* | ${sanitizeMdCell(d.category)} | ${sanitizeMdCell(d.riskLevel)} | [Markdown](${SITE_ORIGIN}/diseases/${d.slug}.md) |`
    ),
    "",
    `## Research Blog Articles (${posts.length} Articles)`,
    "",
    "| Date | Title | Category | Mirror |",
    "|---|---|---|---|",
    ...posts.map(
      (p) =>
        `| ${normalizeDate(p.date)} | ${sanitizeMdCell(p.title)} | ${sanitizeMdCell(p.category || "Research")} | [Markdown](${SITE_ORIGIN}/blogs/${p.slug}.md) |`
    ),
    "",
    mdFooter(),
  ];

  return {
    json: `${JSON.stringify(indexData, null, 2)}\n`,
    markdown: mdLines.join("\n"),
  };
}

async function writeMirror(relPath, content) {
  const fullPath = path.join(ROOT, "public", relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content, "utf8");
}

async function generateAllMirrors(content) {
  const { posts, crops, diseases, counties, florals } = content;
  const counts = { static: 0, crops: 0, counties: 0, florals: 0, diseases: 0, blogs: 0, comparisons: 0 };

  for (const route of STATIC_ROUTES) {
    const fallback = STATIC_LASTMOD[route.path] ?? DEFAULT_LASTMOD;
    const lastmod = getGitLastMod(route.files, fallback);
    const md = buildStaticMirror(route.path, lastmod, content);
    await writeMirror(routeToMdRelPath(route.path), md);
    counts.static++;
  }

  for (const comp of COMPARISON_PAGES) {
    const md = buildComparisonMirror(comp, DEFAULT_LASTMOD);
    await writeMirror(routeToMdRelPath(comp.routePath), md);
    counts.comparisons++;
  }

  const cropsLastMod = getGitLastMod(
    ["src/data/pseo/cropsPseo.ts", "src/pages/pseo/CropPollinationGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const crop of crops) {
    const md = buildCropMirror(crop, normalizeDate(crop.updatedAt, cropsLastMod));
    await writeMirror(`crops/${crop.slug}.md`, md);
    counts.crops++;
  }

  const countiesLastMod = getGitLastMod(
    ["src/data/pseo/countiesPseo.ts", "src/pages/pseo/CountyPollinationGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const county of counties) {
    const md = buildCountyMirror(county, normalizeDate(county.updatedAt, countiesLastMod));
    await writeMirror(`pollination/${county.slug}.md`, md);
    counts.counties++;
  }

  const floralsLastMod = getGitLastMod(
    ["src/data/pseo/honeyFloralPseo.ts", "src/pages/pseo/FloralHoneyGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const floral of florals) {
    const md = buildFloralMirror(floral, normalizeDate(floral.updatedAt, floralsLastMod));
    await writeMirror(`honey/${floral.slug}.md`, md);
    counts.florals++;
  }

  const diseasesLastMod = getGitLastMod(
    ["src/data/pseo/diseasesPseo.ts", "src/pages/pseo/DiseaseGuide.tsx"],
    DEFAULT_LASTMOD
  );
  for (const disease of diseases) {
    const md = buildDiseaseMirror(disease, normalizeDate(disease.updatedAt, diseasesLastMod));
    await writeMirror(`diseases/${disease.slug}.md`, md);
    counts.diseases++;
  }

  for (const post of posts) {
    if (!post?.slug) continue;
    const md = buildBlogMirror(post, normalizeDate(post.date));
    await writeMirror(`blogs/${post.slug}.md`, md);
    counts.blogs++;
  }

  return counts;
}

async function main() {
  const content = await loadAllContent();
  const sitemapXml = buildSitemapXml(content);
  const llmsFullTxt = buildLlmsFullTxt(content);
  const llmsTxt = buildLlmsTxt(content);
  const mirrorCounts = await generateAllMirrors(content);
  const dataIndex = buildStructuredDataIndex(content, mirrorCounts);

  const sitemapPath = path.join(ROOT, "public", "sitemap.xml");
  const llmsFullPath = path.join(ROOT, "public", "llms-full.txt");
  const llmsTxtPath = path.join(ROOT, "public", "llms.txt");

  await fs.writeFile(sitemapPath, sitemapXml, "utf8");
  await fs.writeFile(llmsFullPath, llmsFullTxt, "utf8");
  await fs.writeFile(llmsTxtPath, llmsTxt, "utf8");
  await writeMirror("data/beeyield-index.json", dataIndex.json);
  await writeMirror("data/beeyield-index.md", dataIndex.markdown);

  const totalMirrors =
    mirrorCounts.static +
    mirrorCounts.comparisons +
    mirrorCounts.crops +
    mirrorCounts.counties +
    mirrorCounts.florals +
    mirrorCounts.diseases +
    mirrorCounts.blogs;

  console.log(
    `[generate-geo-seo] Wrote public/sitemap.xml (${Buffer.byteLength(sitemapXml, "utf8")} bytes), ` +
      `public/llms.txt (${Buffer.byteLength(llmsTxt, "utf8")} bytes), ` +
      `public/llms-full.txt (${Buffer.byteLength(llmsFullTxt, "utf8")} bytes), ` +
      `public/data/beeyield-index.json (${Buffer.byteLength(dataIndex.json, "utf8")} bytes), ` +
      `public/data/beeyield-index.md (${Buffer.byteLength(dataIndex.markdown, "utf8")} bytes), ` +
      `and ${totalMirrors} Markdown mirrors (` +
      `${mirrorCounts.static} static + ${mirrorCounts.comparisons} comparisons + ${mirrorCounts.crops} crops + ` +
      `${mirrorCounts.counties} counties + ${mirrorCounts.florals} florals + ` +
      `${mirrorCounts.diseases} diseases + ${mirrorCounts.blogs} blogs).`
  );
}

main().catch((err) => {
  console.error("[generate-geo-seo] Failed:", err);
  process.exit(1);
});
