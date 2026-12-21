# BeeYield SEO, AEO, GEO, pSEO & Positioning Research Audit

**Audit Date:** 2026-12-21  
**Live Target:** `https://www.beeyield.com/`  
**Workspace:** `c:\Users\aggym\Downloads\Honey`  
**Companion Docs:** [GOAL.md](./GOAL.md) | [PLAN.md](./PLAN.md) | [PRD_SEO_MASTER_INDEX.md](./PRD_SEO_MASTER_INDEX.md)

---

## 1. Executive Summary

Live HTTP/HTML inspection (Googlebot User-Agent, 2026-12-21) and search-landscape analysis show that BeeYield's core public pages are cleanly prerendered (`data-seo-ready="1"`), structured with JSON-LD, and indexed for branded and IoT queries. However, **four concrete gaps** limit positioning consistency and non-branded organic/AI visibility:

1. **Unimplemented pSEO Verticals Return the SPA Splash Shell Live:** `/pollination/makueni` and `/honey/acacia` return HTTP `200` with the unrendered `20,413B` `SPLASH` shell (`id="splash"`, `data-seo-ready` absent, generic homepage title) because `PRD_SEO_02` P3 (`/pollination/:county`) and P4 (`/honey/:floral`) are not yet wired.
2. **Positioning Phrase `"Your partner in pollination"` Is Missing Across Key Surfaces:** Live `/llms.txt` (`5,833B`), `/index.md` (`5,592B`), `/.well-known/mcp/server-card.json` (`2,919B`), `index.html` metadata/JSON-LD descriptions, and almost all page `<SEO>` titles/descriptions omit `"Your partner in pollination"`. Furthermore, `SEO.tsx` `buildTitle()` drops `" - Your Partner in Pollination"` whenever a page's base title exceeds `19` characters, causing `/` to render `"Precision Pollination & Traceable Honey | BeeYield"`.
3. **Metadata Truncation & Sitemap Canonical Drift:** Live `/blogs` renders a truncated title (`Field Agronomy & Pollination Blog | Protecting… | BeeYield`), while `Media.tsx` (`168` chars), `WhatsAppOnboarding.tsx` (`168` chars), and `BeeCalculatorSuite.tsx` (`166` chars) exceed `MAX_DESCRIPTION = 160`. In addition, `sitemap.xml` includes 308-redirected routes (`/tools`, `/our-story`) and non-canonical aliases (`/verify`, `/pollination-solutions`).
4. **Non-Branded Commercial Query Gap:** Branded queries surface `beeyield.com` alongside Innovation Bridge and Apisense partner summaries, whereas non-branded commercial queries (`"precision pollination Kenya mango avocado hives per acre"`) are led by `africanbeekeepers.co.ke`, `farmbizafrica.com`, `farmerstrend.co.ke`, `agrobee.net`, `fpeak.org`, and `icipe.org`.

---

## 2. Live `https://www.beeyield.com/` Endpoint Audit (2026-12-21)

Verified with Googlebot User-Agent against production `https://www.beeyield.com/`:

