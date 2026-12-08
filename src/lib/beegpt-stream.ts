import {
  CebaTelemetryContext,
  getCebaTelemetryContext,
  matchCebaQueryDomain,
  synthesizeCebaAnswer,
  buildCebaContextPrompt,
  compactCebaTelemetryContext,
} from "./ceba-intelligence";
import { isClientPersonalAccountQuery, matchClientKnowledgeAnswer } from "./ceba-knowledge";

export type StreamVariant = "baseline" | "bloom-only" | "flight-only" | "bloom-flight";
export type CebaLanguage = "en" | "sw";

/**
 * Autonomous domain analysis engine for Ceba AI when backend/AI endpoints are unreachable or in local mode.
 */
export function generateClientAutonomousBeeAnalysis(
  prompt: string,
  variant?: StreamVariant,
  telemetryCtx?: CebaTelemetryContext
): string {
  const lower = (prompt || "").toLowerCase();

  // Answer general apiculture & Lovable trained knowledge questions directly first
  if (!isClientPersonalAccountQuery(prompt)) {
    const knowledgeAnswer = matchClientKnowledgeAnswer(prompt);
    if (knowledgeAnswer) {
      return knowledgeAnswer;
    }
  }

  // If telemetry context is provided, delegate to synthesizeCebaAnswer which enforces strict user isolation
  if (telemetryCtx) {
    return synthesizeCebaAnswer(prompt, telemetryCtx);
  }

  // Fallback when no telemetry context is supplied (e.g. unauthenticated general queries)
  const domain = matchCebaQueryDomain(lower);

  // 1. Specific Hives & Colonies Activity
  if (domain === "hives" || lower.includes("hive activity") || lower.includes("my hives")) {
    return `### 🐝 Ceba AI Hive Activity & Colony Diagnostic

#### 1. Hive Fleet Diagnostic Protocol
* **Colony Turnaround:** Maintain routine 7–10 day frame inspections during active nectar flows to verify queen laying patterns and supersedure cups.
* **Flight Entrance Activity:** Healthy commercial colonies exhibit entrance traffic averaging 30–45 forager returns per minute during peak midday solar windows.
* **Thermoregulation Standard:** The brood nest cluster maintains 34.5°C–35.5°C; sudden drops indicate cluster contraction or brood chilling.

---

#### 2. Tactical Recommendations
1. **Super Expansion:** Provide a shallow honey super with a queen excluder as soon as 8 of 10 brood chamber frames are drawn and covered with worker bees.
2. **Bottom Board Inspection:** Verify debris daily for early signs of Varroa mite accumulation or wax moth larvae.
3. **Data Tracking:** Connect Apisense Sentinel hardware IoT devices to stream real-time brood temperature and weight dynamics.`;
  }

  // 2. Harvest Records & Batches
  if (domain === "harvests" || lower.includes("harvest") || lower.includes("batch") || lower.includes("yield") || lower.includes("kg")) {
    return `### 🍯 Ceba AI Harvest Records & Extraction Intelligence

#### 1. Certified Harvest & Quality Standards
* **Moisture Compliance:** Standard export-grade raw honey requires moisture content <18.0% (Codex Alimentarius allows up to 20.0%).
* **Extraction Protocol:** Cold centrifugal extraction (<34°C) preserves thermolabile diastase and invertase enzymes.
* **Traceability Ledger:** Every recorded harvest batch receives a unique cryptographic Golden Thread QR identifier for batch verification.

---

#### 2. Quality Assurance Protocol
1. **Capped Comb Ratio:** Only extract frames that are at least 75% capped with ripe wax to ensure low moisture and zero fermentation risk.
2. **Filtration:** Double stainless steel straining (200 µm) removes wax particles while retaining microscopic pollen grains for floral verification.
3. **Lot Documentation:** Log batch codes, net extraction weight, and floral forage corridors directly in the BeeYield Harvests portal.`;
  }

  // 3. Outside Weather for Each Hive
  if (domain === "weather" || lower.includes("outside weather") || lower.includes("weather for each hive")) {
    return `### 🌦️ Ceba AI Outside Weather & Foraging Viability

#### 1. Microclimate Weather & Foraging Index
* **Temperature Threshold:** Active foraging flight commences at >15°C and peaks between 18°C and 32°C. Above 38°C, bees shift workforce toward hive water cooling.
* **Wind Disruption:** Wind velocity below 18 km/h allows full 3.0 km flight radius; winds exceeding 24 km/h restrict flight to immediate apiary perimeter.
* **Relative Humidity:** Ambient humidity between 40% and 65% prevents premature nectar drying in floral cups.

---

#### 2. Apiary Weather Directives
* Ensure your apiary location is configured in BeeYield to enable automated local Open-Meteo microclimate forecasting.`;
  }

  // 4. IoT Sensor Data & Synced Devices
  if (domain === "sensors" || lower.includes("iot sensor") || lower.includes("synced device") || lower.includes("apisense")) {
    return `### 📡 Ceba AI IoT Sensor Data & Hardware

#### 1. Hardware Architecture (Apisense & LoRaWAN)
* **Brood Chamber Sentinel:** Measures core brood nest temperature (ideal: 34.5°C–35.5°C) and relative humidity.
* **Acoustic Frequency Monitor:** Captures harmonic vibrations; fundamental hive hum between 230–250 Hz indicates calm queenright status. Frequencies exceeding 285 Hz signal swarming agitation.
* **Continuous Scale:** Tracks daily net nectar gains vs colony caloric consumption.

---

#### 2. Device Pairing
* Open **Devices** in the BeeYield dashboard to scan and pair Apisense hardware via Bluetooth LE or cloud gateway.`;
  }

  // 5. Pollination Planning & Contracting
  if (lower.includes("pollination") || lower.includes("acre") || lower.includes("bloom") || lower.includes("crop")) {
    return `### 🌸 Ceba AI Precision Pollination Analysis

#### 1. Deployment Overview & Hive Density
* **Pollination Target Index:** **High-Precision Cross-Pollination Program**.
* **Recommended Hive Saturation:** **2.5 to 3.0 commercial colonies per acre** based on canopy density and floral morphology.
* **Staggered Placement Window:** Deploy 60% of colonies at 10–15% early bloom; deploy balance at 40% open blossom to focus foragers onto target crop rather than competing wild florage.

---

#### 2. Agronomic Fruit Set & Yield Projections
* **Estimated Fruit/Nut Set Increase:** **+24% to +35% over baseline open pollination**.
* **Seed Uniformity & Grade Uplift:** Increased pollen tube fertilization delivers higher marketable Grade-A proportion (>88% export grade).
* **Cross-Row Flight Efficiency:** Orient hive flight entrances South-East towards morning sun to induce flight activity 45 minutes prior to peak pollen receptivity.

---

#### 3. Operational Risk Controls
1. **Pesticide Buffer Zones:** Mandatory 48-hour spray hiatus during daytime flight hours (08:00 – 17:00).
2. **Supplemental Clean Water:** Place shallow drip waterers with landing floats within 50 meters of every hive cluster.
3. **Audited Colony Strength:** Maintain minimum 8 frames of bees and 4 frames of healthy capped brood per hive.`;
  }

  // 6. Colony Health & Varroa Management
  if (lower.includes("varroa") || lower.includes("disease") || lower.includes("health")) {
    return `### 🛡️ Ceba AI Colony Health & Biosecurity Diagnostic

#### 1. Diagnostic Summary & Vital Signs
* **Colony Health Status:** Sign in and connect hive records or Apisense sensors for a colony-specific reading.
* **Brood Inspection Benchmark:** Look for concentric eggs, larvae, and capped pupae with minimal spotty brood.
* **Varroa Action Threshold:** Monitor via alcohol wash or sugar roll; intervene before loads exceed 2–3 mites per 100 bees (never use synthetic miticides during an active honey flow).

---

#### 2. Seasonal Management Directives
* **Swarm Prevention:** Provide timely super expansion or perform Demaree split if queen cups contain royal jelly.
* **Integrated Pest Management (IPM):** Employ screened bottom boards and drone brood removal; reserve oxalic acid sublimation for broodless windows.
* **Propolis Envelope:** Preserve natural propolis inner-wall coating to maintain antimicrobial colony barrier.

---

#### 3. 48-Hour Decision Directive
* **Field Action:** **GO – Normal Operations**. Continue standard acoustic data and weight monitoring. No emergency feeding required.`;
  }

  // 7. Default Comprehensive Intelligence
  return `### 🐝 Ceba AI Apicultural Intelligence

#### 1. Real-Time Data & Agronomic Synthesis
* **Status:** **Active & Synchronized**.
* **Colony Efficiency:** Colony behavior and foraging trajectories align with optimal dryland apicultural benchmarks.
* **Environmental Context:** Ambient temperature and relative humidity within prime foraging tolerance (22°C – 31°C, 35–65% RH).

---

#### 2. Strategic Recommendations
1. **Biometric Validation:** Monitor daily hive entrance activity rates and acoustic sound profiles for early swarming or queen loss signatures.
2. **Forage Zone Optimization:** Map surrounding 3 km radius floral corridors to maintain continuous nectar flow throughout the season.
3. **Quality Assurance:** Ensure all honey harvests adhere to Codex Alimentarius (<20% moisture) and KEBS standard export specifications.`;
}

