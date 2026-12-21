# BeeYield SEO, AEO, GEO, pSEO & Positioning Goal (`/goal`)

**Last Updated:** 2026-12-21  
**Workspace:** `c:\Users\aggym\Downloads\Honey`  
**Live Target:** `https://www.beeyield.com/`  
**Companion Docs:** [SEO_RESEARCH_AUDIT.md](./SEO_RESEARCH_AUDIT.md) | [PLAN.md](./PLAN.md) | [PRD_SEO_MASTER_INDEX.md](./PRD_SEO_MASTER_INDEX.md)

---

## 1. Primary Brand & Positioning Goal

Make **"Your partner in pollination"** the unmistakable, consistent positioning phrase for **BeeYield** across every search snippet, social preview card, structured JSON-LD entity graph, LLM directory (`llms.txt`, `llms-full.txt`, `index.md`, MCP server card), and commercial grower journey, anchored directly to BeeYield's three verified pillars:

1. **Precision Pollination:** Frames-per-acre hive deployment (**140+ active managed Langstroth hives**, **105+ acres** pollinated across mangoes Apple & Ngowe, avocado, citrus, oranges, sunflower, beans, maize, and vegetables, observing **9-18% crop yield increases**).
2. **Connected Hives & Bee Health AI:** **21 live IoT units in Makueni** (**20 Apisense VitalSensors** + **1 BeeYield PLIP** cellular station with **2 Intelligent Hives** load-cell scales), **BeeVision / BeeHealthAI v2.0** & **FrameSense 4.9 mm** calibrated for *Apis mellifera scutellata*, **BeeSound Edge Acoustics v4.1**, and **Ceba AI** (English, Kiswahili, Finnish), addressing **27.2%** seasonal colony losses in Kenya (*icipe*, 2023/24) and **21.3%** across 9 Sub-Saharan African countries (*PLOS ONE*, 2022/23).
3. **Pure QR-Traceable Raw Kenyan Honey (HoneyTrace):** **843.0 kg** harvested across **423 verified batches** (2020-2026), cold-extracted below **35 °C**, **<18% moisture** (**16.8%** 2026 avg), **50/50 Ethical Harvest Rule**, KES 1,000/kg retail benchmark (`250g @ KES 250`, `500g @ KES 500`, `1kg @ KES 1,000`), alongside **Project Panda Miti** (**2,500+ trees planted** toward **45,000**, ~**3.0 tonnes CO2/year**).

---

## 2. Quantitative SEO, AEO, GEO & pSEO Objectives

### A. Positioning & Metadata Compliance (R1)
| Objective | Baseline (2026-12-21) | Target State |
|---|---|---|
| `"Your partner in pollination"` in root `index.html`, `llms.txt`, `llms-full.txt`, `index.md`, `server-card.json` | Missing from `index.html`, `llms.txt`, `index.md`, `server-card.json` | **100% present** (plus `Organization.slogan` & `WebSite.description`) |
| `"Your partner in pollination"` across key public pages (`SEO.tsx` + metadata/copy) | Truncated out of `buildTitle()` whenever base title > 19 chars; absent from most descriptions | **100% of key public pages** feature `"Your partner in pollination"` in description/positioning and `/` renders `"Your Partner in Pollination \| BeeYield"` |
| Title & meta description truncation (`…`) | `/blogs` title & `Media`, `WhatsAppOnboarding`, `BeeCalculatorSuite` descriptions exceed 60 / 160 chars | **0 truncated titles (`<= 60` chars)** and **0 truncated descriptions (`<= 160` chars)** |

### B. Technical SEO & Prerender Hygiene
| Objective | Baseline (2026-12-21) | Target State |
|---|---|---|
| Prerendered HTML (`data-seo-ready="1"`, single `<h1>`, matching canonical) | Unimplemented `/pollination/:county` & `/honey/:floral` serve 20,413B SPA `#splash` shell | **100% of public + pSEO routes** prerender cleanly with `PRERENDER_STRICT=1` |
| Sitemap canonical hygiene (`public/sitemap.xml`) | Contains 308 redirect `/tools` & `/our-story` and non-canonical aliases (`/verify`, `/pollination-solutions`) | **0 redirecting URLs** and **0 non-canonical aliases**; deterministic git `lastmod` |
| Click depth & orphan rate | Missing P3/P4 spokes & cross-links | **Max click depth <= 3**; **0 orphan indexable pages** |

