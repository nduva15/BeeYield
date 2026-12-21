import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const BRAND = "BeeYield";
const TAGLINE = "Your Partner in Pollination";
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 160;

const KEY_PUBLIC_PAGES = [
  "src/pages/PollinationServices.tsx",
  "src/pages/PrecisionPollination.tsx",
  "src/pages/Tools.tsx",
  "src/pages/InLandPollinationPlatform.tsx",
  "src/pages/PollinationSolutions.tsx",
  "src/pages/CropsWePollinate.tsx",
  "src/pages/PollinationRequest.tsx",
  "src/pages/Diseases.tsx",
  "src/pages/HoneyLanding.tsx",
  "src/pages/Traceability.tsx",
  "src/pages/Shop.tsx",
  "src/pages/Blogs.tsx",
  "src/pages/OurStory.tsx",
  "src/pages/Impact.tsx",
  "src/pages/ESG.tsx",
  "src/pages/PandaMiti.tsx",
  "src/pages/Careers.tsx",
  "src/pages/Contact.tsx",
  "src/pages/Team.tsx",
  "src/pages/Media.tsx",
  "src/pages/WhatsAppOnboarding.tsx",
];

const ALL_SEO_CHECK_PAGES = [
  ...KEY_PUBLIC_PAGES,
  "src/pages/BeeCalculatorSuite.tsx",
];

const CANONICAL_STATIC_ROUTES = [
  "/",
  "/pollination-services",
  "/precision-pollination",
  "/in-land-pollination",
  "/partners",
  "/crops-we-pollinate",
  "/pollination-request",
  "/honey",
  "/shop",
  "/traceability",
  "/blogs",
  "/technology",
  "/whatsapp",
  "/diseases",
  "/media",
  "/about",
  "/team",
  "/impact",
  "/esg",
  "/panda-miti",
  "/careers",
  "/contact",
  "/privacy",
  "/terms",
];

const FORBIDDEN_REDIRECT_PATHS = [
  "/tools",
  "/ourstory",
  "/our-story",
  "/pandamiti",
  "/commitment",
  "/sdg",
  "/learn",
];

const FORBIDDEN_ALIAS_PATHS = [
  "/verify",
  "/pollination-solutions",
];

const AI_SLOP_BUZZWORDS = [
  "delve",
  "tapestry",
  "testament",
  "game-changer",
  "revolutionize",
  "cutting-edge",
  "seamless",
  "seamlessly",
  "elevate",
  "supercharge",
  "unlock",
  "holistic",
  "bespoke",
  "robust",
  "redefining",
  "cornerstone",
];

const CANONICAL_FACTS = [
  "140+",
  "105+",
  "21",
  "843.0",
  "423",
  "27.2%",
  "45,000",
  "info@beeyield.com",
  "+254 742 004 187",
];

function abs(relPath) {
  return path.join(ROOT, relPath);
}

function readUtf8(relPath) {
  return fs.readFileSync(abs(relPath), "utf8");
}

function fileExists(relPath) {
  return fs.existsSync(abs(relPath));
}

function countWords(text) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

const moduleCache = new Map();

async function bundleTsModule(relPath) {
  if (moduleCache.has(relPath)) return moduleCache.get(relPath);
  const entry = abs(relPath);
  assert.ok(fs.existsSync(entry), `Expected TypeScript module to exist: ${relPath}`);

  const resolveTsPath = (basePath) => {
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      `${basePath}.js`,
      `${basePath}.jsx`,
      path.join(basePath, "index.ts"),
      path.join(basePath, "index.tsx"),
    ];
    return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  };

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
        name: "beeyield-alias-and-stubs",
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
            contents: 'export default "/stub-asset.png";',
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

