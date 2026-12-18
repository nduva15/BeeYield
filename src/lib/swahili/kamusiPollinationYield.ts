import type { SwahiliKamusiModule } from "./types";

const COMPASS_SW: Record<string, string> = {
  N: "Kaskazini",
  NNE: "Kaskazini-Mashariki",
  NE: "Kaskazini-Mashariki",
  ENE: "Mashariki-Kaskazini",
  E: "Mashariki",
  ESE: "Mashariki-Kusini",
  SE: "Kusini-Mashariki",
  SSE: "Kusini-Mashariki",
  S: "Kusini",
  SSW: "Kusini-Magharibi",
  SW: "Kusini-Magharibi",
  WSW: "Magharibi-Kusini",
  W: "Magharibi",
  WNW: "Magharibi-Kaskazini",
  NW: "Kaskazini-Magharibi",
  NNW: "Kaskazini-Magharibi",
  NORTH: "Kaskazini",
  SOUTH: "Kusini",
  EAST: "Mashariki",
  WEST: "Magharibi",
};

function translateCompass(dir: string): string {
  const key = dir.trim().toUpperCase();
  return COMPASS_SW[key] ?? dir;
}

function translateMatchQuality(label: string): string {
  const key = label.trim().toLowerCase();
  if (key === "excellent" || key === "optimal") return "Bora Sana";
  if (key === "good" || key === "high" || key === "strong") return "Nzuri";
  if (key === "fair" || key === "moderate") return "Wastani";
  if (key === "poor" || key === "low" || key === "weak") return "Hafifu";
  return label;
}

/**
 * Kamusi ya Kiswahili Sanifu (BAKITA & TUKI standard) localization module
 * for BeeYield Pollination & Yield modules:
 * - PollinationEngine.tsx
 * - HpaOptimizer.tsx
 * - ColonyHealthPollinationGateCard.tsx
 * - CebaDataDrivenPollinationCard.tsx
 * - CropYieldCausalityPanel.tsx
 * - PrecisionDrilldown.tsx
 * - PollinationCalcs.tsx
 * - YieldProjection.tsx
 * - PollinationCharts.tsx
 * - PollinationPlanning.tsx
 * - MOAView.tsx
 * - MOACompare.tsx
 * - PollinationReports.tsx
 */
