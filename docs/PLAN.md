# BeeYield SEO, AEO, GEO, pSEO & Positioning Execution Plan (`/plan`)

**Last Updated:** 2026-12-21  
**Workspace:** `c:\Users\aggym\Downloads\Honey`  
**Companion Docs:** [SEO_RESEARCH_AUDIT.md](./SEO_RESEARCH_AUDIT.md) | [GOAL.md](./GOAL.md) | [PRD_SEO_01_AHREFS_SITE_AUDIT.md](./PRD_SEO_01_AHREFS_SITE_AUDIT.md) | [PRD_SEO_02_PSEO_HUBS.md](./PRD_SEO_02_PSEO_HUBS.md) | [PRD_SEO_03_AEO_GEO_DIGITAL_PR.md](./PRD_SEO_03_AEO_GEO_DIGITAL_PR.md)

---

## 1. Execution Strategy Overview

This plan translates the live-site and search landscape gaps documented in `docs/SEO_RESEARCH_AUDIT.md` into four sequential/parallel implementation waves that deliver Requirements **R1** (Positioning), **R2** (Research/Goal/Plan Docs), and **R3** (SEO/AEO/GEO/pSEO/Markdown Upgrades), followed by automated build, prerender, and post-deploy search engine verification.

---

## 2. Implementation Phases & File Mapping

### Phase 1 (Wave 1A): Root Positioning, Docs & Static Machine-Readable Files
- **Deliverables:**
  - `docs/SEO_RESEARCH_AUDIT.md`, `docs/GOAL.md`, `docs/PLAN.md` (R2).
  - `index.html`: Set `<title>BeeYield | Your Partner in Pollination</title>`, update `<meta name="description">`, `og:title`, `og:description`, `twitter:title`, `twitter:description` (`<= 160` chars), add `Organization.slogan` and update `Organization`/`WebSite` JSON-LD descriptions, keep `<meta name="keywords">` absent (R1).
  - `public/llms.txt`, `public/index.md`, `public/.well-known/mcp/server-card.json`: Feature `"Your partner in pollination"` in opening summaries and server descriptions, align all 2026 verified facts (`140+` hives, `105+` acres, `9-18%` yield lift, `21` live IoT units, `843.0 kg` / `423` batches, `2,500+` / `45,000` trees, `27.2%` icipe, `21.3%` PLOS ONE), and index all 4 pSEO hub verticals (R1, R3).

### Phase 2 (Wave 1B): Programmatic SEO (pSEO) Data & Page Templates
- **New P3 Vertical: Kenyan County Pollination Pages (`/pollination/:county`):**
  - `src/data/pseo/countiesPseo.ts`: 10 horticultural counties (`makueni`, `machakos`, `kiambu`, `muranga`, `meru`, `kirinyaga`, `nakuru`, `embu`, `kajiado`, `kilifi`), each with `>= 750` rendered words, unique Kibwezi logistics (`deploymentNotes`), `elevationRangeM`, `climateZone`, `peakBloomMonths`, `>= 3` `primaryCrops` in `CROP_PSEO_SLUGS`, 40-60 word `aeoAnswer`, and 4 unique FAQs.
  - `src/pages/pseo/CountyPollinationGuide.tsx`: Renders `Breadcrumbs`, `SEO` (`Service` + `AdministrativeArea` + `FAQPage` + `BreadcrumbList`), `[data-aeo-summary="true"]`, crops `<table>`, bloom calendar, BeeYield proof strip, `AuthoritativeSourcesStrip`, sibling county links, `PageFaqSection`, and `/pollination-request?county=<slug>` CTA.
- **New P4 Vertical: Single-Origin & Floral Honey Pages (`/honey/:floral`):**
  - `src/data/pseo/honeyFloralPseo.ts`: 4 floral verticals (`acacia`, `forest-multifloral`, `wildflower`, `mango-citrus-blossom`) derived purely from `YEAR_PLANS` in `src/data/canonicalHarvests.ts` (without importing `jspdf`-dependent modules, and without double-counting `2024` `"Wildflower & Acacia"` or fabricating standalone mango-only kg), each `>= 600` words with 4 FAQs.
  - `src/pages/pseo/FloralHoneyGuide.tsx`: Renders `Breadcrumbs`, `SEO` (`Product` + `Offer` in KES + `FAQPage` + `BreadcrumbList`), `[data-aeo-summary="true"]`, `YEAR_PLANS` harvest ledger `<table>`, 50/50 rule & `<35 °C` / `<18%` moisture breakdown, pack pricing (`250g KES 250`, `500g KES 500`, `1kg KES 1,000`) linking to `/shop` and `/traceability`, sibling links, `AuthoritativeSourcesStrip`, and `PageFaqSection`.
- **Expand P2 (`/diseases/:slug`) & Cross-Link P1 (`/crops/:slug`):**
  - `src/data/pseo/diseasesPseo.ts`: Expand from 10 to **15** guides strictly grounded in `src/data/beeHealthData.ts`, each `>= 700` words with 4 FAQs.
  - `src/pages/pseo/CropPollinationGuide.tsx`: Normalize county slugs (`"Murang'a"` -> `"muranga"`) via `getCountyPseoBySlug()`, linking matching P3 counties to `/pollination/:county` and keeping unmapped counties as plain badges; clean natural H1 wording.
  - `src/pages/pseo/DiseaseGuide.tsx`: Ensure clean metadata bounds and `"Your partner in pollination"` consistency where appropriate.