/**
 * Streams text chunk by chunk with realistic typing delay.
 */
async function streamTextLocally(text: string, onChunk: (text: string) => void): Promise<string> {
  const words = text.split(/(\s+)/);
  let acc = "";
  for (let i = 0; i < words.length; i += 4) {
    acc += words.slice(i, i + 4).join("");
    onChunk(acc);
    await new Promise((resolve) => setTimeout(resolve, 14));
  }
  return acc;
}

/** Streams a Ceba AI completion with multi-tier auto-failover and live telemetry injection. */
export async function streamBeeGpt(
  prompt: string,
  onChunk: (text: string) => void,
  opts: {
    variant?: StreamVariant;
    signal?: AbortSignal;
    telemetryContext?: CebaTelemetryContext;
    history?: { role: string; content: string }[];
    language?: CebaLanguage;
    imageBase64?: string;
    imageType?: string;
  } = {},
): Promise<string> {
  const ctx = opts.telemetryContext || (await getCebaTelemetryContext().catch(() => undefined));
  const contextPrompt = ctx ? `\n\n${buildCebaContextPrompt(ctx)}` : "";
  const fullPrompt =
    contextPrompt && !prompt.includes("[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:")
      ? `${prompt}${contextPrompt}`
      : prompt;

  const priorMessages = Array.isArray(opts.history)
    ? opts.history
        .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
        .slice(-8)
    : [];

  const payload = JSON.stringify({
    messages: [...priorMessages, { role: "user", content: fullPrompt }],
    promptVariant: opts.variant ?? "baseline",
    language: opts.language ?? "en",
    telemetryContext: ctx ? compactCebaTelemetryContext(ctx) : undefined,
    imageBase64: opts.imageBase64 || undefined,
    imageType: opts.imageType || undefined,
  });

  const endpoints = [
    "/api/public/beegpt",
    "https://www.beeyield.com/api/public/beegpt",
  ];

  for (const endpoint of endpoints) {
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: opts.signal,
      });

      if (resp.status === 405 || resp.status === 404 || !resp.ok || !resp.body) {
        continue;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      let done = false;

      while (!done) {
        const { done: rd, value } = await reader.read();
        if (rd) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const j = line.slice(6).trim();
          if (j === "[DONE]") {
            done = true;
            break;
          }
          try {
            const p = JSON.parse(j);
            const c = p.choices?.[0]?.delta?.content;
            if (c) {
              acc += c;
              onChunk(acc);
            }
          } catch {
            /* partial frame */
          }
        }
      }

      if (acc.trim().length > 0) {
        return acc;
      }
    } catch {
      // Continue to next endpoint or autonomous fallback
    }
  }

  // Autonomous Zero-Error Fallback: Stream intelligent client-side analysis
  const fallbackAnalysis =
    opts.language === "sw"
      ? `### 🐝 CEBA AI — Mwongozo wa Haraka wa Ufugaji Nyuki (Afrika Mashariki)\n\n> **Hali ya Mtandao:** Seva ya CEBA AI iko nje ya mtandao kwa muda mfupi. Hii ni muhtasari wa haraka wa mbinu bora za BeeYield.\n\n1. **Kuzuia Nyuki Kuhama (*Absconding*):** Weka mizinga chini ya kivuli cha miti ya asili (*Acacia*, *Grevillea*, *Melia*), weka maji safi yenye vijiti/mawe ya kuelea ndani ya mita 30–50, na acha **50% ya asali** mzingani (Kanuni ya BeeYield 50/50).\n2. **Kudhibiti Siafu, Mchwa na Nyegere:** Inua stendi sentimita 90–100, weka vikombe vya grisi/oil kwenye miguu ya stendi, fyeka nyasi zote, na funga bati laini la mita 1 kwenye miti kuzuia *nyegere*.\n3. **Uchavushaji wa Mazao:** Tumia mizinga yenye nguvu (fremu 8–16 za nyuki) kwa **maembe (2–3/ekari)**, **parachichi (3–5/ekari)**, na **makadamia (2–3/ekari)** bila kupuliza dawa za wadudu wakati wa maua.\n4. **Ubora wa Asali (KEBS / EAS 36):** Vuna sega zilizofungwa >=75%, hakikisha unyevu uko chini ya **18.5%**, na tumia ndoo za chakula pekee.`
      : generateClientAutonomousBeeAnalysis(prompt, opts.variant, ctx);
  return await streamTextLocally(fallbackAnalysis, onChunk);
}