export const KAMUSI_POLLINATION_YIELD: SwahiliKamusiModule = {
  phrases: {
    // ── PollinationEngine.tsx ───────────────────────────────────────────────
    "Pollination Planner": "Mpango wa Uchavushaji",
    "MOA View": "Muhtasari wa Shamba",
    "MOA Run Comparison": "Linganisha Mipango",
    "Loading MOA View...": "Inapakia Muhtasari wa Shamba...",
    "Loading MOA Run Comparison...": "Inapakia Ulinganisho wa Mipango...",
    "Bloom": "Kuchanua",
    "Drill-Down": "Kagua Shamba",
    "Calcs": "Hesabu",
    "Hive Map": "Ramani ya Mizinga",
    "Flight Map": "Safari za Nyuki",
    "Ask Ceba": "Uliza Ceba",
    "Report": "Ripoti",
    "Yield Lift": "Ongezeko la Mavuno",
    "Harvest Gain": "Ziada ya Mavuno",
    "Saturation": "Maua Yaliyochavushwa",
    "Bloom Sync": "Muda wa Maua",
    "90% Stocking": "Lengo la 90%",
    "From Apiary": "Shamba Langu",
    "External Field": "Shamba la Nje",
    "External Field Mode": "Hali ya Shamba la Nje",
    "Crop": "Zao",
    "Region / Location": "Mkoa / Eneo",
    "e.g. Your region or county": "k.m. Kaunti au mkoa wako",
    "Field area (acres)": "Ukubwa wa shamba (ekari)",
    "Acreage": "Ekari",
    "Weather factor": "Hali ya hewa",
    "Bloom intensity": "Wingi wa maua",
    "Select apiary": "Chagua shamba la nyuki",
    "Selected Apiary": "Shamba Lililochaguliwa",
    "Not specified": "Haijawekwa",
    "Loading...": "Inapakia...",
    "Surrounding Florage": "Maua ya Jirani",
    "Select all melliferous plants present within 1 km of the field":
      "Chagua mimea yote yenye mbochi (nekta) iliyopo ndani ya km 1 kutoka shambani",
    "Precision hives": "Mizinga inayohitajika",
    "Contract baseline": "Kiwango cha mkataba",
    "Expected set": "Matunda yanayotarajiwa",
    "Yield uplift": "Ongezeko la mavuno",
    "Per-hive coverage": "Eneo la mzinga mmoja",
    "Crop radius": "Umbali wa zao",
    "Florage mult": "Kiwango cha maua",
    "Activity mult": "Nguvu ya nyuki",
    "Scenario Comparison": "Ulinganisho wa Mipango",
    "Scheme A vs B · FPA analysis": "Mpango A dhidi ya B · Masega kwa Ekari",
    "Current field plan": "Mpango wako wa sasa",
    "Recommended plan": "Mpango unaopendekezwa",
    "Hives per acre": "Mizinga kwa ekari",
    "Frames per hive": "Masega kwa mzinga",
    "Success": "Mafanikio",
    "FPA": "Masega/Ekari",
    "Yield loss": "Hasara ya mavuno",
    "Save current field plan": "Hifadhi mpango wa sasa",
    "Save recommended plan": "Hifadhi mpango pendekezwa",
    "Plan comparison": "Linganisha mipango",
    "Best projected result:": "Matokeo bora yanayotarajiwa:",
    "Yield delta": "Tofauti ya mavuno",
    "Cost delta": "Tofauti ya gharama",
    "No apiary selected": "Hujachagua shamba la nyuki",
    "Flight potential pending": "Uwezo wa nyuki kuruka unasubiriwa",
    "AI Deployment Plan": "Mpango wa AI wa Kuweka Mizinga",
    "Generate a full deployment strategy with ROI estimates":
      "Tengeneza mpango kamili wa kuweka mizinga pamoja na makadirio ya faida",
    "Generate AI deployment plan": "Tengeneza mpango wa AI",
    "Linked tools:": "Zana zilizounganishwa:",
    "Pulls activity from": "Inachukua taarifa za nyuki kutoka",
    "Activity Counter": "Kihesabu cha Nyuki",
    "Forecaster": "Mtabiri",
    "and feeds hive plans into": "na kutuma mipango ya mizinga kwenye",
    "Hive Placement Map": "Ramani ya Kuweka Mizinga",
    "Precision Drilldown": "Kagua Sehemu za Shamba",
    "Pollination Planning": "Mpango wa Uchavushaji",
    "Pollination": "Uchavushaji",
    "Planning": "Mipango",
    "Florage-weighted precision model with scenario planning, AI deployment strategy, and plan comparison.":
      "Hesabu sahihi ya mizinga kwa kuzingatia maua ya jirani, ulinganisho wa mipango na ushauri wa AI.",
    "Florage-weighted precision model · scenario comparison · AI deployment plan":
      "Hesabu sahihi ya maua · ulinganisho wa mipango · ushauri wa AI",
    "Pollination plan saved.": "Mpango wa uchavushaji umehifadhiwa.",
    "Plan saved to pollination overview.": "Mpango umehifadhiwa kwenye muhtasari wa uchavushaji.",
    "Could not save the plan.": "Imeshindwa kuhifadhi mpango. Jaribu tena.",
    "AI generation failed": "Ushauri wa AI umeshindwa kupakia",

    // ── Crops & Forage Reference Plants ─────────────────────────────────────
    "Black Locust": "Akasia Nyeusi",
    "Manuka": "Mti wa Manuka",
    "Sidr": "Mkunazi",
    "Sunflower": "Alizeti",
    "Almond": "Mlozi",
    "Almonds": "Milozi",
    "Apple": "Tufaha",
    "Apples": "Matufaha",
    "Canola": "Kanola",
    "Linden": "Mti wa Linden",
    "Eucalyptus": "Mkaratusi",
    "White Clover": "Klove Nyeupe",
    "Clover (White)": "Klove Nyeupe",
    "Borage": "Mmea wa Borage",
    "Phacelia": "Mmea wa Phacelia",
    "Coffee": "Kahawa",
    "Mango": "Embe",
    "Macadamia": "Makadamia",
    "Citrus": "Machungwa na Malimau",
    "Lavender": "Lavenda",
    "Goldenrod": "Maua ya Goldenrod",
    "Willow": "Mliwa",
    "Raspberry": "Rasiberi",
    "Blueberries": "Bluberi",
    "Avocado": "Parachichi",
    "Avocados": "Maparachichi",
    "Watermelon": "Tikiti Maji",
    "Strawberry": "Stroberi",
    "Cherries": "Cheri",
    "Cucumbers": "Matango",
    "Soybeans": "Soya",
    "Cocoa": "Kakao",
    "Cotton": "Pamba",
    "Avocado (Hass)": "Parachichi (Hass)",
    "Sunflower (hybrid seed)": "Alizeti (mbegu chotara)",
    "Coffee (Arabica)": "Kahawa (Arabika)",
    "Citrus / Oranges": "Machungwa na Malimau",
    "Beans & Green Grams": "Maharagwe na Pojo",
    "Almonds (CA)": "Milozi",
    "Blueberries (highbush)": "Bluberi (miti mirefu)",

    // ── HpaOptimizer.tsx ────────────────────────────────────────────────────
    "Performance Planning": "Mpango wa Mavuno",
    "Hive Density": "Mizinga kwa Ekari",
    "Planner": "Mpango",
    "Hive Density Planner": "Idadi Bora ya Mizinga kwa Ekari",
    "Right-size hive density with live apiary acreage and crop pollination requirements.":
      "Pata idadi sahihi ya mizinga kulingana na ukubwa wa shamba lako na mahitaji ya zao.",
    "Field Inputs": "Taarifa za Shamba",
    "Apiary-driven defaults": "Vipimo kutoka shamba lako la nyuki",
    "Orchard size": "Ukubwa wa shamba",
    "Trees per acre": "Miti kwa ekari",
    "Orchard density": "Msongamano wa miti",
    "low": "chini",
    "medium": "wastani",
    "high": "juu",
    "Crop Profile": "Taarifa za Zao",
    "Live crop requirements": "Mahitaji ya zao hili",
    "Density": "Mizinga/Ekari",
    "Results": "Matokeo",
    "Density Results": "Idadi Inayopendekezwa",
    "Select an apiary": "Chagua shamba la nyuki",
    "crop profile pending": "chagua zao kwanza",
    "Grade A": "Daraja A",
    "Grade B": "Daraja B",
    "Grade C": "Daraja C",
    "Target FPA": "Lengo la Masega/Ekari",
    "Frames per acre": "Masega kwa ekari",
    "Required Hives": "Mizinga Inayohitajika",
    "Current Coverage": "Hali Yako ya Sasa",
    "Current deployment": "Mizinga iliyopo sasa",
    "Hives per acre with the current apiary inventory.":
      "Mizinga uliyonayo kwa kila ekari kwa sasa.",
    "Planning note": "Ushauri wa mpango",
    "Current hive inventory is already meeting or exceeding the target density for this crop profile.":
      "Mizinga uliyonayo sasa inatosha au inazidi idadi inayohitajika kwa zao hili.",
    "Target met": "Lengo limefikiwa",

    // ── ColonyHealthPollinationGateCard.tsx ─────────────────────────────────
    "Scan": "Kagua",
    "FrameSense (Scan)": "FrameSense (Kagua)",

    // ── CebaDataDrivenPollinationCard.tsx ───────────────────────────────────
    "CEBA AI · Daily Data-Driven Pollination Match":
      "Ceba AI · Ushauri wa Uchavushaji wa Leo",
    "Matched to Live Data": "Inatumia Taarifa za Leo",
    "Apply Live Data": "Tumia Taarifa za Leo",
    "Ask CEBA AI": "Uliza Ceba AI",
    "Flight Window": "Saa za Nyuki Kuruka",
    "Sentinel-2 NDVI (1.5km)": "Uoto wa Kijani (km 1.5)",
    "Syncing...": "Inasasisha...",
    "Canopy & Soil Moisture": "Unyevu wa Majani na Udongo",
    "Pad Spacing & Flora": "Umbali wa Mizinga na Maua",
    "Recommended action:": "Hatua ya kuchukua:",

    // ── CropYieldCausalityPanel.tsx ─────────────────────────────────────────
    "Flower temp": "Joto la maua",
    "Air dryness": "Ukavu wa hewa",
    "Nectar flow": "Mbochi (nekta)",
    "Storm shift": "Hatari ya mvua/upepo",
    "Bee distance": "Umbali wa nyuki",
    "Bloom timing": "Muda wa maua",
    "Expected harvest": "Mavuno yanayotarajiwa",
    "Select crop": "Chagua zao",
    "Live Weather": "Hali ya Hewa ya Sasa",
    "Could not reach weather API. Adjust controls manually.":
      "Taarifa za hali ya hewa hazikupatikana. Weka vipimo wewe mwenyewe.",
    "Harvest & Quality": "Mavuno na Ubora",
    "Weather & Bees": "Hali ya Hewa na Nyuki",
    "How to Fix": "Jinsi ya Kuboresha",
    "Temperature": "Halijoto",
    "Humidity (VPD)": "Unyevu na Ukavu wa Hewa",
    "Barometric Pressure": "Shinikizo la Hewa",
    "Elevation air density baseline": "Hali ya hewa kulingana na mwinuko wa eneo",
    "3-Hour Pressure Trend": "Mabadiliko ya Shinikizo (Saa 3)",
    "Storm drop suppressing flights":
      "Hali ya dhoruba inazuia nyuki kuruka",
    "Pre-front foraging surge": "Nyuki wanatoka kwa wingi kabla ya mvua",
    "Stable atmospheric pressure": "Hali ya hewa ni tulivu",
    "Wind Speed": "Kasi ya Upepo",
    "Foraging drops ~50% above 24 km/h":
      "Nyuki hupunguza safari kwa nusu upepo ukizidi 24 km/h",
    "Forage Flight Reach": "Umbali Nyuki Wanafika",
    "On target": "Kwenye lengo",
    "Source:": "Chanzo:",

    // ── PrecisionDrilldown.tsx ──────────────────────────────────────────────
    "Precision Pollination Spatial Drilldown":
      "Kagua Sehemu za Shamba kwa Undani",
    "2D Cunningham (2016) Exponential Decay Field V(d) = V₀·e^(−d/λ) & Cold-Spot Yield Audit":
      "Ramani ya umbali wa safari za nyuki na maeneo ya shamba yenye uchavushaji mdogo",
    "Bloom Phenology": "Hatua za Maua",
    "Calculations": "Hesabu",
    "Ask Ceba AI": "Uliza Ceba AI",
    "Open Pollination Planning": "Fungua Mpango wa Uchavushaji",
    "Close": "Funga",
    "Linked Bloom Phenology:": "Hatua ya Maua Iliyounganishwa:",
    "Hives/Acre & Flight Biophysics": "Mizinga kwa Ekari na Safari za Nyuki",
    "BBCH bloom stage": "Hatua ya kuchanua kwa maua",
    "Generic Symmetrical Grid Mode — Connect Hive Placement Map to Remove Symmetry":
      "Mpangilio wa Kawaida wa Mraba — Unganisha Ramani ya Mizinga Kutumia Umbo Halisi la Shamba",
    "Place exact GPS hive pads on your real field shape in Hive Placement Map to automatically drive this Precision Pollination Build.":
      "Weka sehemu halisi za mizinga kwenye Ramani ya Kuweka Mizinga (GPS) ili kupata hesabu sahihi ya shamba lako.",
    "Compare Generic Grid": "Linganisha na Mpangilio wa Kawaida",
    "Use Linked GPS Polygon": "Tumia Ramani Yangu ya GPS",
    "Edit GPS Placement": "Hariri Sehemu za Mizinga (GPS)",
    "Open Hive Placement": "Fungua Ramani ya Mizinga",
    "Field Shape": "Umbo la Shamba",
    "Square (1:1)": "Mraba (1:1)",
    "Rectangular (2:1)": "Mstatili (2:1)",
    "Long Strip (4:1)": "Shamba Refu (4:1)",
    "Acres": "Ekari",
    "Hives": "Mizinga",
    "Field Dimensions": "Vipimo vya Shamba",
    "Mean Stigmatic Saturation": "Wastani wa Maua Yaliyochavushwa",
    "Cold-Spot Area (<75%)": "Sehemu Zenye Upungufu (<75%)",
    "Anisotropic GPS geometry": "Umbo halisi la shamba kwa GPS",
    "Actual irregular field boundaries and exact GPS drop coordinates synced directly from Hive Placement Map (zero symmetrical grid assumptions).":
      "Mipaka halisi ya shamba lako na sehemu za mizinga zimechukuliwa moja kwa moja kutoka Ramani ya Kuweka Mizinga.",
    "<60% Cold Spot": "<60% Uchavushaji Mdogo",
    "Step-by-Step Biophysical Placement & Yield Proof":
      "Hatua kwa Hatua: Jinsi Mizinga Inavyoongeza Mavuno",
    "Spatial Exponential Decay (Cunningham 2016):":
      "Kupungua kwa Nyuki Kadiri Umbali Unavyoongezeka:",
    "Active Forager Workforce (Delaplane & Mayer 2000):":
      "Idadi ya Nyuki Wanaotafuta Maua:",
    "Klein (2007) Yield Proof:": "Uthibitisho wa Ongezeko la Mavuno:",

    // ── PollinationCalcs.tsx ────────────────────────────────────────────────
    "Scientific Pollination Calculators & Yield Proof":
      "Hesabu za Uchavushaji na Ongezeko la Mavuno",
    "Klein et al. (2007) Dependency · Garibaldi et al. (2013) Stigmatic Saturation · Delaplane & Mayer (2000) Forager Workforce":
      "Utegemezi wa zao kwa nyuki · Maua yaliyochavushwa · Nguvu kazi ya nyuki",
    "Drill-Down Grid": "Kagua Sehemu za Shamba",
    "Re-Sync Pads": "Sasisha Vituo",
    "Edit Placement": "Hariri Mizinga",
    "Currently assuming uniform field coverage (100% spatial symmetry). Place GPS hive pads to factor in real field shape and cold spots.":
      "Kwa sasa mfumo unakisia nyuki wanafika sawa shamba zima. Weka sehemu za mizinga kwa GPS ili kugundua maeneo yenye upungufu.",
    "Open Hive Placement Map": "Fungua Ramani ya Kuweka Mizinga",
    "Bloom Phenology Link:": "Hatua ya Maua Iliyounganishwa:",
    "Crop Species": "Aina ya Zao",
    "Orchard / Field Area (ha)": "Ukubwa wa Shamba (ha)",
    "Deployed Hives": "Mizinga Iliyowekwa",
    "Bloom Start Date": "Tarehe Maua Yanaanza",
    "Projected Yield Lift": "Ongezeko la Mavuno",
    "Stigmatic Saturation S(v)": "Maua Yaliyochavushwa",
    "Optimal Hives (≥90% Set)": "Mizinga Bora (Matunda ≥90%)",
    "Agronomic ROI": "Faida ya Kilimo",
    "Diminishing-Returns Pollination Response Curve":
      "Mchoro wa Ongezeko la Mavuno kwa Kila Mzinga",
    "90% saturation target": "Lengo la uchavushaji 90%",
    "Stocking Density (Hives / ha)": "Idadi ya Mizinga kwa Hekta",
    "Klein et al. (2007) Dependency:": "Utegemezi wa Zao kwa Nyuki:",
    "Transport, Economics & Bloom Schedule": "Usafiri, Gharama na Ratiba ya Maua",
    "Distance (km)": "Umbali (km)",
    "Hives/truck": "Mizinga kwa lori",
    "Hive $/season": "Bei ya mzinga/msimu ($)",
    "Round-trip transport": "Usafiri kwenda na kurudi",
    "Surplus Honey (50/50)": "Asali ya Ziada (50/50)",
    "Bloom start": "Maua yanaanza",
    "Peak bloom & stigmatic check": "Kilele cha maua na ukaguzi wa uchavushaji",
    "Remove hives (petal fall +2d)": "Ondoa mizinga (siku 2 baada ya maua kuanguka)",
    "50/50 surplus honey check (<18.5% moisture)":
      "Kagua asali ya ziada 50/50 (unyevu chini ya 18.5%)",
    "Grounded Agronomist Action Plan": "Ushauri wa Vitendo wa Mtaalamu wa Kilimo",
    "Strictly bound to the computed Klein/Garibaldi biophysical metrics above.":
      "Ushauri huu unatokana moja kwa moja na hesabu halisi za shamba lako hapo juu.",
    "Generating...": "Inaandaa...",
    "Generate Scientific Brief": "Andaa Muhtasari wa Ushauri",
    "Scientific pollination brief generated":
      "Muhtasari wa ushauri wa uchavushaji uko tayari",

    // ── YieldProjection.tsx ─────────────────────────────────────────────────
    "Harvest Calculator &": "Kikokotoo na",
    "Yield Projection": "Utabiri wa Mavuno",
    "Harvest Calculator & Yield Projection": "Kikokotoo na Utabiri wa Mavuno ya Asali",
    "Unified realistic harvest math: 50/50 ethical reserve, colony deaths, absconding, Varroa, drought & live IoT scales":
      "Hesabu halisi ya mavuno: akiba ya 50/50 kwa nyuki, mizinga iliyokufa au kutoroka, kupe (Varroa), ukame na mizani ya kidijitali",
    "Ceba AI Forecast": "Utabiri wa Ceba AI",
    "Export realistic forecast to CSV": "Pakua utabiri (CSV)",
    "Export realistic forecast report to PDF": "Pakua ripoti (PDF)",
    "Save": "Hifadhi",
    "Blended": "Mchanganyiko",
    "Frames Calc": "Hesabu ya Masega",
    "IoT Scale": "Mizani ya Kidijitali",
    "Hive & IoT Device Data": "Taarifa za Mizinga na Vihisi",
    "No Hardware Synced (Manual Data Mode)":
      "Hakuna Kihisi Kilichounganishwa (Jaza Mwenyewe)",
    "Refresh Hives and Devices": "Sasisha Mizinga na Vihisi",
    "No registered hives logged in your account yet.":
      "Bado hujasajili mizinga yoyote kwenye akaunti yako.",
    "Apiaries & Hives manager": "Mashamba na Mizinga",
    "Target Colony / Hive": "Chagua Kundi / Mzinga",
    "Manual Simulation Mode (No Logged Hives)":
      "Hali ya Kujaza Mwenyewe (Hakuna Mizinga Iliyosajiliwa)",
    "No hives logged yet — Add in Apiaries & Hives":
      "Hakuna mizinga bado — Ongeza kwenye Mashamba na Mizinga",
    "Hives Included in Flow": "Mizinga Kwenye Msimu Huu",
    "Hardware Link Status": "Hali ya Kihisi",
    "Manual Data Mode": "Kujaza Mwenyewe",
    "No scale synced on this hive (Manual)":
      "Hakuna mizani kwenye mzinga huu (Jaza mwenyewe)",
    "SCALE SYNCED": "MIZANI IMEUNGANISHWA",
    "MANUAL": "MWENYEWE",
    "Fleet Attrition, Frames & Flow": "Uhai wa Mizinga, Masega na Msimu",
    "Realistic colony survival (deaths, weak hives, absconding), frame harvest math & flow dates.":
      "Hesabu hali halisi ya makundi (yaliyokufa, dhaifu, yaliyotoroka), masega ya asali na tarehe za msimu.",
    "Colony Losses & Threshold": "Hasara za Makundi na Kiwango cha Chini",
    "Dead Hives": "Mizinga Iliyokufa",
    "Weak Hives": "Mizinga Dhaifu",
    "Abscond %": "Kutoroka %",
    "Seasons / Year": "Misimu kwa Mwaka",
    "1 Season (Single flow)": "Msimu 1 (Mtiririko mmoja)",
    "2 Seasons (Kenya Long+Short)": "Misimu 2 (Masika na Vuli)",
    "3 Seasons (Multi-floral)": "Misimu 3 (Maua mbalimbali)",
    "Low-Harvest Alert (kg/yr)": "Tahadhari ya Mavuno Madogo (kg/mwaka)",
    "Frame & Crop Harvest Calc": "Hesabu ya Masega na Mavuno",
    "Hive / Frame Type": "Aina ya Mzinga / Sega",
    "Region (Reserve)": "Mkoa (Akiba ya Nyuki)",
    "Honey Frames": "Masega ya Asali",
    "Capped Fill %": "Asali Iliyofunikwa %",
    "Extract Loss %": "Upotevu wa Kukamua %",
    "Primary Crop / Forage": "Zao Kuu / Maua ya Nyuki",
    "Acres (opt.)": "Ekari (si lazima)",
    "Plan Pollination": "Panga Uchavushaji",
    "Colony Available Date": "Tarehe Mizinga Inawekwa",
    "Date colonies enter site": "Tarehe makundi yanaingia shambani",
    "Target Harvest / Pull Date": "Tarehe ya Kuvuna Asali",
    "Super pulling window": "Muda wa kutoa masega ya asali",
    "Bloom Flow Cycle Duration": "Muda wa Msimu wa Maua",
    "Effective Foraging Days:": "Siku za Nyuki Kutafuta Mbochi:",
    "Brood Chamber Frames": "Masega ya Mabuu",
    "Colony Population Strength": "Nguvu ya Kundi la Nyuki",
    "Weak (20%)": "Dhaifu (20%)",
    "Standard (80%)": "Wastani (80%)",
    "Hyper-Colony (120%)": "Imara Sana (120%)",
    "Net Scale Honey Surplus:": "Asali Halisi Kwenye Mizani:",
    "Anomalies, Weather & IoT Scale": "Matatizo, Hali ya Hewa na Mizani",
    "Account for Varroa, drought, pests, disease, pesticides, and live scale/weather vitals.":
      "Zingatia kupe (Varroa), ukame, wadudu, magonjwa, dawa za mashamba na vipimo vya mizani na hali ya hewa.",
    "Field Anomaly Modifiers": "Matatizo Yanayopunguza Mavuno",
    "No penalty": "Hakuna tatizo",
    "Varroa Mite Load (300-bee wash %)": "Kiwango cha Kupe (Varroa %)",
    "Drought / Dearth": "Ukame / Uhaba wa Maua",
    "None (Normal rains)": "Hakuna (Mvua za kawaida)",
    "Mild Dry Spell (-25%)": "Ukavu Kidogo (-25%)",
    "Severe Drought (-60%)": "Ukame Mkali (-60%)",
    "Pests / Predators": "Wadudu na Wanyama Waharibifu",
    "None / Controlled": "Hakuna / Wamedhibitiwa",
    "Moderate SHB/Ants (-15%)": "Mende wa Mzinga / Siafu (-15%)",
    "Severe Raid/Moth (-40%)": "Uvamizi Mkali / Nondo (-40%)",
    "Brood Disease (-35%)": "Ugonjwa wa Mabuu (-35%)",
    "Queenless (-45%)": "Mzinga Bila Malkia (-45%)",
    "Pesticide Drift (-45%)": "Sumu ya Dawa za Shamba (-45%)",
    "Hive Internal / Ambient Temp": "Joto la Ndani ya Mzinga / Nje",
    "Too Cold (10°C)": "Baridi Sana (10°C)",
    "Optimal Brood (34.5°C)": "Bora kwa Mabuu (34.5°C)",
    "Heat Stress (40°C)": "Joto Kali Sana (40°C)",
    "Relative Humidity": "Unyevu wa Hewa",
    "Arid (20%)": "Kavu Sana (20%)",
    "Optimal Ripening (55-65%)": "Bora kwa Asali Kuiva (55–65%)",
    "Humid (95%)": "Unyevu Mwingi (95%)",
    "Gross Scale Reading": "Uzito Wote wa Mizani",
    "Equipment Tare (kg)": "Uzito wa Mzinga Mtupu (kg)",
    "Boxes + brood cluster tare": "Uzito wa sanduku na mabuu",
    "Diurnal Influx (kg/d)": "Ongezeko la Kila Siku (kg/siku)",
    "Load cell net daily delta": "Mabadiliko halisi ya uzito kila siku",
    "Barometric Pressure (hPa)": "Shinikizo la Hewa",
    "High (Clear Flight Window)": "Nzuri (Nyuki Wanaruka Vizuri)",
    "Normal Pressure": "Shinikizo la Kawaida",
    "Low (Storm Risk)": "Chini (Hatari ya Mvua/Dhoruba)",
    "Florage & Nectar Flow Score": "Wingi wa Maua na Mbochi (Nekta)",
    "Wind Velocity (km/h)": "Kasi ya Upepo (km/h)",
    "Precipitation (mm/d)": "Mvua (mm/siku)",
    "Bulk Honey Price / kg (KES)": "Bei ya Jumla ya Asali / kg (KES)",
    "Bioclimatic Limiting Factors": "Mambo Yanayopunguza Mavuno",
    "Colony Survival": "Uhai wa Makundi",
    "Anomaly Health": "Afya ya Nyuki",
    "Flow Window": "Muda wa Maua",
    "Flight Dynamics": "Hali ya Kuruka",
    "Florage Influx": "Wingi wa Maua",
    "Temp Window": "Hali ya Joto",
    "Factor %": "Kiwango %",
    "Projected Crop Outcomes": "Mavuno Yanayotarajiwa",
    "Annual Yield / Hive": "Mavuno/Mwaka kwa Mzinga",
    "Season / Hive (Real)": "Msimu/Mzinga (Halisi)",
    "Total Apiary Crop": "Jumla ya Mavuno Yote",
    "Realistic Revenue": "Mapato Yanayotarajiwa",
    "Cumulative Scale Honey Accumulation (kg)": "Ongezeko la Asali Kwenye Mizani (kg)",
    "Total Honey on Scale": "Jumla ya Asali Kwenye Mizani",
    "Daily Inflow": "Ongezeko la Kila Siku",
    "Realistic Ethical Formula Breakdown": "Maelezo ya Hesabu ya Mavuno",
    "Ceba AI Realistic Harvest & Survival Assessment":
      "Tathmini ya Ceba AI ya Mavuno na Afya ya Makundi",
    "Running realistic mortality, anomaly & ethical reserve assessment...":
      "Inachambua uhai wa makundi, matatizo na akiba ya nyuki...",
    "Apiary & Hive Hardware History": "Historia ya Mashamba na Vihisi vya Mizinga",
    "History of user apiaries, connected IoT devices, real-time sensor vitals, and past harvest yields.":
      "Historia ya mashamba yako ya nyuki, vihisi vilivyounganishwa, vipimo vya sasa na mavuno ya awali.",
    "Apiaries & Device-Linked Hives": "Mashamba na Mizinga Yenye Vihisi",
    "Saved Projection Scenarios": "Utabiri Uliohifadhiwa",
    "Filter by apiary, hive name, or device serial...":
      "Tafuta kwa shamba, jina la mzinga au namba ya kihisi...",
    "All Hives": "Mizinga Yote",
    "Unsynced": "Bila Kihisi",
    "Refresh Apiary & Device Data": "Sasisha Taarifa za Shamba",
    "Project From Hive": "Tabiri kwa Mzinga Huu",
    "Load this hive's vitals into the yield projection calculator":
      "Weka vipimo vya mzinga huu kwenye kikokotoo cha mavuno",
    "Connected Hardware": "Kihisi Kilichounganishwa",
    "ONLINE": "MTANDAONI",
    "No hardware device synced": "Hakuna kihisi kilichounganishwa",
    "Manual Data": "Kujaza Mwenyewe",
    "Temp": "Joto",
    "Humidity": "Unyevu",
    "Pressure": "Shinikizo",
    "Scale Wt": "Uzito wa Mizani",
    "Data recorded:": "Ilirekodiwa:",
    "Past Extractions:": "Mavuno ya Awali:",
    "Hide Data Timeline": "Ficha Rekodi za Awali",
    "View Recent Sensor Logs": "Tazama Vipimo vya Hivi Karibuni",
    "Time": "Muda",
    "Hum": "Unyevu",
    "Weight": "Uzito",
    "Source": "Chanzo",
    "No user apiaries or hives found.": "Hakuna mashamba au mizinga iliyopatikana.",
    "Log your colonies in the Apiaries & Hives section to track real-time data, IoT sensors, and historical harvest yields.":
      "Sajili mizinga yako kwenye sehemu ya Mashamba na Mizinga ili kufuatilia vipimo vya vihisi na historia ya mavuno.",
    "Scenario / Hive": "Mpango / Mzinga",
    "Flow Days": "Siku za Msimu",
    "kg / Hive": "kg / Mzinga",
    "Total Crop": "Jumla ya Mavuno",
    "Est. Revenue": "Makadirio ya Mapato",
    "Calculated On": "Tarehe ya Hesabu",
    "Delete Scenario": "Futa Mpango",
    "No projection scenarios saved yet. Configure a projection above and click \"Save Projection\".":
      "Bado hujahifadhi utabiri wowote. Weka vipimo hapo juu kisha bofya \"Hifadhi\".",
    "Synced Crop Nectar Viscosity (VPD) × Dual Honey & Pollination Economics":
      "Athari ya Ukavu wa Hewa Kwenye Mbochi (Nekta) na Mapato ya Asali na Uchavushaji",
    "VPD-Adjusted Surplus Honey": "Asali ya Ziada (kulingana na ukavu wa hewa)",
    "Crop Harvest Gain": "Ongezeko la Mavuno ya Zao",
    "Recoverable Microclimate Gap": "Mavuno Unayoweza Kuokoa",
    "Never": "Bado",
    "Just now": "Sasa hivi",
    "Weight scale data synchronized from database": "Uzito wa mizani umesasishwa",
    "AI harvest forecast ready": "Utabiri wa AI wa mavuno uko tayari",
    "Yield Projection saved to database": "Utabiri wa mavuno umehifadhiwa",
    "Saved to local projection scenario log": "Umehifadhiwa kwenye orodha ya utabiri",

    // ── PollinationCharts.tsx ───────────────────────────────────────────────
    "Pollination Data & Analytics": "Takwimu za Uchavushaji",
    "Crop weather curves, pollination dependency, and colony trends":
      "Athari ya hali ya hewa kwa mazao, umuhimu wa nyuki na hali ya makundi",
    "Crop Weather & VPD Yield": "Hali ya Hewa na Mavuno",
    "Stocking Density (PSI)": "Mizinga kwa Ekari",
    "Crop Dependencies": "Utegemezi wa Mazao",
    "Economic Value": "Thamani ya Kiuchumi",
    "Seasonal Patterns": "Mabadiliko ya Msimu",
    "Colony Losses": "Hasara za Makundi",
    "Temperature (°C) vs. Marketable Yield (kg/ha)":
      "Joto (°C) dhidi ya Mavuno ya Sokoni (kg/ha)",
    "Yield (kg/ha)": "Mavuno (kg/ha)",
    "Relative Humidity (%) vs. Yield (kg/ha) — VPD Desiccation & Clumping":
      "Unyevu wa Hewa (%) dhidi ya Mavuno (kg/ha) — Kukauka kwa Hewa na Kuganda kwa Chavua",
    "Recoverable Loss": "Mavuno Yanayoweza Kuokolewa",
    "Crop Pollination Dependency (%)": "Utegemezi wa Zao kwa Nyuki (%)",
    "Percentage of crop yield dependent on bee pollination":
      "Asilimia ya mavuno ya zao inayotegemea nyuki",
    "Dependency": "Utegemezi",
    "Global pollination value/yr": "Thamani duniani/mwaka",
    "Crops need pollinators": "Mazao yanayohitaji nyuki",
    "Leading food crops": "Mazao makuu ya chakula",
    "Global food from bees": "Chakula duniani kutoka kwa nyuki",
    "Economic Value of Pollination by Region": "Thamani ya Uchavushaji kwa Kanda",
    "Annual pollination services value in billions USD":
      "Thamani ya kila mwaka ya huduma za uchavushaji (mabilioni ya USD)",
    "Value": "Thamani",
    "Asia-Pacific": "Asia-Pasifiki",
    "Europe": "Ulaya",
    "North America": "Amerika Kaskazini",
    "Latin America": "Amerika ya Kusini",
    "Africa": "Afrika",
    "Middle East": "Mashariki ya Kati",
    "Total: $577B/year": "Jumla: Bilioni $577/mwaka",
    "Seasonal Pollination Activity Index": "Shughuli za Nyuki kwa Kila Mwezi",
    "Relative pollination activity by pollinator type throughout the year (Northern Hemisphere)":
      "Kiwango cha uchavushaji kwa kila aina ya mdudu mwaka mzima (Kizio cha Kaskazini)",
    "Honey Bees": "Nyuki wa Asali",
    "Wild Bees": "Nyuki wa Pori",
    "Bumblebees": "Nyuki Wakubwa wa Pori",
    "Pollination Stocking Density Lookup (PSI & Frames per Acre)":
      "Mwongozo wa Idadi ya Mizinga na Masega kwa Ekari",
    "Instant colony stocking density, minimum frames of bees, and side-by-side crop comparison":
      "Pata haraka idadi ya mizinga, masega yanayohitajika na ulinganishe mazao",
    "Export CSV": "Pakua CSV",
    "Stocking density CSV exported": "Faili la CSV la idadi ya mizinga limepakuliwa",
    "Area (Acres)": "Ukubwa (Ekari)",
    "Area (Hectares)": "Ukubwa (Hekta)",
    "Area Unit": "Kipimo cha Eneo",
    "Hectares": "Hekta",
    "Recommended Colonies": "Mizinga Inayopendekezwa",
    "Frames of Bees Needed": "Masega Yanayohitajika",
    "Bloom Window": "Muda wa Maua",
    "Agronomy Note": "Ushauri wa Kilimo",
    "Compare Crops (select up to 3)": "Linganisha Mazao (chagua hadi 3)",
    "Hives / Acre": "Mizinga / Ekari",
    "Hives / Ha": "Mizinga / Ha",
    "Frames Needed": "Masega Yanayohitajika",
    "Bloom Days": "Siku za Maua",
    "Flies and bees co-pollinate; warm morning weather critical.":
      "Nzi na nyuki huchavusha pamoja; joto la asubuhi ni muhimu sana.",
    "Dichogamous bloom (Type A/B); needs heavy bee saturation.":
      "Maua hufunguka kwa zamu (Aina A na B); yanahitaji nyuki wengi sana.",
    "Dense racemes benefit from interior block drops.":
      "Maua mengi yaliyosongamana hunufaika ukiweka mizinga katikati ya shamba.",
    "Target ~1 honey bee per head during peak bloom.":
      "Lenga angalau nyuki 1 kwa kila ua la alizeti wakati maua yamechanua sana.",
    "Female flowers require 8–12 morning visits for symmetrical fruit.":
      "Maua ya kike yanahitaji kutembelewa mara 8–12 asubuhi ili tunda liwe na umbo zuri.",
    "Boosts berry weight ~20%; short post-rain mass bloom.":
      "Huongeza uzito wa buni kwa ~20%; maua huchanua kwa pamoja mara tu baada ya mvua.",
    "High nectar reward; boosts fruit size and citrus honey.":
      "Mbochi (nekta) mwingi; huongeza ukubwa wa matunda na kutoa asali tamu ya machungwa.",
    "Tripping keeled flowers increases pod fill and reduces drop.":
      "Nyuki wanapofungua maua, maganda hujaa vizuri na maua hayaanguki ovyo.",
    "Grade-A >=8-frame colonies mandatory.":
      "Lazima utumie mizinga ya Daraja A yenye angalau masega 8.",
    "King bloom drives top fruit set.": "Maua ya mwanzo huleta matunda bora zaidi.",
    "High stocking density boosts berry mass.":
      "Mizinga mingi kwa ekari huongeza uzito wa matunda ya bluberi.",
    "Under-pollination causes deformed berries.":
      "Nyuki wakiwa wachache, stroberi huota zikiwa na maumbo mabaya.",
    "US Annual Colony Loss Rate (%)":
      "Upotevu wa Makundi ya Nyuki kwa Mwaka Marekani (%)",
    "Managed honey bee colony losses reported by the Bee Informed Partnership":
      "Takwimu za upotevu wa makundi ya nyuki kutoka utafiti wa Bee Informed Partnership",
    "Colony Loss": "Upotevu wa Makundi",
    "Peak loss (2023)": "Upotevu mkubwa zaidi (2023)",
    "10-year average": "Wastani wa miaka 10",
    "Acceptable threshold": "Kiwango kinachokubalika",

    // ── PollinationPlanning.tsx ─────────────────────────────────────────────
    "Scientific Pollination Planning & Bloom Synchrony":
      "Mpango wa Uchavushaji na Muda wa Maua",
    "Separates simultaneous floral competition (Free 1993) from off-season nutritional buffers · Zero-harm pesticide interlock":
      "Hutenganisha magugu yanayoshindana na zao na mimea ya lishe nje ya msimu · Linda nyuki dhidi ya dawa",
    "Re-Sync GPS Pads": "Sasisha Vituo vya GPS",
    "Target Crop": "Zao Linalolengwa",
    "Total Acreage (ac)": "Jumla ya Ekari",
    "Sourcing Region": "Eneo la Shamba",
    "Precision Stocking (≥90% Set)": "Mizinga Bora (Matunda ≥90%)",
    "Proven Yield Lift": "Ongezeko la Mavuno",
    "Incremental Crop Mass": "Uzito wa Ziada wa Mavuno",
    "Net Agronomic ROI": "Faida Halisi",
    "Off-Season Nutritional Buffer Flora (Pre- & Post-Bloom Only)":
      "Mimea ya Lishe Nje ya Msimu (Kabla na Baada ya Maua Tu)",
    "Mandatory Pollinator Spray-Safety Interlock":
      "Kanuni ya Lazima: Linda Nyuki Wakati wa Kupulizia Dawa",
    "Generate Evidence-Backed Field Deployment Plan":
      "Andaa Mpango Kamili wa Kuweka Mizinga Shambani",
    "Includes bloom timing, spatial drop spacing, floral competition control, and bagged-flower yield proof protocol.":
      "Inajumuisha muda wa maua, umbali wa kuweka mizinga, kudhibiti magugu shindani na njia ya kupima ongezeko la mavuno.",
    "Building Plan...": "Inaandaa Mpango...",
    "Generate Scientific Plan": "Andaa Mpango wa Uchavushaji",
    "Scientific deployment plan generated": "Mpango wa kuweka mizinga uko tayari",

    // ── MOAView.tsx ─────────────────────────────────────────────────────────
    "Multi-Objective Apiary View": "Muhtasari Kamili wa Shamba la Nyuki",
    "Map · bloom · flight · coverage · diagnostics — synced per version":
      "Ramani · maua · safari · eneo · uchunguzi — vyote vimeunganishwa kwa kila toleo",
    "— run —": "— chagua mpango —",
    "— no versions —": "— hakuna matoleo —",
    "Map PDF": "PDF ya Ramani",
    "Map + Panels PDF": "PDF ya Ripoti Kamili",
    "Save filters": "Hifadhi mipangilio",
    "SPRAY LOCKOUT ACTIVE (BBCH 61–65) — Nighttime Only 22:00–04:30":
      "USIPULIZIE DAWA MCHANA (Maua Yamechanua) — Usiku Tu 22:00–04:30",
    "Crop override:": "Badilisha zao:",
    "(use run crop)": "(tumia zao la mpango)",
    "From:": "Kuanzia:",
    "To:": "Hadi:",
    "Panels:": "Sehemu:",
    "Coverage": "Eneo",
    "Flight": "Safari",
    "Diagnostics": "Uchunguzi",
    "clear": "futa",
    "No saved harvest runs yet. Save a run from the Harvest Calculator to load the MOA view.":
      "Bado hujahifadhi hesabu ya mavuno. Hifadhi mpango kwenye Kikokotoo cha Mavuno ili kuona Muhtasari wa Shamba.",
    "Pollination Coverage": "Eneo Lililofikiwa na Nyuki",
    "Field area": "Ukubwa wa shamba",
    "Total coverage": "Jumla ya eneo",
    "Coverage %": "Eneo lililofikiwa %",
    "HHI": "Usawa wa Mizinga",
    "No matching bloom observations.": "Hakuna rekodi za maua zinazolingana.",
    "Flight Activity (all hives)": "Safari za Nyuki (mizinga yote)",
    "Total bees/min": "Nyuki wote/dak",
    "Avg pollen loads": "Wastani wa mizigo ya chavua",
    "Observations": "Rekodi",
    "Combined Bloom × Flight Diagnostics": "Uchunguzi wa Maua na Safari za Nyuki",
    "Run AI diagnostics": "Fanya uchunguzi wa AI",
    "Click above to generate gap analysis, placement actions, and feeding/florage plan.":
      "Bofya hapo juu upate ushauri wa mapungufu, mahali pa kuweka mizinga na mpango wa lishe.",
    "Run Summary": "Muhtasari wa Mpango",
    "Region": "Mkoa",
    "Apiary": "Shamba la Nyuki",
    "Save failed": "Imeshindwa kuhifadhi",
    "MOA view saved to version": "Muhtasari wa shamba umehifadhiwa kwenye toleo",
    "AI generation failed. Please try again.":
      "Ushauri wa AI umeshindwa kupakia. Tafadhali jaribu tena.",
    "MOA PDF exported": "PDF ya muhtasari imepakuliwa",
    "PDF export failed": "Imeshindwa kupakua PDF",

    // ── MOACompare.tsx ──────────────────────────────────────────────────────
    "Overlay two saved version snapshots side-by-side and diff forecast, layout, and filters":
      "Linganisha matoleo mawili yaliyohifadhiwa bega kwa bega uone tofauti za utabiri, mizinga na mipangilio",
    "Saved run": "Mpango uliohifadhiwa",
    "— choose —": "— chagua —",
    "Version A (baseline)": "Toleo A (la kwanza)",
    "Version B (compare)": "Toleo B (linganisho)",
    "Pick a saved run above to compare its versions.":
      "Chagua mpango uliohifadhiwa hapo juu ili kulinganisha matoleo yake.",
    "Differences": "Tofauti",
    "Field vertices": "Pembe za shamba",
    "Local estimate": "Makadirio ya shamba",
    "Prompt variant": "Aina ya ushauri",
    "No forecast saved.": "Hakuna utabiri uliohifadhiwa.",
    "Version A": "Toleo A",
    "Version B": "Toleo B",
    "hives": "mizinga",
    "field verts": "pembe za shamba",
    "kg est.": "makadirio ya kg",

    // ── PollinationReports.tsx ──────────────────────────────────────────────
    "Pollination Report": "Ripoti ya Uchavushaji",
    "Farm Pollination Report": "Ripoti ya Uchavushaji wa Shamba",
    "Hide Inputs": "Ficha Vipimo",
    "Edit Inputs": "Hariri Vipimo",
    "Bloom stage": "Hatua ya maua",
    "Area (ha)": "Ukubwa (ha)",
    "Frames / hive": "Masega / mzinga",
    "Temp (°C)": "Joto (°C)",
    "Expected Harvest": "Mavuno Yanayotarajiwa",
    "Active Bee Hours / Day": "Saa za Nyuki/Siku",
    "Pollination Score": "Alama ya Uchavushaji",
    "Bloom & Bee Match": "Uwiano wa Maua na Nyuki",
    "Summary & Actions": "Muhtasari na Hatua",
    "Weather & Harvest": "Hali ya Hewa na Mavuno",
    "Crop Guides": "Miongozo ya Mazao",
    "Verification Certificate": "Cheti cha Uthibitisho",
    "Seasonal Bee-Hours": "Saa za Nyuki kwa Msimu",
    "Colony Grade": "Daraja la Kundi",
    "Packout Effect": "Ubora wa Matunda",
    "Fix to protect harvest": "Rekebisha ili kulinda mavuno",
    "Everything is on track — bee activity, hive strength, coverage, and bloom timing look great.":
      "Kila kitu kiko vizuri — nyuki wana bidii, mizinga ina nguvu, eneo linafikiwa na muda wa maua unalingana.",
    "How to Boost Your Harvest": "Jinsi ya Kuongeza Mavuno Yako",
    "Sorted by highest extra income":
      "Imepangwa kuanzia hatua inayoongeza mapato zaidi",
    "All parameters are currently within optimal scientific bounds.":
      "Vipimo vyako vyote kwa sasa viko katika kiwango bora kabisa.",
    "Cold Spots": "Maeneo Yenye Upungufu",
    "Decay λ_eff": "Upeo wa Safari za Nyuki",
    "Pad": "Kituo",
    "GPS Coordinates": "Alama za GPS",
    "Entrance Bearing": "Mwelekeo wa Mlango",
    "Local Saturation": "Maua Yaliyochavushwa",
    "Published Crop Benchmarks": "Viwango vya Mazao Vilivyothibitishwa",
    "Tap any crop to switch audit": "Gusa zao lolote ili kulikagua",
    "Published Yield Lift": "Ongezeko la Mavuno",
    "Bee-Hrs/ha/d": "Saa za Nyuki/ha/siku",
    "Visits/100 Flw/m": "Ziara/Maua 100/dak",
    "Reference": "Chanzo",
    "Downloaded report HTML (open to print PDF)":
      "Faili la ripoti limepakuliwa (fungua ili kuchapisha PDF)",
    "Exported CSV report": "Ripoti ya CSV imepakuliwa",
    "Exported JSON audit": "Faili la ukaguzi limepakuliwa",
  },

  patterns: [
    // ── PollinationEngine & PrecisionDrilldown dynamic banners ──────────────
    {
      regex:
        /^Flowers stay open ([\d.]+) days · ([\d.]+) good bee hrs\/day · Target ([\d.]+) bee hrs\/ha$/,
      replace: (m) =>
        `Maua hubaki wazi siku ${m[1]} · saa ${m[2]} nzuri za nyuki/siku · Lengo saa ${m[3]}/ha`,
    },
    {
      regex:
        /^Flowers stay open ([\d.]+) days · ([\d.]+) of ([\d.]+) good bee hrs\/day · Target ([\d.]+) bee hrs\/ha$/,
      replace: (m) =>
        `Maua hubaki wazi siku ${m[1]} · saa ${m[2]} kati ya ${m[3]} za nyuki/siku · Lengo saa ${m[4]}/ha`,
    },
    {
      regex: /^CI \+([\d.]+)[–-]([\d.]+)%$/,
      replace: (m) => `Makadirio +${m[1]}–${m[2]}%`,
    },
    {
      regex: /^95% CI: \+([\d.]+)% [–-] \+([\d.]+)%$/,
      replace: (m) => `Uhakika wa 95%: +${m[1]}% – +${m[2]}%`,
    },
    {
      regex: /^([\d.]+) \/ ([\d.]+) visits$/,
      replace: (m) => `Ziara ${m[1]} / ${m[2]}`,
    },
    {
      regex: /^([\d.]+) \/ ([\d.]+) visits\/flower$/,
      replace: (m) => `Ziara ${m[1]} / ${m[2]} kwa ua`,
    },
    {
      regex: /^(\d+) live hives$/,
      replace: (m) => `Mizinga hai ${m[1]}`,
    },
    {
      regex: /^(\d+) hives$/,
      replace: (m) => `Mizinga ${m[1]}`,
    },
    {
      regex: /^([\d.]+)[–-]([\d.]+) hives$/,
      replace: (m) => `Mizinga ${m[1]}–${m[2]}`,
    },
    {
      regex: /^ROI ([\d.]+)×$/,
      replace: (m) => `Faida ${m[1]}×`,
    },
    {
      regex: /^Expected colony activity: (\d+) bees\/min$/,
      replace: (m) => `Kasi ya nyuki inayotarajiwa: nyuki ${m[1]}/dak`,
    },
    {
      regex: /^\((\d+) selected · ([\d.]+)× multiplier\)$/,
      replace: (m) => `(Mimea ${m[1]} imechaguliwa · kiwango ${m[2]}×)`,
    },
    {
      regex:
        /^Target FPA is ([\d.]+)\. Current apiary inventory is (\d+) hives across ([\d.]+) acres\.$/,
      replace: (m) =>
        `Lengo ni masega ${m[1]} kwa ekari. Kwa sasa una mizinga ${m[2]} kwenye ekari ${m[3]}.`,
    },
    {
      regex:
        /^Applied today's trained data points \(([\d.]+)× hive density, ([\d.]+)h flight\) to Pollination Planning\.$/,
      replace: (m) =>
        `Taarifa za leo (mizinga ${m[1]}×, saa ${m[2]} za kuruka) zimewekwa kwenye Mpango wa Uchavushaji.`,
    },

    // ── HpaOptimizer dynamic patterns ───────────────────────────────────────
    {
      regex: /^(.+) using (.+)$/,
      replace: (m) => `${m[1]} kwa kutumia ${m[2]}`,
    },
    {
      regex: /^([\d.]+) hives \/ acre$/,
      replace: (m) => `Mizinga ${m[1]} / ekari`,
    },
    {
      regex: /^(\d+) hive shortfall$/,
      replace: (m) => `Upungufu wa mizinga ${m[1]}`,
    },
    {
      regex:
        /^Add (\d+) more hives? or increase frame strength to hit the target pollination density\.$/,
      replace: (m) =>
        `Ongeza mizinga ${m[1]} au imarisha nguvu ya makundi yako ili kufikia idadi bora ya uchavushaji.`,
    },
    {
      regex: /^(\d+) adjusted trees \/ acre$/,
      replace: (m) => `Miti ${m[1]} / ekari`,
    },
    {
      regex: /^(\d+) target frames \/ hive$/,
      replace: (m) => `Lengo: masega ${m[1]} / mzinga`,
    },
    {
      regex: /^(\d+) hives needed$/,
      replace: (m) => `Mizinga ${m[1]} inahitajika`,
    },

    // ── ColonyHealthPollinationGateCard patterns ────────────────────────────
    {
      regex: /^Healthy Bees = Healthy Pollination: (.+)$/,
      replace: (m) => `Nyuki Wenye Afya = Uchavushaji Bora: ${m[1]}`,
    },
    {
      regex: /^η_health = ([\d.]+) \((\d+)% force\)$/,
      replace: (m) => `Nguvu ya afya: ${m[2]}% (kiwango ${m[1]})`,
    },
    {
      regex: /^Varroa \(([\d.]+)%\)$/,
      replace: (m) => `Kupe wa Varroa (${m[1]}%)`,
    },
    {
      regex: /^FrameSense \((\d+)% brood\)$/,
      replace: (m) => `FrameSense (mabuu ${m[1]}%)`,
    },
    {
      regex: /^(\d+) IoT · ([\d.]+)°C$/,
      replace: (m) => `Vihisi ${m[1]} · ${m[2]}°C`,
    },
    {
      regex: /^(\d+) IoT$/,
      replace: (m) => `Vihisi ${m[1]}`,
    },

    // ── CebaDataDrivenPollinationCard patterns ──────────────────────────────
    {
      regex: /^Readiness (\d+)\/100 \((High|Moderate|Low)\)$/,
      replace: (m) => {
        const lbl = m[2] === "High" ? "Juu" : m[2] === "Moderate" ? "Wastani" : "Chini";
        return `Utayari ${m[1]}/100 (${lbl})`;
      },
    },
    {
      regex: /^Auto-trained daily · ([\d,]+) pts today$/,
      replace: (m) => `Hujifunza kila siku · taarifa ${m[1]} leo`,
    },
    {
      regex: /^Auto-trained daily · ([\d,]+) hive-hrs$/,
      replace: (m) => `Hujifunza kila siku · saa ${m[1]} za mizinga`,
    },
    {
      regex: /^([\d.]+) h\/day$/,
      replace: (m) => `Saa ${m[1]}/siku`,
    },
    {
      regex: /^Stocking ([\d.]+)×$/,
      replace: (m) => `Mizinga ${m[1]}×`,
    },
    {
      regex: /^14d trend ([+-]?[\d.]+)$/,
      replace: (m) => `Mabadiliko siku 14: ${m[1]}`,
    },
    {
      regex: /^Competing flora ~(\d+)%$/,
      replace: (m) => `Maua mengine shindani ~${m[1]}%`,
    },
    {
      regex: /^Dearth risk: (.+)$/i,
      replace: (m) => {
        const val = m[1].toLowerCase();
        const sw =
          val === "high"
            ? "Juu"
            : val === "moderate"
              ? "Wastani"
              : val === "low"
                ? "Chini"
                : m[1];
        return `Hatari ya uhaba wa maua: ${sw}`;
      },
    },
    {
      regex: /^(\d+)% spacing$/,
      replace: (m) => `Umbali ${m[1]}%`,
    },
    {
      regex: /^Recommended action: (.+)$/,
      replace: (m) => `Hatua ya kuchukua: ${m[1]}`,
    },

    // ── CropYieldCausalityPanel patterns ────────────────────────────────────
    {
      regex: /^\(\+([\d.]+)% from bees\)$/,
      replace: (m) => `(+${m[1]}% kutoka kwa nyuki)`,
    },
    {
      regex: /^\+([\d,]+) kg you can still gain$/,
      replace: (m) => `+${m[1]} kg bado unaweza kuongeza`,
    },
    {
      regex: /^How to Fix \((\d+)\)$/,
      replace: (m) => `Jinsi ya Kuboresha (${m[1]})`,
    },
    {
      regex: /^Target (.+)$/,
      replace: (m) => `Lengo ${m[1]}`,
    },
    {
      regex: /^Stage (\d+)$/,
      replace: (m) => `Hatua ${m[1]}`,
    },
    {
      regex: /^Optimal pollen window: ([\d.]+)[–-]([\d.]+)°C$/,
      replace: (m) => `Joto bora la chavua: ${m[1]}–${m[2]}°C`,
    },
    {
      regex: /^Safe VPD ≤ ([\d.]+) kPa · Clumping > (\d+)% RH$/,
      replace: (m) =>
        `Ukavu salama wa hewa ≤ ${m[1]} kPa · Chavua huganda > ${m[2]}% unyevu`,
    },
    {
      regex: /^Target pad reach ≤ (\d+) m$/,
      replace: (m) => `Umbali bora kutoka kituo ≤ m ${m[1]}`,
    },
    {
      regex: /^Source: (.+)$/,
      replace: (m) => `Chanzo: ${m[1]}`,
    },
    {
      regex:
        /^Weather updated \(([^)]+)\): (\d+)°C, (\d+)% RH, (\d+) hPa \(Δ3h ([+-]?[\d.]+)\)$/,
      replace: (m) =>
        `Hali ya hewa (${m[1]}): ${m[2]}°C, unyevu ${m[3]}%, shinikizo ${m[4]} (mabadiliko saa 3: ${m[5]})`,
    },

    // ── PrecisionDrilldown patterns ─────────────────────────────────────────
    {
      regex: /^Introduce hives at (.+)\. Diurnal peak: (.+)\.$/,
      replace: (m) => `Weka mizinga wakati wa ${m[1]}. Kilele cha mchana: ${m[2]}.`,
    },
    {
      regex: /^Bloom & Bee Timing Match: (\d+)% \((.+)\)$/,
      replace: (m) =>
        `Uwiano wa Maua na Nyuki: ${m[1]}% (${translateMatchQuality(m[2])})`,
    },
    {
      regex:
        /^Linked to Real Non-Symmetrical GPS Placement \((\d+) pads · (\d+) hives\)$/,
      replace: (m) =>
        `Imeunganishwa na Ramani Halisi ya GPS (vituo ${m[1]} · mizinga ${m[2]})`,
    },
    {
      regex:
        /^Using actual farm polygon \(([\d.]+) ac\) & anisotropic GPS drops \((\d+)% saturation, (\d+)% cold spots\) instead of a rectangular grid\.$/,
      replace: (m) =>
        `Inatumia umbo halisi la shamba lako (ekari ${m[1]}) na vituo vya GPS (uchavushaji ${m[2]}%, maeneo hafifu ${m[3]}%) badala ya makisio ya mraba.`,
    },
    {
      regex: /^Colony Strength: (\d+) frames\/hive$/,
      replace: (m) => `Nguvu ya Kundi: masega ${m[1]}/mzinga`,
    },
    {
      regex: /^Ambient Temp: (\d+)°C \(η_T=([\d.]+)\)$/,
      replace: (m) => `Joto la Nje: ${m[1]}°C (ufanisi ${m[2]})`,
    },
    {
      regex: /^Wind: (\d+) km\/h \(λ_eff=([\d.]+)m\)$/,
      replace: (m) => `Upepo: ${m[1]} km/h (upeo wa nyuki m ${m[2]})`,
    },
    {
      regex: /^Competing Flora: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Maua Mengine Shindani: ${m[1]}% (athari ${m[2]})`,
    },
    {
      regex: /^Entrance Bearing: (\d+)° \(([^)]+)\) • Buffer: (\d+)m$/,
      replace: (m) =>
        `Mwelekeo wa Mlango: ${m[1]}° (${translateCompass(m[2])}) • Umbali wa Usalama: m ${m[3]}`,
    },
    {
      regex: /^Prevailing Wind FROM: ([A-Z]+) \((\d+)°\)$/,
      replace: (m) => `Upepo Mkuu Unatoka: ${translateCompass(m[1])} (${m[2]}°)`,
    },
    {
      regex: /^Yield lift: \+([\d.]+)%$/,
      replace: (m) => `Ongezeko la mavuno: +${m[1]}%`,
    },
    {
      regex: /^(\d+)% of field$/,
      replace: (m) => `${m[1]}% ya shamba`,
    },
    {
      regex: /^GPS Hive Pads \((\d+)\)$/,
      replace: (m) => `Vituo vya GPS vya Mizinga (${m[1]})`,
    },
    {
      regex: /^Drop Grid \((\d+) drops\)$/,
      replace: (m) => `Mpangilio wa Vituo (vituo ${m[1]})`,
    },
    {
      regex: /^(\d+) hives \/ pad$/,
      replace: (m) => `Mizinga ${m[1]} / kituo`,
    },
    {
      regex:
        /^Real Non-Symmetrical GPS Polygon & Hive Pads \(([\d.]+) ac · (\d+) pads\)$/,
      replace: (m) =>
        `Ramani Halisi ya GPS na Vituo vya Mizinga (ekari ${m[1]} · vituo ${m[2]})`,
    },
    {
      regex: /^2D Spatial Pollination Saturation Heatmap \((\d+)m × (\d+)m\)$/,
      replace: (m) =>
        `Ramani ya Rangi ya Maua Yaliyochavushwa (m ${m[1]} × m ${m[2]})`,
    },
    {
      regex:
        /^Each grid cell computes exponential decay from all (\d+) hive drop pads \(white circles\)\.$/,
      replace: (m) =>
        `Kila sehemu ya shamba inaonyesha kiwango cha uchavushaji kutoka vituo vyote ${m[1]} vya mizinga (miduara myeupe).`,
    },
    {
      regex: /^Pad #(\d+) · (\d+) hives$/,
      replace: (m) => `Kituo #${m[1]} · Mizinga ${m[2]}`,
    },
    {
      regex: /^Pad #(\d+)$/,
      replace: (m) => `Kituo #${m[1]}`,
    },
    {
      regex: /^Inner-Field Deficit Detected \((\d+)% of field <75%\):$/,
      replace: (m) => `Upungufu Ndani ya Shamba Umegunduliwa (${m[1]}% ya shamba <75%):`,
    },
    {
      regex: /^Citation: (.+)$/,
      replace: (m) => `Chanzo: ${m[1]}`,
    },

    // ── PollinationCalcs patterns ───────────────────────────────────────────
    {
      regex: /^Use My Hives \((\d+)\)$/,
      replace: (m) => `Tumia Mizinga Yangu (${m[1]})`,
    },
    {
      regex: /^Loaded (\d+) hives from your BeeYield registry$/,
      replace: (m) => `Mizinga yako ${m[1]} kutoka BeeYield imepakiwa`,
    },
    {
      regex:
        /^Synced with Precise Hive Placement \((\d+) GPS pads · (\d+) hives · ([\d.]+) ha\)$/,
      replace: (m) =>
        `Imeunganishwa na Ramani ya Mizinga (vituo ${m[1]} vya GPS · mizinga ${m[2]} · ha ${m[3]})`,
    },
    {
      regex: /^Hives\/Acre & Flight Biophysics \(([\d.]+) ac\)$/,
      replace: (m) => `Mizinga kwa Ekari na Safari za Nyuki (ekari ${m[1]})`,
    },
    {
      regex: /^Diurnal peak: (.+)\.$/,
      replace: (m) => `Kilele cha mchana: ${m[1]}.`,
    },
    {
      regex: /^Bloom Temp: (\d+)°C \(η_T=([\d.]+)\)$/,
      replace: (m) => `Joto la Maua: ${m[1]}°C (ufanisi ${m[2]})`,
    },
    {
      regex: /^Avg Wind: (\d+) km\/h \(η_W=([\d.]+)\)$/,
      replace: (m) => `Wastani wa Upepo: ${m[1]} km/h (ufanisi ${m[2]})`,
    },
    {
      regex: /^Competing Wild Flora: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Maua ya Pori Shindani: ${m[1]}% (athari ${m[2]})`,
    },
    {
      regex: /^\+(\d+) short · ([\d,]+) foragers\/ha$/,
      replace: (m) => `Upungufu +${m[1]} · nyuki watafutaji ${m[2]}/ha`,
    },
    {
      regex: /^(\d+) surplus · ([\d,]+) foragers\/ha$/,
      replace: (m) => `Ziada ${m[1]} · nyuki watafutaji ${m[2]}/ha`,
    },
    {
      regex: /^\+\$([\d,]+) vs \$([\d,]+)$/,
      replace: (m) => `+$${m[1]} dhidi ya $${m[2]}`,
    },
    {
      regex: /^You \(([\d.]+)\/ha → (\d+)%\)$/,
      replace: (m) => `Wewe (${m[1]}/ha → ${m[2]}%)`,
    },
    {
      regex: /^Mechanistic Proof \((.+)\)$/,
      replace: (m) => `Uthibitisho wa Hesabu (${m[1]})`,
    },
    {
      regex: /^(\d+) truck\(s\) · \$([\d,]+)$/,
      replace: (m) => `Malori ${m[1]} · $${m[2]}`,
    },
    {
      regex:
        /^Dryland heat stress \((\d+)°C\): foragers divert to water collection for evaporative brood cooling \(η_T=([\d.]+)\)\. Provide shaded hives & water within 40 m\.$/,
      replace: (m) =>
        `Joto kali (${m[1]}°C): nyuki huacha maua na kwenda kutafuta maji ya kupoza mabuu (ufanisi ${m[2]}). Weka kivuli kwenye mizinga na maji safi ndani ya m 40.`,
    },
    {
      regex: /^Bloom & Harvest Timeline \((\d+)d bloom\)$/,
      replace: (m) => `Ratiba ya Maua na Mavuno (siku ${m[1]} za maua)`,
    },
    {
      regex: /^Introduce hives \((.+)\)$/,
      replace: (m) => `Weka mizinga (${m[1]})`,
    },
    {
      regex:
        /^Applied (\d+) GPS hive pads \((\d+) hives · (\d+)% spatial coverage\) to calculations\.$/,
      replace: (m) =>
        `Vituo ${m[1]} vya GPS (mizinga ${m[2]} · eneo ${m[3]}%) vimewekwa kwenye hesabu.`,
    },

    // ── YieldProjection patterns ────────────────────────────────────────────
    {
      regex: /^(\d+)m ago$/,
      replace: (m) => `Dakika ${m[1]} zilizopita`,
    },
    {
      regex: /^(\d+)h ago$/,
      replace: (m) => `Saa ${m[1]} zilizopita`,
    },
    {
      regex: /^([\d.]+) kg \/ hive \/ yr$/,
      replace: (m) => `kg ${m[1]} / mzinga / mwaka`,
    },
    {
      regex:
        /^\(Threshold: <([\d.]+) kg\/hive\/yr · (\d+) seasons?\/yr · (\d+)% survival\)$/,
      replace: (m) =>
        `(Kiwango cha chini: <kg ${m[1]}/mzinga/mwaka · misimu ${m[2]}/mwaka · uhai ${m[3]}%)`,
    },
    {
      regex: /^Hardware Synced \((.+)\)$/,
      replace: (m) => `Kihisi Kimeunganishwa (${m[1]})`,
    },
    {
      regex: /^All Logged Hives \((\d+) Total Colonies\)$/,
      replace: (m) => `Mizinga Yote Iliyosajiliwa (Jumla ${m[1]})`,
    },
    {
      regex: /^Aggregated Fleet \((\d+) Colonies · Scale Avg ([\d.]+)kg\)$/,
      replace: (m) => `Makundi Yote (${m[1]} · Wastani wa Mizani kg ${m[2]})`,
    },
    {
      regex: /^⚖️ Scale Synced: (.+) \(([\d.]+) kg\)$/,
      replace: (m) => `⚖️ Mizani Imeunganishwa: ${m[1]} (kg ${m[2]})`,
    },
    {
      regex: /^([\d.]+) \/ (\d+) productive$/,
      replace: (m) => `${m[1]} / ${m[2]} inayozalisha`,
    },
    {
      regex: /^Gross ([\d.]+) kg\/hive$/,
      replace: (m) => `Jumla kg ${m[1]}/mzinga`,
    },
    {
      regex: /^(\d+) days$/,
      replace: (m) => `Siku ${m[1]}`,
    },
    {
      regex: /^(\d+)[–-](\d+) days$/,
      replace: (m) => `Siku ${m[1]}–${m[2]}`,
    },
    {
      regex: /^(\d+) \/ 12 Frames$/,
      replace: (m) => `Masega ${m[1]} / 12`,
    },
    {
      regex: /^Load Cell \(([\d.]+) kg\) − Tare \(([\d.]+) kg\)$/,
      replace: (m) => `Uzito wa Mizani (kg ${m[1]}) − Mzinga Mtupu (kg ${m[2]})`,
    },
    {
      regex: /^([\d.]+) kg Net$/,
      replace: (m) => `kg ${m[1]} Halisi`,
    },
    {
      regex: /^\+([\d.]+) kg\/d influx$/,
      replace: (m) => `+kg ${m[1]}/siku ongezeko`,
    },
    {
      regex: /^-(\d+)% yield impact$/,
      replace: (m) => `-${m[1]}% punguzo la mavuno`,
    },
    {
      regex: /^(\d+) Colony$/,
      replace: (m) => `Kundi ${m[1]}`,
    },
    {
      regex: /^(\d+) Colonies$/,
      replace: (m) => `Makundi ${m[1]}`,
    },
    {
      regex: /^Below ([\d.]+)kg threshold!$/,
      replace: (m) => `Chini ya kiwango cha kg ${m[1]}!`,
    },
    {
      regex: /^([\d.]+)kg per surviving hive$/,
      replace: (m) => `kg ${m[1]} kwa kila mzinga ulio hai`,
    },
    {
      regex: /^P10–P90: ([\d.]+)[–-]([\d.]+) kg$/,
      replace: (m) => `Makadirio: kg ${m[1]}–${m[2]}`,
    },
    {
      regex: /^~([\d,]+) kg\/yr \(([\d.]+)\/(\d+) hives\)$/,
      replace: (m) => `~kg ${m[1]}/mwaka (mizinga ${m[2]}/${m[3]})`,
    },
    {
      regex: /^~KES ([\d,]+)\/yr @ ([\d,]+)$/,
      replace: (m) => `~KES ${m[1]}/mwaka (bei ${m[2]})`,
    },
    {
      regex: /^Active Anomalies & Attrition \((\d+)\)$/,
      replace: (m) => `Matatizo na Hasara za Makundi (${m[1]})`,
    },
    {
      regex: /^Reserve: ([\d.]+)kg · Loss: (\d+)%$/,
      replace: (m) => `Akiba: kg ${m[1]} · Upotevu: ${m[2]}%`,
    },
    {
      regex:
        /^No active biological, mortality, or severe weather anomalies logged\. Ethical 50\/50 reserve and (\d+)% extraction loss still applied\.$/,
      replace: (m) =>
        `Hakuna magonjwa, vifo wala hali mbaya ya hewa iliyoripotiwa. Akiba ya nyuki ya 50/50 na upotevu wa kukamua wa ${m[1]}% bado vimezingatiwa.`,
    },
    {
      regex: /^Base Surplus: ([\d.]+)kg → D(\d+) \(([\d.]+)kg\)$/,
      replace: (m) => `Asali ya Msingi: kg ${m[1]} → Siku ${m[2]} (kg ${m[3]})`,
    },
    {
      regex: /^All Apiaries \((\d+)\)$/,
      replace: (m) => `Mashamba Yote (${m[1]})`,
    },
    {
      regex: /^Device-Linked \((\d+)\)$/,
      replace: (m) => `Yenye Vihisi (${m[1]})`,
    },
    {
      regex: /^(\d+) Hive$/,
      replace: (m) => `Mzinga ${m[1]}`,
    },
    {
      regex: /^(\d+) Hives$/,
      replace: (m) => `Mizinga ${m[1]}`,
    },
    {
      regex: /^(\d+) Device Synced$/,
      replace: (m) => `Vihisi ${m[1]} Vimeunganishwa`,
    },
    {
      regex: /^([\d.]+) kg Recorded Crop$/,
      replace: (m) => `kg ${m[1]} Mavuno Yaliyorekodiwa`,
    },
    {
      regex: /^(\d+) Brood Frames$/,
      replace: (m) => `Masega ${m[1]} ya Mabuu`,
    },
    {
      regex: /^· (\d{4}) Queen$/,
      replace: (m) => `· Malkia wa ${m[1]}`,
    },
    {
      regex: /^Seen: (.+)$/,
      replace: (m) => `Ilionekana: ${m[1]}`,
    },
    {
      regex: /^Hide Data Timeline \((\d+) logs\)$/,
      replace: (m) => `Ficha Rekodi za Awali (rekodi ${m[1]})`,
    },
    {
      regex: /^View Recent Sensor Logs \((\d+) logs\)$/,
      replace: (m) => `Tazama Vipimo vya Hivi Karibuni (rekodi ${m[1]})`,
    },
    {
      regex: /^\((\d+) logs\)$/,
      replace: (m) => `(rekodi ${m[1]})`,
    },
    {
      regex: /^Crop Pollination Lift: \+\$([\d,]+) USD$/,
      replace: (m) => `Ongezeko la Mapato ya Zao: +$${m[1]} USD`,
    },
    {
      regex: /^Base ([\d.]+) kg\/ha × nectar flow$/,
      replace: (m) => `Msingi kg ${m[1]}/ha × mtiririko wa mbochi`,
    },
    {
      regex: /^([\d,]+) kg\/ha realized$/,
      replace: (m) => `kg ${m[1]}/ha halisi`,
    },
    {
      regex: /^Fix: (.+)$/,
      replace: (m) => `Rekebisha: ${m[1]}`,
    },
    {
      regex: /^Loaded (.+) with device (.+) into Yield Projection$/,
      replace: (m) =>
        `Taarifa za ${m[1]} (kihisi ${m[2]}) zimepakiwa kwenye Utabiri wa Mavuno`,
    },
    {
      regex: /^Loaded (.+) \(No device synced · manual data mode\)$/,
      replace: (m) => `Taarifa za ${m[1]} zimepakiwa (bila kihisi · jaza mwenyewe)`,
    },

    // ── PollinationCharts patterns ──────────────────────────────────────────
    {
      regex: /^(.+) — Live Temperature & Humidity\/VPD Yield Response$/,
      replace: (m) => `${m[1]} — Athari ya Joto na Unyevu wa Hewa Kwenye Mavuno`,
    },
    {
      regex: /^Counterfactual Yield Loss by Stressor \(kg across ([\d.]+) ha\)$/,
      replace: (m) => `Mavuno Yanayopotea kwa Kila Tatizo (kg kwenye ha ${m[1]})`,
    },
    {
      regex: /^Min (\d+) frames \/ colony$/,
      replace: (m) => `Angalau masega ${m[1]} / mzinga`,
    },
    {
      regex: /^Days to PSI=1\.0: ~(\d+)d$/,
      replace: (m) => `Siku kufikia uchavushaji kamili: ~siku ${m[1]}`,
    },
    {
      regex: /^Colonies \(([\d.]+) (acre|ha)\)$/,
      replace: (m) => `Mizinga (${m[1]} ${m[2] === "acre" ? "ekari" : "ha"})`,
    },

    // ── PollinationPlanning patterns ────────────────────────────────────────
    {
      regex:
        /^Synced with Precise GPS Hive Placement \((\d+) pads · (\d+) hives · ([\d.]+) ac\)$/,
      replace: (m) =>
        `Imeunganishwa na Ramani ya GPS (vituo ${m[1]} · mizinga ${m[2]} · ekari ${m[3]})`,
    },
    {
      regex: /^Bloom Temp: (\d+)°C · Wind: (\d+) km\/h$/,
      replace: (m) => `Joto la Maua: ${m[1]}°C · Upepo: ${m[2]} km/h`,
    },
    {
      regex: /^Simultaneous Competing Weeds: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Magugu Shindani Wakati wa Maua: ${m[1]}% (athari ${m[2]})`,
    },
    {
      regex: /^Intro at: (.+)$/,
      replace: (m) => `Weka wakati wa: ${m[1]}`,
    },
    {
      regex: /^\+\$([\d,]+) gross value$/,
      replace: (m) => `+$${m[1]} jumla ya thamani`,
    },
    {
      regex: /^Klein D=([\d.]+) · (\d+)% sat$/,
      replace: (m) => `Utegemezi ${m[1]} · Uchavushaji ${m[2]}%`,
    },
    {
      regex:
        /^Scientifically separated from in-bloom weeds: select hedgerow\/cover species that nourish colonies before & after (.+) flowering without competing during anthesis\.$/,
      replace: (m) =>
        `Tofauti na magugu ya msimu wa maua: chagua mimea ya ua inayolisha nyuki kabla na baada ya ${m[1]} kuchanua bila kushindana wakati wa maua.`,
    },

    // ── MOAView & MOACompare patterns ───────────────────────────────────────
    {
      regex: /^Spray Advisory: (.+)$/,
      replace: (m) => `Ushauri wa Dawa za Shamba: ${m[1]}`,
    },
    {
      regex: /^Synced to Hive (\d+)$/,
      replace: (m) => `Imeunganishwa na Mzinga ${m[1]}`,
    },
    {
      regex: /^Hive (\d+) — click to sync panels$/,
      replace: (m) => `Mzinga ${m[1]} — bofya kuona taarifa zake`,
    },
    {
      regex: /^Foraging: (\d+)m$/,
      replace: (m) => `Upeo wa malisho: m ${m[1]}`,
    },
    {
      regex: /^Bloom — (.+)$/,
      replace: (m) => `Maua — ${m[1]}`,
    },
    {
      regex: /^Intensity (\d+)%$/,
      replace: (m) => `Wingi wa maua ${m[1]}%`,
    },
    {
      regex: /^start (.+) · peak (.+) · end (.+)$/,
      replace: (m) => `mwanzo ${m[1]} · kilele ${m[2]} · mwisho ${m[3]}`,
    },
    {
      regex: /^Flight Activity — Hive (\d+)$/,
      replace: (m) => `Safari za Nyuki — Mzinga ${m[1]}`,
    },
    {
      regex: /^(\d+) hives · ([\d.]+) ac$/,
      replace: (m) => `Mizinga ${m[1]} · ekari ${m[2]}`,
    },
    {
      regex:
        /^This run has (\d+) saved versions?\. Save another version from Hive Placement Map to enable comparison\.$/,
      replace: (m) =>
        `Mpango huu una matoleo ${m[1]} pekee. Hifadhi toleo jingine kwenye Ramani ya Kuweka Mizinga ili uweze kulinganisha.`,
    },
    {
      regex: /^MOA filter changes \((\d+)\)$/,
      replace: (m) => `Mabadiliko ya mipangilio (${m[1]})`,
    },
    {
      regex: /^Forecast — Version (A|B) \((.+)\)$/,
      replace: (m) => `Utabiri — Toleo ${m[1]} (${m[2]})`,
    },

    // ── PollinationReports patterns ─────────────────────────────────────────
    {
      regex: /^([\d.]+) bee visits \/ 100 flowers \/ min$/,
      replace: (m) => `Ziara ${m[1]} za nyuki / maua 100 / dak`,
    },
    {
      regex: /^(.+) · Fruit quality (\d+)\/100$/,
      replace: (m) => `${m[1]} · Ubora wa matunda ${m[2]}/100`,
    },
    {
      regex: /^([\d.]+) good bee hrs\/day · Flowers open ([\d.]+)d$/,
      replace: (m) => `Saa ${m[1]} nzuri za nyuki/siku · Maua wazi siku ${m[2]}`,
    },
    {
      regex: /^Hive Drop Spots \((\d+)\)$/,
      replace: (m) => `Vituo vya Kuweka Mizinga (${m[1]})`,
    },
    {
      regex: /^Urgent Field Actions \((\d+)\)$/,
      replace: (m) => `Hatua za Haraka Shambani (${m[1]})`,
    },
    {
      regex: /^At risk: −([\d,]+) kg \(−\$([\d,]+)\)$/,
      replace: (m) => `Hatarini: −kg ${m[1]} (−$${m[2]})`,
    },
    {
      regex: /^([\d.]+) Bee-Hrs\/d$/,
      replace: (m) => `Saa ${m[1]} za Nyuki/siku`,
    },
    {
      regex: /^([\d,]+) \/ ha$/,
      replace: (m) => `${m[1]} / ha`,
    },
  ],
};