### C. Programmatic SEO (pSEO) Scale & Quality Gate (R3)
| Vertical | Route Pattern | Baseline Count | Target Count | Anti-Thin-Content Floor |
|---|---|---:|---:|---|
| **P1: Crop Pollination Guides** | `/crops/:slug` | 10 | **10** (cross-linked to P3 counties) | >= 800 words, `targetFPA`, >= 4 FAQs |
| **P2: Bee Disease & Pest Diagnostics** | `/diseases/:slug` | 10 | **15** (backed by `beeHealthData.ts`) | >= 700 words, `scientificName`, `steps[]`, >= 4 FAQs |
| **P3: County Pollination Pages** | `/pollination/:county` | 0 (SPA splash) | **10 Kenyan counties** | >= 750 words, >= 3 `primaryCrops`, unique Kibwezi logistics, >= 4 FAQs |
| **P4: Single-Origin & Floral Honey** | `/honey/:floral` | 0 (SPA splash) | **4 floral origins** | >= 600 words, non-double-counted `YEAR_PLANS` totals, KES offers, >= 4 FAQs |
| **Total Indexable pSEO Pages** | 4 verticals | **20** | **39+** | **100% pass automated quality & `FAQPage` 1:1 parity gates** |

### D. AEO, GEO & Growth KPIs (30 / 60 / 90 Days Post-Deploy)
| KPI | Day 0 | 30-Day Target | 60-Day Target | 90-Day Target | Measurement |
|---|---:|---:|---:|---:|---|
| **Non-Branded Organic Impressions** | Baseline | **+25%** | **+65%** | **+120%** | Google Search Console |
| **Non-Branded Organic Clicks** | Baseline | **+15%** | **+45%** | **+90%** | Google Search Console |
| **County & Crop Top-10 Rankings** | Branded only | **5+ county/crop terms** | **12+ terms** | **20+ terms** | GSC + Ahrefs Rank Tracker |
| **AI Answer Engine Citation Share** (25-prompt panel) | Branded summary only | **>= 8%** (2+ prompts) | **>= 16%** (4+ prompts) | **>= 28%** (7+ prompts) | Ahrefs Brand Radar / Otterly.AI |
| **ChatGPT / Perplexity Positioning Accuracy** | Omits `"Your partner in pollination"` | **>= 50%** branded runs | **>= 80%** branded runs | **>= 95%** branded runs | Prompt Panel Audit |
| **Referring Domains (Dofollow, DR >= 20)** | Baseline | **+8-12** | **+20-25** | **+35-50** | Ahrefs Referring Domains |

---

## 3. Non-Negotiable Editorial & Truth Guardrails

1. **Zero invented metrics:** All figures must reconcile verbatim to `src/data/` (`YEAR_PLANS` = 843.0 kg / 423 batches; 140+ hives; 105+ acres; 9-18% yield lift; 21 live IoT units; 2,500+ / 45,000 trees; ~3.0 tonnes CO2/year) or cited peer-reviewed studies (*icipe* 27.2%, *PLOS ONE* 21.3%).
2. **No double-counting or synthetic floral splits:** In `/honey/:floral`, `2024` (`250.0 kg / 125 batches`, `"Wildflower & Acacia"`) is explicitly marked as co-foraged, and `mango-citrus-blossom` documents its orchard nectar corridor role across the `843.0 kg` ledger rather than fabricating a standalone mango-only kg total.
3. **Zero AI-slop buzzwords & zero dark UI surfaces:** Maintain the repository's light-surface palette (`#F9F7F2`, `#FFF9F0`, `#FAFAF8`, `#FFFFFF`) and clean, direct agronomy prose.
4. **1:1 Schema-DOM parity:** Every `FAQPage` item and `BreadcrumbList` item emitted in JSON-LD must render visibly in the DOM.