### Phase 3 (Wave 2): Global `SEO.tsx`, Public Page Positioning & P3/P4 Hub Grids
- **`src/components/SEO.tsx`:** Update `DEFAULT_DESCRIPTION` (`<= 160` chars) with `"Your partner in pollination"`, and handle `title="Your Partner in Pollination"` cleanly in `buildTitle()` so `/` outputs `"Your Partner in Pollination | BeeYield"` without tagline duplication.
- **Key Public Pages (22 files):**
  - Update `<SEO>` titles (`<= 60` chars, zero `…` truncation on `/blogs`), descriptions (`<= 160` chars, zero `…` truncation on `Media.tsx`, `WhatsAppOnboarding.tsx`, `BeeCalculatorSuite.tsx`), and hero/lead positioning copy so `"Your partner in pollination"` appears across all key commercial, technology, honey, and company pages.
  - `src/pages/PrecisionPollination.tsx`: Add semantic county pollination hub grid linking to all 10 `/pollination/:county` pages.
  - `src/pages/HoneyLanding.tsx`: Add semantic floral origin hub grid linking to all 4 `/honey/:floral` pages.
  - `src/pages/CropsWePollinate.tsx` & `src/pages/Diseases.tsx`: Verify semantic `<Link>` coverage to all 10 `/crops/:slug` and 15 `/diseases/:slug` guides (click depth `<= 2` from hubs).

### Phase 4 (Wave 3): Routing, Rewrites, Generators & Prerender Parity
- **`src/main.tsx`:** Register lazy-loaded routes `/pollination/:county` (`CountyPollinationGuide`) and `/honey/:floral` (`FloralHoneyGuide`).
- **`vercel.json`:** Add `"/pollination/:county"` and `"/honey/:floral"` rewrites to `"/index.html"` before the `/app.html` catch-all rule while preserving existing 308 redirects (`/tools`, `/ourstory`, `/our-story`, `/pandamiti`, `/commitment`, `/sdg`, `/learn`) and 200 aliases (`/verify`, `/pollination-solutions`).
- **`scripts/generate-geo-seo.mjs`:**
  - Load `blogPosts.ts`, `cropsPseo.ts`, `diseasesPseo.ts`, `countiesPseo.ts`, and `honeyFloralPseo.ts` dynamically via `esbuild.build({ bundle: true, ... })` with `@/` alias resolution and asset/CSS stubs.
  - Exclude all 308 redirects (`/tools`, `/our-story`) and non-canonical aliases (`/verify`, `/pollination-solutions`) from `STATIC_ROUTES` in `public/sitemap.xml`.
  - Compute deterministic per-route `lastmod` via `git log -1 --format=%cs -- <files>` with `2026-12-21` fallback so repeated runs are byte-identical.
  - Update `buildLlmsFullTxt()` to feature `"Your partner in pollination"` and index all 4 pSEO verticals; regenerate `public/sitemap.xml` and `public/llms-full.txt`.
- **`scripts/prerender.mjs`:** Resolve all canonical static routes + HTTP 200 aliases + `blogPosts.ts` + all 4 pSEO verticals dynamically; enforce `data-seo-ready="1"`, single `<h1>`, and matching `<link rel="canonical">` in `PRERENDER_STRICT=1`.

---

## 3. Verification & Quality Gates

Execute sequentially after implementation in `c:\Users\aggym\Downloads\Honey` (`$env:NODE_OPTIONS="--max-old-space-size=4096"`):

1. **TypeScript Gate:** `npx tsc --noEmit` -> exit `0`.
2. **ESLint Gate:** `npx eslint` on all touched/created `.ts`/`.tsx` files -> 0 errors, 0 warnings.
3. **GEO/SEO Generator Idempotency:** Run `node scripts/generate-geo-seo.mjs` twice; assert exit `0` and byte-identical `public/sitemap.xml` & `public/llms-full.txt`.
4. **Production Bundle Build:** `npx vite build` -> exit `0`.
5. **Strict Prerender Smoke Gate:**
   `$env:PRERENDER_STRICT="1"; $env:PRERENDER_ROUTES="/,/pollination/makueni,/honey/acacia,/crops/mangoes,/diseases/varroa-destructor"; node scripts/prerender.mjs` -> exit `0`, verifying `data-seo-ready="1"`, single `<h1>`, and canonical URL in `dist/*/index.html`.
6. **Automated Audit Suite:** `node --test tests/seo-aeo-geo-pseo.test.mjs` -> exit `0` (verifies R1 positioning, R2 docs, metadata <= 60 / <= 160 bounds, canonical sitemap hygiene, pSEO anti-thin-content floors, 0 AI-slop, and 0 literal em/en dashes in new/edited blocks).

---

## 4. Post-Deploy Search & AI Citation Workflow

1. **Full Production Prerender:** Ensure Vercel build executes `node scripts/generate-geo-seo.mjs` and `PRERENDER_STRICT=1 node scripts/prerender.mjs`, then verify `curl -s` against `/`, `/pollination/makueni`, `/honey/acacia`, `/blogs`, `/llms.txt`, `/llms-full.txt`, and `/sitemap.xml`.
2. **Google Search Console:** Submit updated `https://www.beeyield.com/sitemap.xml`, inspect `/pollination/makueni`, `/honey/acacia`, `/crops/mangoes`, and `/diseases/varroa-destructor` via URL Inspection, and monitor Rich Results (`FAQPage`, `BreadcrumbList`, `Product`, `Service`).
3. **Bing Webmaster Tools & IndexNow:** Submit updated canonical URLs via `POST https://api.indexnow.org/indexnow` so Bing, Microsoft Copilot, and ChatGPT Search pick up the new positioning and 39+ pSEO pages immediately.
4. **Ahrefs & AI Visibility Tracking:** Run Site Audit (target Health Score >= 95/100, 0 redirect/canonical issues), track the 25-prompt panel in Brand Radar / Otterly.AI, and launch the two Digital PR link-magnet studies specified in `PRD_SEO_03_AEO_GEO_DIGITAL_PR.md`.