| Endpoint | HTTP | Live Size | Prerendered (`data-seo-ready="1"`) | Splash Fallback | `"Your partner in pollination"` in Core Copy/Meta | Live `<title>` / Observation |
|---|---:|---:|:---:|:---:|:---:|---|
| `/` | `200` | `123,865B` | Yes | No | Only `og:site_name` / fallback `<h1>` | `Precision Pollination & Traceable Honey \| BeeYield` (drops tagline) |
| `/precision-pollination` | `200` | `110,763B` | Yes | No | Absent in meta/lead | `Precision Pollination & Frames-Per-Acre Model \| BeeYield` |
| `/blogs` | `200` | `192,726B` | Yes | No | Absent | `Field Agronomy & Pollination Blog \| Protecting… \| BeeYield` (truncated `…`) |
| `/crops/mangoes` | `200` | `88,446B` | Yes | No | Absent | `Mango Pollination Guide: Hives & FPA \| BeeYield` |
| `/diseases/varroa-destructor` | `200` | `88,834B` | Yes | No | Absent | `Varroa Destructor: Signs, Testing & IPM \| BeeYield` |
| `/pollination/makueni` | `200` | `20,413B` | **No** | **Yes (`#splash`)** | Absent | `BeeYield \| Precision Pollination & Traceable Honey` (unrendered SPA shell) |
| `/honey/acacia` | `200` | `20,413B` | **No** | **Yes (`#splash`)** | Absent | `BeeYield \| Precision Pollination & Traceable Honey` (unrendered SPA shell) |
| `/llms.txt` | `200` | `5,833B` | n/a | No | **No** | Lags local repo; lacks P3/P4 pSEO hubs & positioning tagline |
| `/index.md` | `200` | `5,592B` | n/a | No | **No** | Lags local repo; lacks P3/P4 pSEO hubs & positioning tagline |
| `/.well-known/mcp/server-card.json` | `200` | `2,919B` | n/a | No | **No** | Generic server description; omits positioning & proof metrics |
| `/sitemap.xml` | `200` | `12,950B` | n/a | No | n/a | Lists `/pollination-solutions`, `/verify`, `/tools`, `/our-story`; lacks P3/P4 URLs |

---

## 3. Codebase & Technical Hygiene Findings

1. **`SEO.tsx` Title Budget (`MAX_TITLE = 60`):**
   - `TAGLINE = "Your Partner in Pollination"` makes `" | BeeYield - Your Partner in Pollination"` `41` characters long, leaving only `19` characters for any base title.
   - Updating `PollinationServices.tsx` (`/`) to `title="Your Partner in Pollination"` produces `"Your Partner in Pollination | BeeYield"` (`38` chars `<= 60`) once `buildTitle()` handles that base string without duplicating the tagline.
2. **Description Overruns (`MAX_DESCRIPTION = 160`):**
   - `Media.tsx` (`168` chars), `WhatsAppOnboarding.tsx` (`168` chars), and `BeeCalculatorSuite.tsx` (`166` chars) trigger ellipsis truncation in `clamp()`.
3. **Sitemap & Redirect Hygiene (`vercel.json` vs. `scripts/generate-geo-seo.mjs` & `scripts/prerender.mjs`):**
   - `vercel.json` permanently redirects (`permanent: true`, HTTP `308`) `/ourstory` -> `/about`, `/our-story` -> `/about`, `/tools` -> `/technology`, `/pandamiti` -> `/panda-miti`, `/commitment` -> `/esg`, `/sdg` -> `/esg`, and `/learn` -> `/blogs`.
   - `STATIC_ROUTES` in `generate-geo-seo.mjs` and `prerender.mjs` must exclude 308 redirects (`/tools`, `/our-story`) and non-canonical aliases (`/verify`, `/pollination-solutions`) from `public/sitemap.xml` while retaining HTTP 200 crawler parity where aliases are still mounted.
   - `generate-geo-seo.mjs` uses `transformSync` without bundling `@/` aliases; switching to `esbuild.build({ bundle: true, ... })` allows dynamic loading of `blogPosts.ts` and all 4 pSEO datasets (`cropsPseo.ts`, `diseasesPseo.ts`, `countiesPseo.ts`, `honeyFloralPseo.ts`), plus git-backed deterministic `lastmod`.
4. **pSEO Vertical Depth & Cross-Linking:**
   - `src/data/pseo/diseasesPseo.ts` covers `10` of `46` core condition entries in `src/data/beeHealthData.ts` (opportunity to expand to `15` high-intent East African guides).
   - `src/pages/pseo/CropPollinationGuide.tsx` displays `kenyaCounties` as unlinked badges rather than cross-linking valid P3 county slugs (`/pollination/makueni`, `/pollination/muranga`, etc.) and renders pluralized H1s (`"Mangoes Pollination Guide"`).
   - `src/pages/PrecisionPollination.tsx` and `src/pages/HoneyLanding.tsx` lack semantic hub grids linking to `/pollination/:county` and `/honey/:floral`.

