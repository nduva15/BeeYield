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
];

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

function buildSitemapXml({ posts, crops, diseases, counties, florals }) {
  const urls = [];
  const seenLocs = new Set();

  const pushUrl = (routePath, lastmod, changefreq, priority) => {
    const loc = routePath === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${routePath}`;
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
  return String(markdown || "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function buildLlmsFullTxt({ posts, crops, diseases, counties, florals }) {
  const publicUrls = [
    ...STATIC_ROUTES.map((r) => (r.path === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${r.path}`)),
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
    `- Markdown Homepage: ${SITE_ORIGIN}/index.md`,
    `- Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    `- Contact: info@beeyield.com | +254 742 004 187 | WhatsApp: https://wa.me/254742004187 | Kibwezi Farm, Kibwezi, Makueni County, Kenya`,
    `- Last Updated: 2026-12-21`,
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
    "- **Clinical & IPM Disclosure**: BeeVision, FrameSense, and BeeSound are Tier 1 screening aids that complement, and never replace, Tier 2 **COLOSS BEEBOOK** confirmatory physical diagnostics (such as 300-bee alcohol/soap washes). Published Apisense VitalSensor benchmarks (*Stasiowska et al., Sensors 2026, 10.3390/s26227162*: up to 95% recognition / 85% spread prediction) represent laboratory validation alongside ongoing 2026 Makueni field trials.",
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
    `## Programmatic SEO (pSEO) Vertical 1: Crop Pollination Guides (${crops.length} Crops)`,
    "",
    ...crops.flatMap((crop) => [
      `### ${crop.cropName} Pollination Guide`,
      `- URL: ${SITE_ORIGIN}/crops/${crop.slug}`,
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

async function main() {
  const content = await loadAllContent();
  const sitemapXml = buildSitemapXml(content);
  const llmsFullTxt = buildLlmsFullTxt(content);

  const sitemapPath = path.join(ROOT, "public", "sitemap.xml");
  const llmsFullPath = path.join(ROOT, "public", "llms-full.txt");

  await fs.writeFile(sitemapPath, sitemapXml, "utf8");
  await fs.writeFile(llmsFullPath, llmsFullTxt, "utf8");

  console.log(
    `[generate-geo-seo] Wrote public/sitemap.xml (` +
      `${STATIC_ROUTES.length} static + ${content.crops.length} crops + ` +
      `${content.counties.length} counties + ${content.florals.length} florals + ` +
      `${content.diseases.length} diseases + ${content.posts.length} blog URLs) ` +
      `and public/llms-full.txt (${Buffer.byteLength(llmsFullTxt, "utf8")} bytes).`
  );
}

main().catch((err) => {
  console.error("[generate-geo-seo] Failed:", err);
  process.exit(1);
});