function clampText(text, max) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:|&-]+$/, "")}…`;
}

/** Mirrors SEO.tsx buildTitle() rules cleanly, avoiding duplicated tagline when base is already the tagline. */
function resolveSeoTitle(rawTitle) {
  const base = rawTitle
    .replace(/\s*[|·\u2014-]\s*BeeYield(?:\s*-\s*Your Partner in Pollination)?\s*$/i, "")
    .trim();
  if (base.toLowerCase() === TAGLINE.toLowerCase()) {
    return `${TAGLINE} | ${BRAND}`;
  }
  const withTagline = `${base} | ${BRAND} - ${TAGLINE}`;
  if (withTagline.length <= MAX_TITLE) return withTagline;
  const withBrand = `${base} | ${BRAND}`;
  if (withBrand.length <= MAX_TITLE) return withBrand;
  return clampText(base, MAX_TITLE - BRAND.length - 3) + ` | ${BRAND}`;
}

/**
 * O(N) JSX <SEO ... /> extractor that balances braces and strings so nested
 * schema={{ ... }} objects with ">" or "/>" inside strings never cause backtracking.
 */
function extractSeoTagBlock(source) {
  const match = /<SEO(?=\s)/.exec(source);
  if (!match) return null;

  let i = match.index + 4;
  let braceDepth = 0;
  let inQuote = null;

  while (i < source.length) {
    const ch = source[i];
    if (inQuote) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === inQuote) {
        inQuote = null;
      }
      i++;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      inQuote = ch;
      i++;
      continue;
    }
    if (ch === "{") {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      i++;
      continue;
    }
    if (braceDepth === 0 && ch === "/" && source[i + 1] === ">") {
      return source.slice(match.index, i + 2);
    }
    i++;
  }
  return null;
}

function extractPropExpression(seoBlock, propName) {
  const re = new RegExp(`(?:^|\\s)${propName}\\s*=\\s*`, "m");
  const m = re.exec(seoBlock);
  if (!m) return null;

  let i = m.index + m[0].length;
  const first = seoBlock[i];

  if (first === '"' || first === "'") {
    const quote = first;
    let j = i + 1;
    let out = "";
    while (j < seoBlock.length) {
      const ch = seoBlock[j];
      if (ch === "\\") {
        out += seoBlock[j + 1] ?? "";
        j += 2;
        continue;
      }
      if (ch === quote) break;
      out += ch;
      j++;
    }
    return { raw: seoBlock.slice(i, j + 1), literals: [out] };
  }

  if (first === "{") {
    let depth = 0;
    let j = i;
    let inQuote = null;
    while (j < seoBlock.length) {
      const ch = seoBlock[j];
      if (inQuote) {
        if (ch === "\\") {
          j += 2;
          continue;
        }
        if (ch === inQuote) inQuote = null;
        j++;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        inQuote = ch;
        j++;
        continue;
      }
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
      j++;
    }
    const expr = seoBlock.slice(i + 1, j - 1);
    const literals = [];
    const strRe = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
    let sm;
    while ((sm = strRe.exec(expr)) !== null) {
      const val = (sm[1] ?? sm[2] ?? "").replace(/\\(["'\\])/g, "$1");
      if (val.trim()) literals.push(val);
    }
    return { raw: expr, literals };
  }

  return null;
}

function findSlopHits(text) {
  const hits = [];
  for (const word of AI_SLOP_BUZZWORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "i");
    if (re.test(text)) hits.push(word);
  }
  return hits;
}

function findForbiddenDashes(text) {
  const matches = [];
  if (text.includes("\u2014")) matches.push("em-dash (U+2014)");
  if (text.includes("\u2013")) matches.push("en-dash (U+2013)");
  if (/&mdash;/i.test(text)) matches.push("&mdash;");
  if (/&ndash;/i.test(text)) matches.push("&ndash;");
  return matches;
}

function parseSitemapLocs(xml) {
  const locs = [];
  const re = /<loc>([^<]+)<\/loc>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    locs.push(m[1].trim());
  }
  return locs;
}

function extractPlainTextFromObject(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractPlainTextFromObject).join(" ");
  if (value && typeof value === "object") {
    return Object.values(value).map(extractPlainTextFromObject).join(" ");
  }
  return "";
}

function estimateTsxTemplateWords(tsxSource) {
  const stripped = tsxSource
    .replace(/import[\s\S]*?from\s+["'][^"']+["'];?/g, " ")
    .replace(/<SEO[\s\S]*?\/>/g, " ")
    .replace(/className\s*=\s*["'][^"']*["']/g, " ")
    .replace(/className\s*=\s*\{[^}]*\}/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/[^\w\s.%/-]/g, " ");
  return countWords(stripped);
}

// ============================================================================
// 1. R1 Positioning Parity ("Your partner in pollination")
// ============================================================================

describe("R1: Brand Positioning Parity ('Your partner in pollination')", () => {
  it("index.html includes 'Your partner in pollination' in metadata & JSON-LD and omits deprecated meta keywords", () => {
    const html = readUtf8("index.html");
    assert.match(html, /your partner in pollination/i, "index.html missing positioning tagline");

    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch, "index.html missing <title>");
    assert.ok(
      titleMatch[1].trim().length <= MAX_TITLE,
      `index.html <title> exceeds ${MAX_TITLE} chars (${titleMatch[1].trim().length}): ${titleMatch[1]}`
    );
    assert.match(titleMatch[1], /your partner in pollination/i, "index.html <title> missing positioning tagline");

    const metaDesc = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i);
    assert.ok(metaDesc, "index.html missing meta description");
    assert.ok(metaDesc[1].length <= MAX_DESCRIPTION, `index.html meta description > ${MAX_DESCRIPTION} chars`);
    assert.match(metaDesc[1], /your partner in pollination/i, "index.html meta description missing tagline");

    const ogTitle = html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i);
    const ogDesc = html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i);
    const twTitle = html.match(/<meta\s+name=["']twitter:title["']\s+content=["']([^"']+)["']/i);
    const twDesc = html.match(/<meta\s+name=["']twitter:description["']\s+content=["']([^"']+)["']/i);
    assert.ok(ogTitle && /your partner in pollination/i.test(ogTitle[1]), "og:title missing tagline");
    assert.ok(ogDesc && ogDesc[1].length <= MAX_DESCRIPTION && /your partner in pollination/i.test(ogDesc[1]), "og:description invalid");
    assert.ok(twTitle && /your partner in pollination/i.test(twTitle[1]), "twitter:title missing tagline");
    assert.ok(twDesc && twDesc[1].length <= MAX_DESCRIPTION && /your partner in pollination/i.test(twDesc[1]), "twitter:description invalid");

    assert.equal(
      /<meta\s+name=["']keywords["']/i.test(html),
      false,
      "index.html should remove deprecated <meta name=\"keywords\">"
    );
  });

  it("llms.txt, llms-full.txt, index.md, server-card.json, and SEO.tsx carry 'Your partner in pollination'", () => {
    for (const file of [
      "public/llms.txt",
      "public/llms-full.txt",
      "public/index.md",
      "src/components/SEO.tsx",
    ]) {
      const content = readUtf8(file);
      assert.match(content, /your partner in pollination/i, `${file} missing 'Your partner in pollination'`);
    }

    const cardRaw = readUtf8("public/.well-known/mcp/server-card.json");
    const card = JSON.parse(cardRaw);
    assert.match(cardRaw, /your partner in pollination/i, "server-card.json missing positioning");
    assert.match(
      `${card.description ?? ""} ${card.serverInfo?.description ?? ""}`,
      /your partner in pollination/i,
      "server-card.json description / serverInfo.description must include positioning"
    );
  });

  it("all 21 key public pages feature 'Your partner in pollination'", () => {
    for (const pagePath of KEY_PUBLIC_PAGES) {
      assert.ok(fileExists(pagePath), `Missing expected page: ${pagePath}`);
      const content = readUtf8(pagePath);
      assert.ok(
        /your partner in pollination/i.test(content),
        `${pagePath} must include 'Your partner in pollination' in metadata or positioning copy`
      );
    }
  });
});

// ============================================================================
// 2. R2 Deliverables (Research Audit, Goal & Plan)
// ============================================================================

describe("R2: Research Audit, Goal & Plan Documentation", () => {
  it("docs/SEO_RESEARCH_AUDIT.md, docs/GOAL.md, and docs/PLAN.md exist, exceed 1000 bytes, and cover required sections", () => {
    const requiredDocs = [
      {
        file: "docs/SEO_RESEARCH_AUDIT.md",
        patterns: [/beeyield\.com/i, /pollination\/makueni/i, /honey\/acacia/i, /llms\.txt/i],
      },
      {
        file: "docs/GOAL.md",
        patterns: [/your partner in pollination/i, /60/, /160/, /(30|60|90)/],
      },
      {
        file: "docs/PLAN.md",
        patterns: [/your partner in pollination/i, /sitemap\.xml/i, /countiesPseo|pollination\/:county/i, /honeyFloralPseo|honey\/:floral/i],
      },
    ];

    for (const doc of requiredDocs) {
      assert.ok(fileExists(doc.file), `Missing required deliverable: ${doc.file}`);
      const size = fs.statSync(abs(doc.file)).size;
      assert.ok(size > 1000, `${doc.file} must be > 1000 bytes (actual: ${size})`);
      const content = readUtf8(doc.file);
      for (const pat of doc.patterns) {
        assert.match(content, pat, `${doc.file} missing expected content matching ${pat}`);
      }
    }
  });
});

// ============================================================================
// 3. Metadata Bounds, Canonical Hygiene, Routing & Prerender Output
// ============================================================================

describe("Metadata Bounds, Canonical Hygiene & Routing", () => {
  it("all updated public pages (and BeeCalculatorSuite) resolve to title <= 60 chars (no '…') and description <= 160 chars", () => {
    for (const pagePath of ALL_SEO_CHECK_PAGES) {
      const content = readUtf8(pagePath);
      const seoBlock = extractSeoTagBlock(content);
      assert.ok(seoBlock, `${pagePath}: could not find <SEO ... /> component`);

      const titleProp = extractPropExpression(seoBlock, "title");
      assert.ok(titleProp && titleProp.literals.length > 0, `${pagePath}: missing static title in <SEO />`);
      for (const rawTitle of titleProp.literals) {
        const resolved = resolveSeoTitle(rawTitle);
        assert.ok(
          resolved.length <= MAX_TITLE,
          `${pagePath}: resolved title exceeds ${MAX_TITLE} chars (${resolved.length}): "${resolved}"`
        );
        assert.equal(
          resolved.includes("…"),
          false,
          `${pagePath}: resolved title was truncated with ellipsis: "${resolved}"`
        );
      }

      const descProp = extractPropExpression(seoBlock, "description");
      assert.ok(descProp && descProp.literals.length > 0, `${pagePath}: missing static description in <SEO />`);
      for (const rawDesc of descProp.literals) {
        const cleanDesc = rawDesc.replace(/\s+/g, " ").trim();
        assert.ok(
          cleanDesc.length <= MAX_DESCRIPTION,
          `${pagePath}: description exceeds ${MAX_DESCRIPTION} chars (${cleanDesc.length}): "${cleanDesc}"`
        );
        assert.equal(
          cleanDesc.endsWith("…"),
          false,
          `${pagePath}: description should not end with ellipsis: "${cleanDesc}"`
        );
      }
    }
  });

  it("all 4 pSEO datasets resolve to title <= 60 chars (no '…') and metaDescription <= 160 chars", async () => {
    const [cropsMod, diseasesMod, countiesMod, honeyMod] = await Promise.all([
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
    ]);

    const groups = [
      ["cropsPseo.ts", cropsMod.CROP_PSEO_PAGES],
      ["diseasesPseo.ts", diseasesMod.DISEASE_PSEO_PAGES],
      ["countiesPseo.ts", countiesMod.COUNTY_PSEO_PAGES],
      ["honeyFloralPseo.ts", honeyMod.FLORAL_HONEY_PSEO_PAGES],
    ];

    for (const [label, entries] of groups) {
      assert.ok(Array.isArray(entries) && entries.length > 0, `${label}: expected non-empty entries array`);
      for (const entry of entries) {
        const resolved = resolveSeoTitle(entry.title);
        assert.ok(
          resolved.length <= MAX_TITLE,
          `${label} [${entry.slug}]: resolved title > ${MAX_TITLE} chars (${resolved.length}): "${resolved}"`
        );
        assert.equal(
          resolved.includes("…"),
          false,
          `${label} [${entry.slug}]: resolved title truncated: "${resolved}"`
        );
        const cleanDesc = String(entry.metaDescription || "").replace(/\s+/g, " ").trim();
        assert.ok(
          cleanDesc.length > 0 && cleanDesc.length <= MAX_DESCRIPTION,
          `${label} [${entry.slug}]: metaDescription length invalid (${cleanDesc.length})`
        );
      }
    }
  });

  it("public/sitemap.xml covers all canonical routes, 4 pSEO verticals, and blog posts with zero 308 redirects or non-canonical aliases", async () => {
    const [cropsMod, diseasesMod, countiesMod, honeyMod, blogsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/blogPosts.ts"),
    ]);

    const xml = readUtf8("public/sitemap.xml");
    const locs = parseSitemapLocs(xml);
    const pathnames = locs.map((u) => new URL(u).pathname);
    const pathSet = new Set(pathnames);

    assert.equal(pathnames.length, pathSet.size, "sitemap.xml contains duplicate <loc> entries");

    for (const route of CANONICAL_STATIC_ROUTES) {
      assert.ok(pathSet.has(route), `sitemap.xml missing canonical static route: ${route}`);
    }

    assert.ok(cropsMod.CROP_PSEO_PAGES.length >= 10, "Expected >= 10 crop pSEO entries");
    for (const c of cropsMod.CROP_PSEO_PAGES) {
      assert.ok(pathSet.has(`/crops/${c.slug}`), `sitemap.xml missing crop pSEO route /crops/${c.slug}`);
    }

    assert.ok(diseasesMod.DISEASE_PSEO_PAGES.length >= 15, "Expected >= 15 disease pSEO entries");
    for (const d of diseasesMod.DISEASE_PSEO_PAGES) {
      assert.ok(pathSet.has(`/diseases/${d.slug}`), `sitemap.xml missing disease pSEO route /diseases/${d.slug}`);
    }

    assert.ok(countiesMod.COUNTY_PSEO_PAGES.length >= 10, "Expected >= 10 county pSEO entries");
    for (const c of countiesMod.COUNTY_PSEO_PAGES) {
      assert.ok(pathSet.has(`/pollination/${c.slug}`), `sitemap.xml missing county pSEO route /pollination/${c.slug}`);
    }

    assert.ok(honeyMod.FLORAL_HONEY_PSEO_PAGES.length >= 4, "Expected >= 4 floral honey pSEO entries");
    for (const h of honeyMod.FLORAL_HONEY_PSEO_PAGES) {
      assert.ok(pathSet.has(`/honey/${h.slug}`), `sitemap.xml missing floral honey pSEO route /honey/${h.slug}`);
    }

    assert.ok(Array.isArray(blogsMod.BLOG_POSTS) && blogsMod.BLOG_POSTS.length > 0, "BLOG_POSTS should be non-empty");
    for (const post of blogsMod.BLOG_POSTS) {
      assert.ok(pathSet.has(`/blogs/${post.slug}`), `sitemap.xml missing blog post /blogs/${post.slug}`);
    }

    for (const badRedirect of FORBIDDEN_REDIRECT_PATHS) {
      assert.equal(pathSet.has(badRedirect), false, `sitemap.xml must not include 308-redirect path: ${badRedirect}`);
    }
    for (const badAlias of FORBIDDEN_ALIAS_PATHS) {
      assert.equal(pathSet.has(badAlias), false, `sitemap.xml must not include non-canonical alias: ${badAlias}`);
    }
  });

  it("src/main.tsx and vercel.json register /pollination/:county and /honey/:floral before catch-all /app.html", () => {
    const mainTsx = readUtf8("src/main.tsx");
    assert.ok(/\/pollination\/:county/.test(mainTsx), "src/main.tsx missing /pollination/:county route");
    assert.ok(/\/honey\/:floral/.test(mainTsx), "src/main.tsx missing /honey/:floral route");

    const vercel = JSON.parse(readUtf8("vercel.json"));
    const rewrites = vercel.rewrites || [];
    const countyIdx = rewrites.findIndex(
      (r) => r.source === "/pollination/:county" && r.destination === "/index.html"
    );
    const honeyIdx = rewrites.findIndex(
      (r) => r.source === "/honey/:floral" && r.destination === "/index.html"
    );
    const catchAllIdx = rewrites.findIndex(
      (r) => r.destination === "/app.html" && r.source.includes("(?!api/")
    );

    assert.ok(countyIdx !== -1, "vercel.json missing /pollination/:county -> /index.html rewrite");
    assert.ok(honeyIdx !== -1, "vercel.json missing /honey/:floral -> /index.html rewrite");
    assert.ok(catchAllIdx !== -1, "vercel.json missing catch-all /app.html rewrite");
    assert.ok(countyIdx < catchAllIdx, "/pollination/:county rewrite must precede catch-all /app.html");
    assert.ok(honeyIdx < catchAllIdx, "/honey/:floral rewrite must precede catch-all /app.html");
  });

  it("prerendered dist HTML for /pollination/makueni and /honey/acacia (when present) passes data-seo-ready, single H1, and canonical checks", () => {
    const targets = [
      {
        rel: "dist/pollination/makueni/index.html",
        canonical: "https://www.beeyield.com/pollination/makueni",
      },
      {
        rel: "dist/honey/acacia/index.html",
        canonical: "https://www.beeyield.com/honey/acacia",
      },
    ];

    for (const target of targets) {
      if (!fileExists(target.rel)) continue;
      const html = readUtf8(target.rel);
      assert.match(html, /data-seo-ready=["']1["']/, `${target.rel} missing data-seo-ready="1"`);
      const h1Matches = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || [];
      assert.equal(h1Matches.length, 1, `${target.rel} must have exactly 1 <h1>, found ${h1Matches.length}`);
      assert.ok(
        html.includes(`href="${target.canonical}"`) || html.includes(`href='${target.canonical}'`),
        `${target.rel} missing matching canonical link ${target.canonical}`
      );
    }
  });
});

// ============================================================================
// 4. pSEO Anti-Thin-Content, Canonical Grounding & Editorial Guardrails
// ============================================================================

describe("pSEO Anti-Thin-Content, Grounding & Editorial Guardrails", () => {
  it("countiesPseo.ts has >= 10 unique indexable counties with valid primaryCrops, >= 4 FAQs, and rich >= 750-word page depth", async () => {
    const [countiesMod, cropsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
    ]);

    const counties = countiesMod.COUNTY_PSEO_PAGES;
    const validCrops = new Set(cropsMod.CROP_PSEO_SLUGS);
    assert.ok(Array.isArray(counties) && counties.length >= 10, "Expected >= 10 county pSEO entries");

    const seenSlugs = new Set();
    const templateWords = fileExists("src/pages/pseo/CountyPollinationGuide.tsx")
      ? estimateTsxTemplateWords(readUtf8("src/pages/pseo/CountyPollinationGuide.tsx"))
      : 0;

    for (const county of counties) {
      assert.ok(county.slug && !seenSlugs.has(county.slug), `Duplicate or empty county slug: ${county.slug}`);
      seenSlugs.add(county.slug);
      assert.equal(county.indexable, true, `County ${county.slug} must have indexable: true`);
      assert.ok(Array.isArray(county.primaryCrops) && county.primaryCrops.length >= 3, `${county.slug}: need >= 3 primaryCrops`);
      for (const cropSlug of county.primaryCrops) {
        assert.ok(validCrops.has(cropSlug), `${county.slug}: invalid primaryCrop slug "${cropSlug}"`);
      }
      assert.ok(Array.isArray(county.faqs) && county.faqs.length >= 4, `${county.slug}: need >= 4 FAQs`);
      for (const field of ["countyName", "region", "elevationRangeM", "climateZone", "peakBloomMonths", "deploymentNotes", "aeoAnswer"]) {
        assert.ok(
          typeof county[field] === "string" && county[field].trim().length > 0,
          `${county.slug}: missing non-empty field "${field}"`
        );
      }
      const challenges = county.localChallenges;
      const hasChallenges = Array.isArray(challenges)
        ? challenges.length > 0 && challenges.every((c) => typeof c === "string" && c.trim().length > 0)
        : typeof challenges === "string" && challenges.trim().length > 0;
      assert.ok(hasChallenges, `${county.slug}: missing non-empty field "localChallenges"`);

      const dataWords = countWords(extractPlainTextFromObject(county));
      assert.ok(dataWords >= 250, `${county.slug}: county data word count (${dataWords}) must be >= 250`);
      const estimatedPageWords = dataWords + templateWords;
      assert.ok(
        estimatedPageWords >= 750,
        `${county.slug}: estimated rendered page word count (${estimatedPageWords}) must be >= 750`
      );
    }
  });

  it("honeyFloralPseo.ts has >= 4 grounded floral entries without jspdf import, 2024 double-counting, or invented mango kg", async () => {
    assert.ok(fileExists("src/data/pseo/honeyFloralPseo.ts"), "Missing src/data/pseo/honeyFloralPseo.ts");
    const rawSource = readUtf8("src/data/pseo/honeyFloralPseo.ts");
    assert.equal(
      /from\s+["']@\/lib\/impact-report["']/.test(rawSource),
      false,
      "honeyFloralPseo.ts must remain pure TS and not import @/lib/impact-report (pulls jspdf)"
    );

    const [honeyMod, harvestsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/canonicalHarvests.ts"),
    ]);

    const yearPlans = harvestsMod.YEAR_PLANS;
    const ledgerKg = Number(yearPlans.reduce((sum, y) => sum + y.totalKg, 0).toFixed(1));
    const ledgerBatches = yearPlans.reduce((sum, y) => sum + y.batchesCount, 0);
    assert.equal(ledgerKg, 843.0, "YEAR_PLANS must sum to 843.0 kg");
    assert.equal(ledgerBatches, 423, "YEAR_PLANS must sum to 423 batches");

    const entries = honeyMod.FLORAL_HONEY_PSEO_PAGES;
    assert.ok(Array.isArray(entries) && entries.length >= 4, "Expected >= 4 floral honey pSEO entries");

    const seenSlugs = new Set();
    const templateWords = fileExists("src/pages/pseo/FloralHoneyGuide.tsx")
      ? estimateTsxTemplateWords(readUtf8("src/pages/pseo/FloralHoneyGuide.tsx"))
      : 0;

    for (const entry of entries) {
      assert.ok(entry.slug && !seenSlugs.has(entry.slug), `Duplicate or empty floral honey slug: ${entry.slug}`);
      seenSlugs.add(entry.slug);
      assert.equal(entry.indexable, true, `Floral honey ${entry.slug} must have indexable: true`);
      assert.ok(Array.isArray(entry.faqs) && entry.faqs.length >= 4, `${entry.slug}: need >= 4 FAQs`);

      const entryText = extractPlainTextFromObject(entry);
      const dataWords = countWords(entryText);
      assert.ok(
        dataWords + templateWords >= 600,
        `${entry.slug}: estimated rendered word count (${dataWords + templateWords}) must be >= 600`
      );
    }

    const fullText = extractPlainTextFromObject(entries);
    assert.match(fullText, /843(?:\.0)?\s*kg/i, "honeyFloralPseo must reference verified 843.0 kg ledger");
    assert.match(fullText, /\b423\b/, "honeyFloralPseo must reference verified 423 batches");
    assert.match(fullText, /KES\s*1,?000/i, "honeyFloralPseo must reference KES 1,000 retail benchmark");

    // Ensure 2024 Wildflower & Acacia (250.0 kg / 125 batches) is not claimed as standalone exclusive total on both acacia and wildflower
    const acacia = entries.find((e) => e.slug === "acacia");
    const wildflower = entries.find((e) => e.slug === "wildflower");
    const mangoCitrus = entries.find((e) => e.slug.includes("mango"));
    assert.ok(acacia, "Expected 'acacia' entry in honeyFloralPseo.ts");
    assert.ok(wildflower, "Expected 'wildflower' entry in honeyFloralPseo.ts");
    assert.ok(mangoCitrus, "Expected mango-citrus entry in honeyFloralPseo.ts");

    const acaciaText = extractPlainTextFromObject(acacia);
    const wildflowerText = extractPlainTextFromObject(wildflower);
    assert.equal(
      /\b365(?:\.0)?\s*kg\b/i.test(acaciaText),
      false,
      "Acacia must not combine 115 kg + 250 kg shared 2024 into an ungrounded 365 kg standalone total"
    );
    assert.equal(
      /\b428(?:\.0)?\s*kg\b/i.test(wildflowerText),
      false,
      "Wildflower must not combine 178 kg + 250 kg shared 2024 into an ungrounded 428 kg standalone total"
    );

    // Ensure mango-citrus entry does not invent a standalone mango-only kg harvest figure
    const mangoText = extractPlainTextFromObject(mangoCitrus);
    assert.equal(
      /\b\d+(?:\.\d+)?\s*kg\s+(?:of\s+)?(?:pure\s+)?mango\b/i.test(mangoText),
      false,
      "mango-citrus-blossom must not invent a standalone mango-only kg harvest figure"
    );
  });

  it("diseasesPseo.ts has >= 15 entries mapped to real keys in beeHealthData.ts and >= 4 FAQs each; cropsPseo.ts has >= 10 unique slugs", async () => {
    const [diseasesMod, healthMod, cropsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/beeHealthData.ts"),
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
    ]);

    const diseases = diseasesMod.DISEASE_PSEO_PAGES;
    const healthKeys = new Set(Object.keys(healthMod.beeHealthData));
    assert.ok(diseases.length >= 15, `Expected >= 15 diseases, found ${diseases.length}`);
    const seenDiseaseSlugs = new Set();
    for (const d of diseases) {
      assert.ok(d.slug && !seenDiseaseSlugs.has(d.slug), `Duplicate disease slug: ${d.slug}`);
      seenDiseaseSlugs.add(d.slug);
      assert.ok(healthKeys.has(d.sourceKey), `Disease ${d.slug} sourceKey "${d.sourceKey}" missing in beeHealthData.ts`);
      assert.ok(Array.isArray(d.faqs) && d.faqs.length >= 4, `Disease ${d.slug} must have >= 4 FAQs`);
    }

    const crops = cropsMod.CROP_PSEO_PAGES;
    assert.ok(crops.length >= 10, `Expected >= 10 crops, found ${crops.length}`);
    const seenCropSlugs = new Set(crops.map((c) => c.slug));
    assert.equal(seenCropSlugs.size, crops.length, "cropsPseo.ts contains duplicate slugs");
  });

  it("zero AI-slop buzzwords across new/edited files and zero em/en dashes in new pSEO files or modified <SEO> tags", () => {
    const slopCheckFiles = [
      "src/data/pseo/countiesPseo.ts",
      "src/data/pseo/honeyFloralPseo.ts",
      "src/data/pseo/diseasesPseo.ts",
      "src/pages/pseo/CountyPollinationGuide.tsx",
      "src/pages/pseo/FloralHoneyGuide.tsx",
      "src/pages/pseo/CropPollinationGuide.tsx",
      "src/pages/pseo/DiseaseGuide.tsx",
      "src/components/SEO.tsx",
      "index.html",
      "public/llms.txt",
      "public/llms-full.txt",
      "public/index.md",
      "public/.well-known/mcp/server-card.json",
      "docs/SEO_RESEARCH_AUDIT.md",
      "docs/GOAL.md",
      "docs/PLAN.md",
    ];

    for (const file of slopCheckFiles) {
      assert.ok(fileExists(file), `Missing expected file for editorial check: ${file}`);
      const content = readUtf8(file);
      const hits = findSlopHits(content);
      assert.deepEqual(hits, [], `${file} contains forbidden AI-slop buzzword(s): ${hits.join(", ")}`);
    }

    const newlyCreatedTsx = [
      "src/data/pseo/countiesPseo.ts",
      "src/data/pseo/honeyFloralPseo.ts",
      "src/pages/pseo/CountyPollinationGuide.tsx",
      "src/pages/pseo/FloralHoneyGuide.tsx",
    ];
    for (const file of newlyCreatedTsx) {
      assert.ok(fileExists(file), `Missing expected new pSEO file: ${file}`);
      const content = readUtf8(file);
      const dashes = findForbiddenDashes(content);
      assert.deepEqual(dashes, [], `${file} contains forbidden em/en dash: ${dashes.join(", ")}`);
    }

    for (const pagePath of ALL_SEO_CHECK_PAGES) {
      const content = readUtf8(pagePath);
      const seoBlock = extractSeoTagBlock(content);
      assert.ok(seoBlock, `${pagePath}: missing <SEO ... />`);
      const dashes = findForbiddenDashes(seoBlock);
      assert.deepEqual(dashes, [], `${pagePath} <SEO /> props contain forbidden em/en dash: ${dashes.join(", ")}`);

      const slopHits = findSlopHits(seoBlock);
      assert.deepEqual(slopHits, [], `${pagePath} <SEO /> props contain AI-slop word(s): ${slopHits.join(", ")}`);
    }
  });

  it("canonical facts remain consistent across public/llms.txt, public/llms-full.txt, and public/index.md", () => {
    for (const file of ["public/llms.txt", "public/llms-full.txt", "public/index.md"]) {
      const content = readUtf8(file);
      for (const fact of CANONICAL_FACTS) {
        assert.ok(content.includes(fact), `${file} missing canonical fact "${fact}"`);
      }
    }
  });
});