---

## 4. Search Landscape & AI Visibility Findings

| Query Segment | Current SERP / AI Landscape | Opportunity for BeeYield |
|---|---|---|
| **Branded, IoT & Traceability** (`"BeeYield pollination Kenya honey IoT"`) | Surfaces `beeyield.com`, `innovationbridge.info`, and `pollenpatrollers.com`. AI answers cite Kibwezi HQ, 9-18% yield lift, Apisense VitalSensors, 50/50 rule, and QR honey, **but omit `"Your partner in pollination"`**. | Embed `"Your partner in pollination"` in `index.html`, `llms.txt`, `llms-full.txt`, `index.md`, `server-card.json`, and all page `<SEO>` descriptions so every crawl and RAG snapshot carries the positioning verbatim. |
| **Non-Branded Commercial Pollination** (`"precision pollination Kenya mango avocado hives per acre"`) | Dominated by `africanbeekeepers.co.ke`, `farmbizafrica.com`, `farmerstrend.co.ke`, `agrobee.net`, `fpeak.org`, `icipe.org`, and `greenlife.co.ke`. | Launch 10 county-specific `/pollination/:county` guides with Kibwezi logistics, FPA stocking tables, and `Service` + `AdministrativeArea` schema cross-linked to `/crops/:slug`. |
| **Raw Kenyan Honey & Provenance** | High consumer concern over sugar-syrup adulteration; minimal verified batch-level transparency among local brands. | Launch 4 `/honey/:floral` guides (`acacia`, `forest-multifloral`, `wildflower`, `mango-citrus-blossom`) grounded in the `843.0 kg / 423 batches` ledger (`YEAR_PLANS`), KES pricing (`Product`/`Offer`), and `/traceability` QR proof. |
| **East African Bee Health** | High grower and beekeeper search demand around *Varroa*, foulbrood, small hive beetle, wax moth, and absconding (`27.2%` icipe seasonal loss benchmark). | Expand `/diseases/:slug` from 10 to 15 guides backed by `beeHealthData.ts`, COLOSS BEEBOOK thresholds, and Tier 1 IoT/AI screening links (`/technology`). |

---

## 5. Pillar Scorecard (Pre-Upgrade Baseline vs. Target)

| Pillar | Baseline Status | Key Gap Identified | Upgrade Target |
|---|---|---|---|
| **Traditional SEO** | Yellow-Green | `/blogs` title truncation, 3 over-length descriptions, 308/alias URLs in `sitemap.xml`, missing P3/P4 routes | 0 truncated titles/descriptions, canonical-only `sitemap.xml`, git `lastmod` |
| **AEO (Answer Engine Optimization)** | Yellow | Missing atomic 40-60 word `[data-aeo-summary]` blocks on county/floral pages; positioning absent in meta snippets | Atomic AEO answers + 1:1 `FAQPage` parity across 39+ pSEO pages and 20+ core pages |
| **GEO (Generative Engine Optimization)** | Yellow | `llms.txt`, `index.md`, `server-card.json` omit `"Your partner in pollination"` and P3/P4 verticals; live files lag repo | Synced `"Your partner in pollination"` positioning, canonical 2026 metrics, and 4 pSEO hubs across all machine-readable assets |
| **pSEO (Programmatic SEO)** | Yellow | P1 (10 crops) & P2 (10 diseases) live; P3 (`/pollination/:county`) & P4 (`/honey/:floral`) serve SPA `#splash` | 10 crops + 15 diseases + 10 counties + 4 floral origins (`39+` non-thin pages, `>= 600-800` words each) |
| **`llms.txt` & Markdown** | Yellow | Omitted tagline and P3/P4 hubs; `llms-full.txt` generator lacked dynamic pSEO dataset loading | Full alignment across `llms.txt`, `llms-full.txt`, `index.md`, and `server-card.json` |
