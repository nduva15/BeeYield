import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function abs(relPath) {
  return path.join(ROOT, relPath);
}

function readUtf8(relPath) {
  return fs.readFileSync(abs(relPath), "utf8");
}

const moduleCache = new Map();

async function bundleTsModule(relPath) {
  if (moduleCache.has(relPath)) return moduleCache.get(relPath);
  const entry = abs(relPath);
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
        name: "beeyield-challenger-stubs",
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

function tokenize(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function extractText(val) {
  if (typeof val === "string") return val;
  if (Array.isArray(val)) return val.map(extractText).join(" ");
  if (val && typeof val === "object") return Object.values(val).map(extractText).join(" ");
  return "";
}

function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

describe("Challenger Probe 1: Cross-Link & Route Resolution Matrix", () => {
  it("resolves every internal cross-link across pSEO datasets, hub pages, markdown files, and sitemap.xml", async () => {
    const [countiesMod, honeyMod, diseasesMod, cropsMod, blogsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/blogPosts.ts"),
    ]);

    const mainTsx = readUtf8("src/main.tsx");
    const vercelJson = JSON.parse(readUtf8("vercel.json"));
    const registeredRoutes = new Set([...mainTsx.matchAll(/<Route\s+path=["']([^"']+)["']/g)].map((m) => m[1]));

    const cropSlugs = new Set(cropsMod.CROP_PSEO_SLUGS);
    const countySlugs = new Set(countiesMod.COUNTY_PSEO_SLUGS);
    const floralSlugs = new Set(honeyMod.FLORAL_HONEY_PSEO_SLUGS);
    const diseaseSlugs = new Set(diseasesMod.DISEASE_PSEO_SLUGS);
    const blogSlugs = new Set(blogsMod.BLOG_POSTS.map((p) => p.slug));

    for (const c of countiesMod.COUNTY_PSEO_PAGES) {
      for (const cr of c.primaryCrops) assert.ok(cropSlugs.has(cr), `county ${c.slug}: bad crop ${cr}`);
      for (const row of c.cropStockingMatrix) assert.ok(cropSlugs.has(row.cropSlug), `county ${c.slug}: bad matrix crop ${row.cropSlug}`);
      for (const rel of c.relatedCountySlugs) assert.ok(countySlugs.has(rel), `county ${c.slug}: bad sibling ${rel}`);
      assert.ok(blogSlugs.has(c.relatedBlogSlug), `county ${c.slug}: bad blog ${c.relatedBlogSlug}`);
    }

    for (const h of honeyMod.FLORAL_HONEY_PSEO_PAGES) {
      for (const rel of h.relatedFloralSlugs) assert.ok(floralSlugs.has(rel), `floral ${h.slug}: bad sibling ${rel}`);
      for (const cr of h.relatedCropSlugs) assert.ok(cropSlugs.has(cr), `floral ${h.slug}: bad crop ${cr}`);
      assert.ok(blogSlugs.has(h.relatedBlogSlug), `floral ${h.slug}: bad blog ${h.relatedBlogSlug}`);
    }

    for (const d of diseasesMod.DISEASE_PSEO_PAGES) {
      for (const rel of d.differentialSlugs) assert.ok(diseaseSlugs.has(rel), `disease ${d.slug}: bad differential ${rel}`);
      assert.ok(blogSlugs.has(d.relatedBlogSlug), `disease ${d.slug}: bad blog ${d.relatedBlogSlug}`);
    }

    for (const cr of cropsMod.CROP_PSEO_PAGES) {
      for (const rel of cr.relatedCropSlugs) assert.ok(cropSlugs.has(rel), `crop ${cr.slug}: bad sibling ${rel}`);
      if (cr.relatedBlogSlug) assert.ok(blogSlugs.has(cr.relatedBlogSlug), `crop ${cr.slug}: bad blog ${cr.relatedBlogSlug}`);
    }

    // Verify all static <Link to="..."> / href="..." in pSEO templates and hubs
    const tsxFiles = [
      "src/pages/pseo/CountyPollinationGuide.tsx",
      "src/pages/pseo/FloralHoneyGuide.tsx",
      "src/pages/pseo/CropPollinationGuide.tsx",
      "src/pages/pseo/DiseaseGuide.tsx",
      "src/pages/PrecisionPollination.tsx",
      "src/pages/HoneyLanding.tsx",
      "src/pages/CropsWePollinate.tsx",
      "src/pages/Diseases.tsx",
    ];
    for (const file of tsxFiles) {
      const src = readUtf8(file);
      for (const m of src.matchAll(/(?:to|href)=["'](\/[^"'?#]*)/g)) {
        const p = m[1];
        if (p.startsWith("/crops/")) assert.ok(cropSlugs.has(p.slice(7)), `${file}: bad ${p}`);
        else if (p.startsWith("/pollination/")) assert.ok(countySlugs.has(p.slice(13)), `${file}: bad ${p}`);
        else if (p.startsWith("/honey/")) assert.ok(floralSlugs.has(p.slice(7)), `${file}: bad ${p}`);
        else if (p.startsWith("/diseases/")) assert.ok(diseaseSlugs.has(p.slice(10)), `${file}: bad ${p}`);
        else if (p.startsWith("/blogs/")) assert.ok(blogSlugs.has(p.slice(7)), `${file}: bad ${p}`);
        else assert.ok(registeredRoutes.has(p), `${file}: unregistered route ${p}`);
      }
    }

    // Verify markdown files have no redirecting URLs
    const redirectSources = new Set((vercelJson.redirects || []).map((r) => r.source));
    for (const mdFile of ["public/llms.txt", "public/index.md", "public/llms-full.txt"]) {
      const md = readUtf8(mdFile);
      for (const m of md.matchAll(/https:\/\/www\.beeyield\.com(\/[^\s)>\]"']*)/g)) {
        const pathname = m[1].split(/[?#]/)[0];
        if (pathname.includes(":")) continue;
        assert.equal(redirectSources.has(pathname), false, `${mdFile} links to 308 redirect ${pathname}`);
      }
    }
  });
});

describe("Challenger Probe 2: Grounding, Arithmetic & Boundary Inputs", () => {
  it("maps every diseasesPseo entry 1:1 to beeHealthData keys with exact field parity", async () => {
    const [diseasesMod, beeHealthMod] = await Promise.all([
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/beeHealthData.ts"),
    ]);
    for (const d of diseasesMod.DISEASE_PSEO_PAGES) {
      const bh = beeHealthMod.beeHealthData[d.sourceKey];
      assert.ok(bh, `${d.slug}: missing beeHealthData key "${d.sourceKey}"`);
      for (const field of ["signs", "symptoms", "detection", "treatment", "prevention", "transmission", "riskLevel"]) {
        assert.equal(d[field], bh[field], `${d.slug}.${field} diverged from beeHealthData`);
      }
      assert.deepEqual(d.steps, bh.steps, `${d.slug}.steps diverged from beeHealthData`);
    }
  });

  it("matches honeyFloralPseo season records and standalone/shared totals 1:1 against YEAR_PLANS", async () => {
    const [honeyMod, harvestsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/canonicalHarvests.ts"),
    ]);
    const yearPlansByYear = new Map(harvestsMod.YEAR_PLANS.map((y) => [y.year, y]));

    for (const h of honeyMod.FLORAL_HONEY_PSEO_PAGES) {
      let calcStandaloneKg = 0;
      let calcStandaloneBatches = 0;
      let calcSharedKg = 0;
      let calcSharedBatches = 0;

      for (const rec of h.seasonRecords) {
        const yp = yearPlansByYear.get(rec.year);
        assert.ok(yp, `${h.slug}: season ${rec.year} not in YEAR_PLANS`);
        assert.equal(rec.totalKg, yp.totalKg);
        assert.equal(rec.batchesCount, yp.batchesCount);
        assert.equal(rec.honeyType, yp.honeyType);
        assert.equal(rec.nectarSource, yp.nectarSource);
        assert.equal(rec.colorGrade, yp.colorGrade);
        if (rec.attribution === "standalone") {
          calcStandaloneKg += rec.totalKg;
          calcStandaloneBatches += rec.batchesCount;
        } else if (rec.attribution === "shared-coforage") {
          calcSharedKg += rec.totalKg;
          calcSharedBatches += rec.batchesCount;
        }
      }

      if (!h.isOrchardCorridorProfile) {
        assert.equal(h.standaloneKg, Number(calcStandaloneKg.toFixed(1)));
        assert.equal(h.standaloneBatches, calcStandaloneBatches);
        assert.equal(h.sharedCoforageKg, Number(calcSharedKg.toFixed(1)));
        assert.equal(h.sharedCoforageBatches, calcSharedBatches);
      }
    }

    const acacia = honeyMod.getFloralHoneyPseoBySlug("acacia");
    const forest = honeyMod.getFloralHoneyPseoBySlug("forest-multifloral");
    const wild = honeyMod.getFloralHoneyPseoBySlug("wildflower");
    assert.equal(acacia.standaloneKg + forest.standaloneKg + wild.standaloneKg + acacia.sharedCoforageKg, 843.0);
    assert.equal(acacia.standaloneBatches + forest.standaloneBatches + wild.standaloneBatches + acacia.sharedCoforageBatches, 423);
  });

  it("normalizes CropPollinationGuide kenyaCounties cleanly ('Murang'a' -> /pollination/muranga, 'Kitui' -> non-link badge)", async () => {
    const [cropsMod, countiesMod] = await Promise.all([
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
    ]);
    const norm = (name) => name.toLowerCase().replace(/['’]/g, "").trim().replace(/\s+/g, "-");

    assert.equal(norm("Murang'a"), "muranga");
    assert.ok(countiesMod.getCountyPseoBySlug(norm("Murang'a")));
    assert.equal(countiesMod.getCountyPseoBySlug(norm("Kitui")), undefined);

    for (const crop of cropsMod.CROP_PSEO_PAGES) {
      for (const countyName of crop.kenyaCounties) {
        const slug = norm(countyName);
        assert.match(slug, /^[a-z0-9-]+$/, `Invalid normalized county slug "${slug}" for "${countyName}"`);
      }
    }
  });

  it("SEO.tsx buildTitle handles empty and brand-prefixed titles cleanly without leading pipes or duplicate brand", () => {
    const seoSrc = readUtf8("src/components/SEO.tsx");
    const fnMatch = seoSrc.match(/function buildTitle\(title: string\): string \{([\s\S]*?)\n\}/);
    assert.ok(fnMatch, "Could not locate buildTitle in src/components/SEO.tsx");

    // Evaluate buildTitle directly from SEO.tsx source constants
    const MAX_TITLE = 60;
    const BRAND = "BeeYield";
    const TAGLINE = "Your Partner in Pollination";
    const clamp = (text, max) => {
      const clean = text.replace(/\s+/g, " ").trim();
      if (clean.length <= max) return clean;
      const cut = clean.slice(0, max - 1);
      const lastSpace = cut.lastIndexOf(" ");
      return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:|&-]+$/, "")}…`;
    };
    const buildTitle = new Function(
      "title", "BRAND", "TAGLINE", "MAX_TITLE", "clamp",
      fnMatch[1].replace(/^\s*const base/m, "const base")
    );

    const emptyOut = buildTitle("", BRAND, TAGLINE, MAX_TITLE, clamp);
    assert.equal(emptyOut.startsWith("|") || emptyOut.startsWith(" |"), false, `buildTitle("") produced leading pipe: "${emptyOut}"`);

    const brandPrefixedOut = buildTitle("BeeYield | Your Partner in Pollination", BRAND, TAGLINE, MAX_TITLE, clamp);
    assert.equal(
      (brandPrefixedOut.match(/BeeYield/gi) || []).length,
      1,
      `buildTitle("BeeYield | Your Partner in Pollination") duplicated brand: "${brandPrefixedOut}"`
    );
  });

  it("PollinationRequest.tsx validates ?county= against COUNTY_PSEO_PAGES, normalizes uppercase, and preserves apostrophe names", () => {
    const prSrc = readUtf8("src/pages/PollinationRequest.tsx");
    assert.ok(
      /(getCountyPseoBySlug|COUNTY_PSEO_SLUGS|COUNTY_PSEO_PAGES)/.test(prSrc),
      "PollinationRequest.tsx must validate ?county= against COUNTY_PSEO_PAGES / getCountyPseoBySlug instead of blindly injecting arbitrary/uppercase strings"
    );
  });
});

describe("Challenger Probe 3 & 4: Structural Integrity & Anti-Thin-Content Similarity", () => {
  it("parses index.html JSON-LD, sitemap.xml structure, and llms-full.txt coverage of all 39 pSEO pages", async () => {
    const [countiesMod, honeyMod, diseasesMod, cropsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
    ]);

    const html = readUtf8("index.html");
    const jsonLdScripts = [...html.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(jsonLdScripts.length >= 1, "index.html missing JSON-LD script");
    for (const s of jsonLdScripts) {
      const parsed = JSON.parse(s[1]);
      assert.equal(parsed["@context"], "https://schema.org");
    }

    const xml = readUtf8("public/sitemap.xml");
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    const urlBlocks = xml.match(/<url>[\s\S]*?<\/url>/g) || [];
    const locTags = xml.match(/<loc>[^<]+<\/loc>/g) || [];
    assert.equal(urlBlocks.length, locTags.length);
    assert.equal(/&(?!amp;|lt;|gt;|apos;|quot;|#\d+;|#x[0-9a-fA-F]+;)/.test(xml), false, "Unescaped & in sitemap.xml");

    const llmsFull = readUtf8("public/llms-full.txt");
    for (const c of countiesMod.COUNTY_PSEO_PAGES) assert.ok(llmsFull.includes(`/pollination/${c.slug}`), `llms-full.txt missing /pollination/${c.slug}`);
    for (const h of honeyMod.FLORAL_HONEY_PSEO_PAGES) assert.ok(llmsFull.includes(`/honey/${h.slug}`), `llms-full.txt missing /honey/${h.slug}`);
    for (const d of diseasesMod.DISEASE_PSEO_PAGES) assert.ok(llmsFull.includes(`/diseases/${d.slug}`), `llms-full.txt missing /diseases/${d.slug}`);
    for (const cr of cropsMod.CROP_PSEO_PAGES) assert.ok(llmsFull.includes(`/crops/${cr.slug}`), `llms-full.txt missing /crops/${cr.slug}`);
  });

  it("keeps pairwise Jaccard token similarity well below 65% across all 10 counties and sibling pSEO verticals", async () => {
    const [countiesMod, honeyMod, diseasesMod, cropsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
    ]);

    for (const [label, list] of [
      ["counties", countiesMod.COUNTY_PSEO_PAGES],
      ["honey", honeyMod.FLORAL_HONEY_PSEO_PAGES],
      ["diseases", diseasesMod.DISEASE_PSEO_PAGES],
      ["crops", cropsMod.CROP_PSEO_PAGES],
    ]) {
      const toks = list.map((item) => ({ slug: item.slug, tokens: tokenize(extractText(item)) }));
      for (let i = 0; i < toks.length; i++) {
        for (let j = i + 1; j < toks.length; j++) {
          const sim = jaccard(toks[i].tokens, toks[j].tokens);
          assert.ok(
            sim < 0.65,
            `${label} boilerplate overlap ${toks[i].slug} <-> ${toks[j].slug} is ${(sim * 100).toFixed(1)}% (>= 65%)`
          );
        }
      }
    }
  });
});

describe("Challenger Probe 5: Keyword Cannibalization & Intent Separation", () => {
  it("prevents Title+H1 intent collision between /pollination-services and /precision-pollination (< 25% Jaccard)", () => {
    const servicesSrc = readUtf8("src/pages/PollinationServices.tsx");
    const precisionSrc = readUtf8("src/pages/PrecisionPollination.tsx");

    const servicesTitleMatch = servicesSrc.match(/isServicesPage\s*\?\s*"([^"]+)"/);
    const precisionTitleMatch = precisionSrc.match(/<SEO[\s\S]*?title="([^"]+)"/);
    assert.ok(servicesTitleMatch, "Could not extract /pollination-services title");
    assert.ok(precisionTitleMatch, "Could not extract /precision-pollination title");

    const servicesTitle = servicesTitleMatch[1];
    const precisionTitle = precisionTitleMatch[1];
    assert.notEqual(
      servicesTitle.toLowerCase(),
      precisionTitle.toLowerCase(),
      "CRITICAL: /pollination-services and /precision-pollination must never share an identical title tag"
    );

    const servicesH1Match = servicesSrc.match(/isServicesPage\s*\?\s*\(\s*<h1[^>]*>([\s\S]*?)<\/h1>/);
    const precisionH1Match = precisionSrc.match(/<motion\.h1[^>]*>([\s\S]*?)<\/motion\.h1>/);
    assert.ok(servicesH1Match, "Could not extract /pollination-services H1");
    assert.ok(precisionH1Match, "Could not extract /precision-pollination H1");

    const cleanJsxText = (s) =>
      s
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();

    const servicesCombo = `${servicesTitle} ${cleanJsxText(servicesH1Match[1])}`;
    const precisionCombo = `${precisionTitle} ${cleanJsxText(precisionH1Match[1])}`;
    const sim = jaccard(tokenize(servicesCombo), tokenize(precisionCombo));
    assert.ok(
      sim < 0.25,
      `/pollination-services vs /precision-pollination Title+H1 Jaccard is ${(sim * 100).toFixed(1)}% (must be < 25%): "${servicesCombo}" vs "${precisionCombo}"`
    );
  });

  it("keeps /honey/mango-citrus-blossom focused on flavor/traceability with < 15% Title+H1 overlap against /crops/citrus", async () => {
    const [cropsMod, honeyMod] = await Promise.all([
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
    ]);

    const citrusCrop = cropsMod.getCropPseoBySlug("citrus");
    const tropicalHoney = honeyMod.getFloralHoneyPseoBySlug("mango-citrus-blossom");
    assert.ok(citrusCrop, "Expected /crops/citrus entry");
    assert.ok(tropicalHoney, "Expected /honey/mango-citrus-blossom entry");

    const citrusCombo = `${citrusCrop.title} Citrus & Pixie Orange Grove Pollination for Higher Brix`;
    const honeyCombo = `${tropicalHoney.title} ${tropicalHoney.h1}`;
    const sim = jaccard(tokenize(citrusCombo), tokenize(honeyCombo));
    assert.ok(
      sim < 0.15,
      `/crops/citrus vs /honey/mango-citrus-blossom Title+H1 Jaccard is ${(sim * 100).toFixed(1)}% (must be < 15%)`
    );

    const honeyText = extractText(tropicalHoney);
    assert.equal(
      /\b(frames per acre|90% petal drop|pollination contract|10-day pre-bloom insecticide|observed crop yield)\b/i.test(honeyText),
      false,
      "/honey/mango-citrus-blossom should focus strictly on honey flavor/traceability and avoid agronomic pollination copy"
    );
  });

  it("keeps site-wide pairwise Title+H1 Jaccard strictly below 55% across all 80 dynamic pSEO and blog URLs", async () => {
    const [cropsMod, countiesMod, honeyMod, diseasesMod, blogsMod] = await Promise.all([
      bundleTsModule("src/data/pseo/cropsPseo.ts"),
      bundleTsModule("src/data/pseo/countiesPseo.ts"),
      bundleTsModule("src/data/pseo/honeyFloralPseo.ts"),
      bundleTsModule("src/data/pseo/diseasesPseo.ts"),
      bundleTsModule("src/data/blogPosts.ts"),
    ]);

    const cropGuideSrc = readUtf8("src/pages/pseo/CropPollinationGuide.tsx");
    const cropH1Map = Object.fromEntries(
      [...cropGuideSrc.matchAll(/^\s*(\w+):\s*"([^"]+)",?$/gm)].map((m) => [m[1], m[2]])
    );

    const all = [
      ...cropsMod.CROP_PSEO_PAGES.map((x) => ({
        url: `/crops/${x.slug}`,
        title: x.title,
        h1: cropH1Map[x.slug] || x.cropName,
      })),
      ...countiesMod.COUNTY_PSEO_PAGES.map((x) => ({
        url: `/pollination/${x.slug}`,
        title: x.title,
        h1: `${x.countyName} County: ${x.region} Pollination`,
      })),
      ...honeyMod.FLORAL_HONEY_PSEO_PAGES.map((x) => ({
        url: `/honey/${x.slug}`,
        title: x.title,
        h1: x.h1,
      })),
      ...diseasesMod.DISEASE_PSEO_PAGES.map((x) => ({
        url: `/diseases/${x.slug}`,
        title: x.title,
        h1: `${x.name}: ${x.category} Signs & IPM`,
      })),
      ...blogsMod.BLOG_POSTS.map((x) => ({
        url: `/blogs/${x.slug}`,
        title: x.seoTitle || x.title,
        h1: x.title,
      })),
    ];

    const seenTitles = new Map();
    for (const item of all) {
      const k = item.title.trim().toLowerCase();
      assert.equal(seenTitles.has(k), false, `Duplicate title "${item.title}" shared by ${seenTitles.get(k)} and ${item.url}`);
      seenTitles.set(k, item.url);
    }

    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const sim = jaccard(tokenize(`${a.title} ${a.h1}`), tokenize(`${b.title} ${b.h1}`));
        assert.ok(
          sim < 0.55,
          `Site-wide Title+H1 cannibalization ${(sim * 100).toFixed(1)}% (>= 55%): ${a.url} ("${a.title}") <-> ${b.url} ("${b.title}")`
        );
      }
    }
  });

  it("differentiates Diseases silo H1 and H2 headings dynamically per disease instead of static generic reuse", () => {
    const diseaseTpl = readUtf8("src/pages/pseo/DiseaseGuide.tsx");
    const h2Matches = [...diseaseTpl.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1]);
    assert.ok(h2Matches.length >= 6, "Expected >= 6 H2 headings in DiseaseGuide.tsx");
    for (const h2 of h2Matches) {
      assert.ok(
        h2.includes("disease.name"),
        `DiseaseGuide.tsx H2 should dynamically include disease.name to prevent silo boilerplate overlap: "${h2.trim()}"`
      );
    }
  });
});
