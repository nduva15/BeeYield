import type { SwahiliKamusiModule } from "./types";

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
    "Pollination Planner": "Mpangaji wa Uchavushaji",
    "MOA View": "Mtazamo wa MOA",
    "MOA Run Comparison": "Ulinganisho wa Majaribio ya MOA",
    "Loading MOA View...": "Inapakia Mtazamo wa MOA...",
    "Loading MOA Run Comparison...": "Inapakia Ulinganisho wa Majaribio ya MOA...",
    "Bloom": "Kuchanua",
    "Drill-Down": "Uchambuzi wa Kina",
    "Calcs": "Hesabu",
    "Hive Map": "Ramani ya Mizinga",
    "Flight Map": "Ramani ya Safari za Nyuki",
    "Ask Ceba": "Uliza Ceba",
    "Report": "Ripoti",
    "Yield Lift": "Ongezeko la Mavuno",
    "Harvest Gain": "Ziada ya Mavuno",
    "Saturation": "Ujazo wa Uchavushaji",
    "Bloom Sync": "Uwiano wa Kuchanua",
    "90% Stocking": "Msongamano wa 90%",
    "From Apiary": "Kutoka Shamba la Nyuki",
    "External Field": "Shamba la Nje",
    "External Field Mode": "Hali ya Shamba la Nje",
    "Crop": "Zao",
    "Region / Location": "Mkoa / Eneo",
    "e.g. Your region or county": "k.m. Mkoa au kaunti yako",
    "Field area (acres)": "Ukubwa wa shamba (ekari)",
    "Acreage": "Ekari",
    "Weather factor": "Kipengele cha hali ya hewa",
    "Bloom intensity": "Kiwango cha kuchanua kwa maua",
    "Select apiary": "Chagua shamba la nyuki",
    "Selected Apiary": "Shamba la Nyuki Lililochaguliwa",
    "Not specified": "Haijabainishwa",
    "Loading...": "Inapakia...",
    "Surrounding Florage": "Malisho ya Maua Yanayozunguka",
    "Select all melliferous plants present within 1 km of the field":
      "Chagua mimea yote yenye mbochi iliyopo ndani ya km 1 kutoka shambani",
    "Precision hives": "Mizinga ya usahihi",
    "Contract baseline": "Kiwango cha msingi cha mkataba",
    "Expected set": "Ushikaji wa matunda unaotarajiwa",
    "Yield uplift": "Ongezeko la mavuno",
    "Per-hive coverage": "Eneo la mzinga mmoja",
    "Crop radius": "Nusu kipenyo cha zao",
    "Florage mult": "Kizidisho cha malisho",
    "Activity mult": "Kizidisho cha shughuli",
    "Scenario Comparison": "Ulinganisho wa Mipango",
    "Scheme A vs B · FPA analysis": "Mpango A dhidi ya B · Uchambuzi wa FPA",
    "Current field plan": "Mpango wa sasa wa shamba",
    "Recommended plan": "Mpango unaopendekezwa",
    "Hives per acre": "Mizinga kwa ekari",
    "Frames per hive": "Masega kwa mzinga",
    "Success": "Mafanikio",
    "FPA": "FPA",
    "Yield loss": "Hasara ya mavuno",
    "Save current field plan": "Hifadhi mpango wa sasa wa shamba",
    "Save recommended plan": "Hifadhi mpango unaopendekezwa",
    "Plan comparison": "Ulinganisho wa mipango",
    "Best projected result:": "Matokeo bora yanayotarajiwa:",
    "Yield delta": "Tofauti ya mavuno",
    "Cost delta": "Tofauti ya gharama",
    "No apiary selected": "Hakuna shamba la nyuki lililochaguliwa",
    "Flight potential pending": "Uwezo wa safari za nyuki unasubiriwa",
    "AI Deployment Plan": "Mpango wa AI wa Usambazaji wa Mizinga",
    "Generate a full deployment strategy with ROI estimates":
      "Tengeneza mkakati kamili wa usambazaji pamoja na makadirio ya faida (ROI)",
    "Generate AI deployment plan": "Tengeneza mpango wa AI wa usambazaji",
    "Linked tools:": "Zana zilizounganishwa:",
    "Pulls activity from": "Huvuta data ya shughuli kutoka",
    "Activity Counter": "Kihesabu cha Shughuli",
    "Forecaster": "Mtabiri",
    "and feeds hive plans into": "na kuingiza mipango ya mizinga katika",
    "Hive Placement Map": "Ramani ya Upangaji wa Mizinga",
    "Precision Drilldown": "Uchambuzi wa Kina wa Usahihi",
    "Pollination Planning": "Mipango ya Uchavushaji",
    "Pollination": "Uchavushaji",
    "Planning": "Mipango",
    "Florage-weighted precision model with scenario planning, AI deployment strategy, and plan comparison.":
      "Muundo wa usahihi unaozingatia malisho ya maua pamoja na ulinganisho wa mipango na mkakati wa AI wa usambazaji.",
    "Florage-weighted precision model · scenario comparison · AI deployment plan":
      "Muundo wa usahihi wa malisho · ulinganisho wa mipango · mpango wa AI wa usambazaji",
    "Pollination plan saved.": "Mpango wa uchavushaji umehifadhiwa.",
    "Plan saved to pollination overview.": "Mpango umehifadhiwa kwenye muhtasari wa uchavushaji.",
    "Could not save the plan.": "Haikuweza kuhifadhi mpango.",
    "AI generation failed": "Utengenezaji wa AI umeshindwa",

    // ── Crops & Forage Reference Plants ─────────────────────────────────────
    "Black Locust": "Akasia Nyeusi (Black Locust)",
    "Manuka": "Manuka",
    "Sidr": "Mkunazi (Sidr)",
    "Sunflower": "Alizeti",
    "Almond": "Mlozi",
    "Almonds": "Milozi",
    "Apple": "Tufaha",
    "Apples": "Matufaha",
    "Canola": "Kanola",
    "Linden": "Linden",
    "Eucalyptus": "Mkaratusi",
    "White Clover": "Klove Nyeupe",
    "Clover (White)": "Klove (Nyeupe)",
    "Borage": "Borage",
    "Phacelia": "Phacelia",
    "Coffee": "Kahawa",
    "Mango": "Embe",
    "Macadamia": "Makadamia",
    "Citrus": "Jamii ya Machungwa",
    "Lavender": "Lavenda",
    "Goldenrod": "Goldenrod",
    "Willow": "Mliwa (Willow)",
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
    "Citrus / Oranges": "Jamii ya Machungwa",
    "Beans & Green Grams": "Maharagwe na Pojo",
    "Almonds (CA)": "Milozi (CA)",
    "Blueberries (highbush)": "Bluberi (kichaka kirefu)",

    // ── HpaOptimizer.tsx ────────────────────────────────────────────────────
    "Performance Planning": "Mipango ya Ufanisi",
    "Hive Density": "Msongamano wa Mizinga",
    "Planner": "Mpangaji",
    "Hive Density Planner": "Mpangaji wa Msongamano wa Mizinga",
    "Right-size hive density with live apiary acreage and crop pollination requirements.":
      "Weka msongamano sahihi wa mizinga kwa kutumia ukubwa halisi wa shamba la nyuki na mahitaji ya uchavushaji wa zao.",
    "Field Inputs": "Taarifa za Shamba",
    "Apiary-driven defaults": "Vipimo vya awali kutoka shamba la nyuki",
    "Orchard size": "Ukubwa wa shamba la miti",
    "Trees per acre": "Miti kwa ekari",
    "Orchard density": "Msongamano wa shamba la miti",
    "low": "chini",
    "medium": "wastani",
    "high": "juu",
    "Crop Profile": "Wasifu wa Zao",
    "Live crop requirements": "Mahitaji halisi ya zao",
    "Density": "Msongamano",
    "Results": "Matokeo",
    "Density Results": "Matokeo ya Msongamano",
    "Select an apiary": "Chagua shamba la nyuki",
    "crop profile pending": "wasifu wa zao unasubiriwa",
    "Grade A": "Daraja A",
    "Grade B": "Daraja B",
    "Grade C": "Daraja C",
    "Target FPA": "Lengo la FPA",
    "Frames per acre": "Masega kwa ekari",
    "Required Hives": "Mizinga Inayohitajika",
    "Current Coverage": "Ufunikaji wa Sasa",
    "Current deployment": "Usambazaji wa sasa",
    "Hives per acre with the current apiary inventory.":
      "Mizinga kwa ekari kulingana na idadi ya mizinga uliyonayo sasa.",
    "Planning note": "Dokezo la mpango",
    "Current hive inventory is already meeting or exceeding the target density for this crop profile.":
      "Idadi ya mizinga uliyonayo sasa tayari inakidhi au kuzidi msongamano unaolengwa kwa wasifu wa zao hili.",
    "Target met": "Lengo limefikiwa",

    // ── ColonyHealthPollinationGateCard.tsx ─────────────────────────────────
    "Scan": "Changanua",
    "FrameSense (Scan)": "FrameSense (Changanua)",

    // ── CebaDataDrivenPollinationCard.tsx ───────────────────────────────────
    "CEBA AI · Daily Data-Driven Pollination Match":
      "Ceba AI · Uwiano wa Uchavushaji wa Data ya Kila Siku",
    "Matched to Live Data": "Imeoanishwa na Data Halisi",
    "Apply Live Data": "Tumia Data Halisi",
    "Ask CEBA AI": "Uliza Ceba AI",
    "Flight Window": "Dirisha la Safari za Nyuki",
    "Sentinel-2 NDVI (1.5km)": "Sentinel-2 NDVI (km 1.5)",
    "Syncing...": "Inasawazisha...",
    "Canopy & Soil Moisture": "Unyevu wa Taji na Udongo",
    "Pad Spacing & Flora": "Umbali wa Vituo na Mimea",
    "Recommended action:": "Hatua inayopendekezwa:",

    // ── CropYieldCausalityPanel.tsx ─────────────────────────────────────────
    "Flower temp": "Halijoto ya maua",
    "Air dryness": "Ukavu wa hewa",
    "Nectar flow": "Mtiririko wa mbochi",
    "Storm shift": "Mabadiliko ya dhoruba",
    "Bee distance": "Umbali wa nyuki",
    "Bloom timing": "Muda wa kuchanua",
    "Expected harvest": "Mavuno yanayotarajiwa",
    "Select crop": "Chagua zao",
    "Live Weather": "Hali ya Hewa Halisi",
    "Could not reach weather API. Adjust controls manually.":
      "Haikuweza kufikia huduma ya hali ya hewa. Rekebisha vipimo kwa mkono.",
    "Harvest & Quality": "Mavuno na Ubora",
    "Weather & Bees": "Hali ya Hewa na Nyuki",
    "How to Fix": "Jinsi ya Kurekebisha",
    "Temperature": "Halijoto",
    "Humidity (VPD)": "Unyevunyevu (VPD)",
    "Barometric Pressure": "Shinikizo la Angahewa",
    "Elevation air density baseline": "Msingi wa msongamano wa hewa kulingana na mwinuko",
    "3-Hour Pressure Trend": "Mwelekeo wa Shinikizo (Saa 3)",
    "Storm drop suppressing flights":
      "Kushuka kwa shinikizo la dhoruba kunapunguza safari za nyuki",
    "Pre-front foraging surge": "Ongezeko la utafutaji wa malisho kabla ya mvua",
    "Stable atmospheric pressure": "Shinikizo thabiti la angahewa",
    "Wind Speed": "Kasi ya Upepo",
    "Foraging drops ~50% above 24 km/h":
      "Utafutaji wa malisho hupungua ~50% upepo ukizidi 24 km/h",
    "Forage Flight Reach": "Upeo wa Safari za Malisho",
    "On target": "Kwenye lengo",
    "Source:": "Chanzo:",

    // ── PrecisionDrilldown.tsx ──────────────────────────────────────────────
    "Precision Pollination Spatial Drilldown":
      "Uchambuzi wa Kina wa Usambazaji wa Uchavushaji",
    "2D Cunningham (2016) Exponential Decay Field V(d) = V₀·e^(−d/λ) & Cold-Spot Yield Audit":
      "Uwanja wa Pande Mbili wa Kupungua kwa Umbali (Cunningham 2016) V(d) = V₀·e^(−d/λ) na Ukaguzi wa Maeneo Hafifu",
    "Bloom Phenology": "Hatua za Kuchanua kwa Maua",
    "Calculations": "Hesabu",
    "Ask Ceba AI": "Uliza Ceba AI",
    "Open Pollination Planning": "Fungua Mipango ya Uchavushaji",
    "Close": "Funga",
    "Linked Bloom Phenology:": "Hatua za Kuchanua Zilizounganishwa:",
    "Hives/Acre & Flight Biophysics": "Mizinga/Ekari na Biofizikia ya Safari za Nyuki",
    "BBCH bloom stage": "Hatua ya kuchanua ya BBCH",
    "Generic Symmetrical Grid Mode — Connect Hive Placement Map to Remove Symmetry":
      "Hali ya Gridi Linganifu ya Kawaida — Unganisha Ramani ya Upangaji wa Mizinga Kuondoa Usawa wa Kiotomatiki",
    "Place exact GPS hive pads on your real field shape in Hive Placement Map to automatically drive this Precision Pollination Build.":
      "Weka vituo halisi vya GPS vya mizinga kwenye umbo halisi la shamba lako katika Ramani ya Upangaji wa Mizinga ili kuendesha Muundo huu wa Uchavushaji wa Usahihi.",
    "Compare Generic Grid": "Linganisha Gridi ya Kawaida",
    "Use Linked GPS Polygon": "Tumia Poligoni ya GPS Iliyounganishwa",
    "Edit GPS Placement": "Hariri Upangaji wa GPS",
    "Open Hive Placement": "Fungua Upangaji wa Mizinga",
    "Field Shape": "Umbo la Shamba",
    "Square (1:1)": "Mraba (1:1)",
    "Rectangular (2:1)": "Mstatili (2:1)",
    "Long Strip (4:1)": "Ukanda Mrefu (4:1)",
    "Acres": "Ekari",
    "Hives": "Mizinga",
    "Field Dimensions": "Vipimo vya Shamba",
    "Mean Stigmatic Saturation": "Wastani wa Ujazo wa Uchavushaji",
    "Cold-Spot Area (<75%)": "Eneo Hafifu (<75%)",
    "Anisotropic GPS geometry": "Jiometri halisi ya GPS isiyolinganifu",
    "Actual irregular field boundaries and exact GPS drop coordinates synced directly from Hive Placement Map (zero symmetrical grid assumptions).":
      "Mipaka halisi isiyo linganifu ya shamba na majira halisi ya GPS yamesawazishwa moja kwa moja kutoka Ramani ya Upangaji wa Mizinga (bila makisio ya gridi linganifu).",
    "<60% Cold Spot": "<60% Eneo Hafifu",
    "Step-by-Step Biophysical Placement & Yield Proof":
      "Uthibitisho wa Hatua kwa Hatua wa Upangaji wa Biofizikia na Mavuno",
    "Spatial Exponential Decay (Cunningham 2016):": "Kupungua kwa Umbali (Cunningham 2016):",
    "Active Forager Workforce (Delaplane & Mayer 2000):":
      "Nguvu Kazi ya Nyuki Watafutaji (Delaplane & Mayer 2000):",
    "Klein (2007) Yield Proof:": "Uthibitisho wa Mavuno wa Klein (2007):",

    // ── PollinationCalcs.tsx ────────────────────────────────────────────────
    "Scientific Pollination Calculators & Yield Proof":
      "Vikokotoo vya Kisayansi vya Uchavushaji na Uthibitisho wa Mavuno",
    "Klein et al. (2007) Dependency · Garibaldi et al. (2013) Stigmatic Saturation · Delaplane & Mayer (2000) Forager Workforce":
      "Utegemezi wa Klein et al. (2007) · Ujazo wa Uchavushaji wa Garibaldi et al. (2013) · Nguvu Kazi ya Delaplane & Mayer (2000)",
    "Drill-Down Grid": "Gridi ya Uchambuzi wa Kina",
    "Re-Sync Pads": "Sawazisha Tena Vituo",
    "Edit Placement": "Hariri Upangaji",
    "Currently assuming uniform field coverage (100% spatial symmetry). Place GPS hive pads to factor in real field shape and cold spots.":
      "Kwa sasa inakisia ufunikaji sawa wa shamba (usawa wa 100%). Weka vituo vya GPS vya mizinga kuzingatia umbo halisi la shamba na maeneo hafifu.",
    "Open Hive Placement Map": "Fungua Ramani ya Upangaji wa Mizinga",
    "Bloom Phenology Link:": "Kiungo cha Hatua za Kuchanua:",
    "Crop Species": "Aina ya Zao",
    "Orchard / Field Area (ha)": "Ukubwa wa Shamba / Bustani (ha)",
    "Deployed Hives": "Mizinga Iliyowekwa",
    "Bloom Start Date": "Tarehe ya Kuanza Kuchanua",
    "Projected Yield Lift": "Ongezeko la Mavuno Linalotarajiwa",
    "Stigmatic Saturation S(v)": "Ujazo wa Uchavushaji S(v)",
    "Optimal Hives (≥90% Set)": "Mizinga Bora (Ushikaji ≥90%)",
    "Agronomic ROI": "Faida ya Kilimo (ROI)",
    "Diminishing-Returns Pollination Response Curve":
      "Mchoro wa Mwitikio wa Uchavushaji na Faida Inayopungua",
    "90% saturation target": "Lengo la ujazo wa 90%",
    "Stocking Density (Hives / ha)": "Msongamano wa Mizinga (Mizinga / ha)",
    "Klein et al. (2007) Dependency:": "Utegemezi wa Klein et al. (2007):",
    "Transport, Economics & Bloom Schedule": "Usafiri, Uchumi na Ratiba ya Kuchanua",
    "Distance (km)": "Umbali (km)",
    "Hives/truck": "Mizinga/lori",
    "Hive $/season": "Gharama ya mzinga $/msimu",
    "Round-trip transport": "Usafiri wa kwenda na kurudi",
    "Surplus Honey (50/50)": "Asali ya Ziada (50/50)",
    "Bloom start": "Kuanza kuchanua",
    "Peak bloom & stigmatic check": "Kilele cha kuchanua na ukaguzi wa uchavushaji",
    "Remove hives (petal fall +2d)": "Ondoa mizinga (kuanguka kwa petali +siku 2)",
    "50/50 surplus honey check (<18.5% moisture)":
      "Ukaguzi wa asali ya ziada 50/50 (unyevu <18.5%)",
    "Grounded Agronomist Action Plan": "Mpango wa Hatua wa Mtaalamu wa Kilimo",
    "Strictly bound to the computed Klein/Garibaldi biophysical metrics above.":
      "Umejengwa moja kwa moja juu ya vipimo vya kisayansi vya Klein/Garibaldi hapo juu.",
    "Generating...": "Inatengeneza...",
    "Generate Scientific Brief": "Tengeneza Muhtasari wa Kisayansi",
    "Scientific pollination brief generated":
      "Muhtasari wa kisayansi wa uchavushaji umetengenezwa",

    // ── YieldProjection.tsx ─────────────────────────────────────────────────
    "Harvest Calculator &": "Kikokotoo cha Mavuno na",
    "Yield Projection": "Utabiri wa Mavuno",
    "Harvest Calculator & Yield Projection": "Kikokotoo cha Mavuno na Utabiri wa Mavuno",
    "Unified realistic harvest math: 50/50 ethical reserve, colony deaths, absconding, Varroa, drought & live IoT scales":
      "Hesabu halisi za mavuno: akiba ya kimaadili ya 50/50, vifo vya makundi, kutoroka kwa nyuki, Kupe wa Varroa, ukame na mizani ya IoT",
    "Ceba AI Forecast": "Utabiri wa Ceba AI",
    "Export realistic forecast to CSV": "Hamisha utabiri halisi kwenda CSV",
    "Export realistic forecast report to PDF": "Hamisha ripoti ya utabiri halisi kwenda PDF",
    "Save": "Hifadhi",
    "Blended": "Mchanganyiko",
    "Frames Calc": "Hesabu ya Masega",
    "IoT Scale": "Mizani ya IoT",
    "Hive & IoT Device Data": "Data ya Mzinga na Vifaa vya IoT",
    "No Hardware Synced (Manual Data Mode)":
      "Hakuna Kifaa Kilichosawazishwa (Hali ya Mkono)",
    "Refresh Hives and Devices": "Onyesha Upya Mizinga na Vifaa",
    "No registered hives logged in your account yet.":
      "Hakuna mizinga iliyosajiliwa kwenye akaunti yako bado.",
    "Apiaries & Hives manager": "Usimamizi wa Mashamba na Mizinga",
    "Target Colony / Hive": "Kundi / Mzinga Unaolengwa",
    "Manual Simulation Mode (No Logged Hives)":
      "Hali ya Kuiga kwa Mkono (Hakuna Mizinga Iliyosajiliwa)",
    "No hives logged yet — Add in Apiaries & Hives":
      "Hakuna mizinga bado — Ongeza kwenye Mashamba na Mizinga",
    "Hives Included in Flow": "Mizinga Inayohusika kwenye Mtiririko",
    "Hardware Link Status": "Hali ya Muunganisho wa Kifaa",
    "Manual Data Mode": "Hali ya Data ya Mkono",
    "No scale synced on this hive (Manual)":
      "Hakuna mizani iliyosawazishwa kwenye mzinga huu (Mkono)",
    "SCALE SYNCED": "MIZANI IMESAWAZISHWA",
    "MANUAL": "MKONO",
    "Fleet Attrition, Frames & Flow": "Upotevu wa Makundi, Masega na Mtiririko",
    "Realistic colony survival (deaths, weak hives, absconding), frame harvest math & flow dates.":
      "Uhai halisi wa makundi (vifo, mizinga dhaifu, kutoroka), hesabu ya masega na tarehe za mtiririko.",
    "Colony Losses & Threshold": "Hasara za Makundi na Kiwango cha Chini",
    "Dead Hives": "Mizinga Iliyokufa",
    "Weak Hives": "Mizinga Dhaifu",
    "Abscond %": "Kutoroka %",
    "Seasons / Year": "Misimu / Mwaka",
    "1 Season (Single flow)": "Msimu 1 (Mtiririko mmoja)",
    "2 Seasons (Kenya Long+Short)": "Misimu 2 (Masika + Vuli Kenya)",
    "3 Seasons (Multi-floral)": "Misimu 3 (Maua mbalimbali)",
    "Low-Harvest Alert (kg/yr)": "Tahadhari ya Mavuno Duni (kg/mwaka)",
    "Frame & Crop Harvest Calc": "Kikokotoo cha Masega na Mavuno ya Zao",
    "Hive / Frame Type": "Aina ya Mzinga / Sega",
    "Region (Reserve)": "Mkoa (Akiba)",
    "Honey Frames": "Masega ya Asali",
    "Capped Fill %": "Ujazo Uliofunikwa %",
    "Extract Loss %": "Upotevu wa Ukamuaji %",
    "Primary Crop / Forage": "Zao Kuu / Malisho ya Nyuki",
    "Acres (opt.)": "Ekari (hiari)",
    "Plan Pollination": "Panga Uchavushaji",
    "Colony Available Date": "Tarehe ya Kuwepo kwa Kundi",
    "Date colonies enter site": "Tarehe makundi yanaingia shambani",
    "Target Harvest / Pull Date": "Tarehe Inayolengwa ya Kuvuna",
    "Super pulling window": "Dirisha la kuondoa masega ya juu",
    "Bloom Flow Cycle Duration": "Muda wa Mzunguko wa Mtiririko wa Maua",
    "Effective Foraging Days:": "Siku Halisi za Utafutaji wa Malisho:",
    "Brood Chamber Frames": "Masega ya Chumba cha Kizazi",
    "Colony Population Strength": "Nguvu ya Idadi ya Kundi",
    "Weak (20%)": "Dhaifu (20%)",
    "Standard (80%)": "Wastani (80%)",
    "Hyper-Colony (120%)": "Kundi Lenye Nguvu Sana (120%)",
    "Net Scale Honey Surplus:": "Ziada Halisi ya Asali kwenye Mizani:",
    "Anomalies, Weather & IoT Scale": "Kasoro, Hali ya Hewa na Mizani ya IoT",
    "Account for Varroa, drought, pests, disease, pesticides, and live scale/weather vitals.":
      "Zingatia Kupe wa Varroa, ukame, wadudu, magonjwa, viuatilifu, na vipimo halisi vya mizani na hali ya hewa.",
    "Field Anomaly Modifiers": "Virekebisho vya Kasoro za Shambani",
    "No penalty": "Hakuna upungufu",
    "Varroa Mite Load (300-bee wash %)":
      "Kiwango cha Kupe wa Varroa (Osho la nyuki 300 %)",
    "Drought / Dearth": "Ukame / Uhaba wa Malisho",
    "None (Normal rains)": "Hakuna (Mvua za kawaida)",
    "Mild Dry Spell (-25%)": "Ukavu Mdogo (-25%)",
    "Severe Drought (-60%)": "Ukame Mkali (-60%)",
    "Pests / Predators": "Wadudu / Wanyama Waharibifu",
    "None / Controlled": "Hakuna / Wamedhibitiwa",
    "Moderate SHB/Ants (-15%)": "Wastani SHB/Siafu (-15%)",
    "Severe Raid/Moth (-40%)": "Uvamizi Mkali/Nondo (-40%)",
    "Brood Disease (-35%)": "Ugonjwa wa Kizazi (-35%)",
    "Queenless (-45%)": "Bila Malkia (-45%)",
    "Pesticide Drift (-45%)": "Mpeperusho wa Viuatilifu (-45%)",
    "Hive Internal / Ambient Temp": "Halijoto ya Ndani ya Mzinga / Nje",
    "Too Cold (10°C)": "Baridi Sana (10°C)",
    "Optimal Brood (34.5°C)": "Bora kwa Kizazi (34.5°C)",
    "Heat Stress (40°C)": "Msongo wa Joto (40°C)",
    "Relative Humidity": "Unyevunyevu wa Hewa",
    "Arid (20%)": "Kavu Sana (20%)",
    "Optimal Ripening (55-65%)": "Bora kwa Kuiva Asali (55-65%)",
    "Humid (95%)": "Unyevunyevu Mwingi (95%)",
    "Gross Scale Reading": "Kipimo cha Jumla cha Mizani",
    "Equipment Tare (kg)": "Uzito wa Vifaa Tupu (kg)",
    "Boxes + brood cluster tare": "Uzito wa masanduku na kundi la kizazi",
    "Diurnal Influx (kg/d)": "Ongezeko la Kila Siku (kg/siku)",
    "Load cell net daily delta": "Tofauti halisi ya kila siku ya mizani",
    "Barometric Pressure (hPa)": "Shinikizo la Angahewa (hPa)",
    "High (Clear Flight Window)": "Juu (Dirisha Zuri la Safari)",
    "Normal Pressure": "Shinikizo la Kawaida",
    "Low (Storm Risk)": "Chini (Hatari ya Dhoruba)",
    "Florage & Nectar Flow Score": "Alama ya Malisho na Mtiririko wa Mbochi",
    "Wind Velocity (km/h)": "Kasi ya Upepo (km/h)",
    "Precipitation (mm/d)": "Mvua (mm/siku)",
    "Bulk Honey Price / kg (KES)": "Bei ya Jumla ya Asali / kg (KES)",
    "Bioclimatic Limiting Factors": "Vikwazo vya Hali ya Hewa na Biolojia",
    "Colony Survival": "Uhai wa Kundi",
    "Anomaly Health": "Afya Dhidi ya Kasoro",
    "Flow Window": "Dirisha la Mtiririko",
    "Flight Dynamics": "Mienendo ya Safari",
    "Florage Influx": "Mtiririko wa Malisho",
    "Temp Window": "Dirisha la Halijoto",
    "Factor %": "Kipengele %",
    "Projected Crop Outcomes": "Matokeo ya Mavuno Yanayotarajiwa",
    "Annual Yield / Hive": "Mavuno ya Mwaka / Mzinga",
    "Season / Hive (Real)": "Msimu / Mzinga (Halisi)",
    "Total Apiary Crop": "Jumla ya Mavuno ya Shamba",
    "Realistic Revenue": "Mapato Halisi",
    "Cumulative Scale Honey Accumulation (kg)": "Mkusanyiko wa Asali kwenye Mizani (kg)",
    "Total Honey on Scale": "Jumla ya Asali kwenye Mizani",
    "Daily Inflow": "Mtiririko wa Kila Siku",
    "Realistic Ethical Formula Breakdown": "Mchanganuo wa Fomula Halisi ya Kimaadili",
    "Ceba AI Realistic Harvest & Survival Assessment":
      "Tathmini Halisi ya Ceba AI ya Mavuno na Uhai wa Makundi",
    "Running realistic mortality, anomaly & ethical reserve assessment...":
      "Inafanya tathmini halisi ya vifo, kasoro na akiba ya kimaadili...",
    "Apiary & Hive Hardware History": "Historia ya Shamba la Nyuki na Vifaa vya Mizinga",
    "History of user apiaries, connected IoT devices, real-time sensor vitals, and past harvest yields.":
      "Historia ya mashamba ya nyuki, vifaa vya IoT vilivyounganishwa, vipimo vya vihisi vya moja kwa moja, na mavuno ya awali.",
    "Apiaries & Device-Linked Hives": "Mashamba ya Nyuki na Mizinga Yenye Vifaa",
    "Saved Projection Scenarios": "Mipango ya Utabiri Iliyohifadhiwa",
    "Filter by apiary, hive name, or device serial...":
      "Chuja kwa shamba la nyuki, jina la mzinga, au namba ya kifaa...",
    "All Hives": "Mizinga Yote",
    "Unsynced": "Isiyosawazishwa",
    "Refresh Apiary & Device Data": "Onyesha Upya Data ya Shamba na Vifaa",
    "Project From Hive": "Tabiri Kutoka Mzinga",
    "Load this hive's vitals into the yield projection calculator":
      "Pakia vipimo vya mzinga huu kwenye kikokotoo cha utabiri wa mavuno",
    "Connected Hardware": "Kifaa Kilichounganishwa",
    "ONLINE": "MTANDAONI",
    "No hardware device synced": "Hakuna kifaa kilichosawazishwa",
    "Manual Data": "Data ya Mkono",
    "Temp": "Halijoto",
    "Humidity": "Unyevunyevu",
    "Pressure": "Shinikizo",
    "Scale Wt": "Uzito wa Mizani",
    "Data recorded:": "Data ilirekodiwa:",
    "Past Extractions:": "Ukamuaji wa Awali:",
    "Hide Data Timeline": "Ficha Ratiba ya Data",
    "View Recent Sensor Logs": "Tazama Kumbukumbu za Vihisi za Hivi Karibuni",
    "Time": "Muda",
    "Hum": "Unyevu",
    "Weight": "Uzito",
    "Source": "Chanzo",
    "No user apiaries or hives found.": "Hakuna mashamba ya nyuki au mizinga iliyopatikana.",
    "Log your colonies in the Apiaries & Hives section to track real-time data, IoT sensors, and historical harvest yields.":
      "Sajili makundi yako katika sehemu ya Mashamba na Mizinga ili kufuatilia data ya moja kwa moja, vihisi vya IoT, na historia ya mavuno.",
    "Scenario / Hive": "Mpango / Mzinga",
    "Flow Days": "Siku za Mtiririko",
    "kg / Hive": "kg / Mzinga",
    "Total Crop": "Jumla ya Mavuno",
    "Est. Revenue": "Makadirio ya Mapato",
    "Calculated On": "Ilihesabiwa Tarehe",
    "Delete Scenario": "Futa Mpango",
    "No projection scenarios saved yet. Configure a projection above and click \"Save Projection\".":
      "Hakuna mipango ya utabiri iliyohifadhiwa bado. Weka vipimo hapo juu kisha bofya \"Hifadhi\".",
    "Synced Crop Nectar Viscosity (VPD) × Dual Honey & Pollination Economics":
      "Uwiano wa Uzito wa Mbochi wa Zao (VPD) × Uchumi Pacha wa Asali na Uchavushaji",
    "VPD-Adjusted Surplus Honey": "Asali ya Ziada Iliyorekebishwa kwa VPD",
    "Crop Harvest Gain": "Ziada ya Mavuno ya Zao",
    "Recoverable Microclimate Gap": "Pengo la Hali ya Hewa Linaloweza Kuokolewa",
    "Never": "Kamwe",
    "Just now": "Sasa hivi",
    "Weight scale data synchronized from database":
      "Data ya mizani imesawazishwa kutoka hifadhidata",
    "AI harvest forecast ready": "Utabiri wa AI wa mavuno uko tayari",
    "Yield Projection saved to database": "Utabiri wa Mavuno umehifadhiwa kwenye hifadhidata",
    "Saved to local projection scenario log":
      "Imehifadhiwa kwenye kumbukumbu ya mipango ya utabiri",

    // ── PollinationCharts.tsx ───────────────────────────────────────────────
    "Pollination Data & Analytics": "Data na Uchambuzi wa Uchavushaji",
    "Crop weather curves, pollination dependency, and colony trends":
      "Michoro ya hali ya hewa ya mazao, utegemezi wa uchavushaji, na mienendo ya makundi",
    "Crop Weather & VPD Yield": "Hali ya Hewa ya Zao na Mavuno ya VPD",
    "Stocking Density (PSI)": "Msongamano wa Mizinga (PSI)",
    "Crop Dependencies": "Utegemezi wa Mazao",
    "Economic Value": "Thamani ya Kiuchumi",
    "Seasonal Patterns": "Mienendo ya Msimu",
    "Colony Losses": "Hasara za Makundi",
    "Temperature (°C) vs. Marketable Yield (kg/ha)":
      "Halijoto (°C) dhidi ya Mavuno Yanayouzika (kg/ha)",
    "Yield (kg/ha)": "Mavuno (kg/ha)",
    "Relative Humidity (%) vs. Yield (kg/ha) — VPD Desiccation & Clumping":
      "Unyevunyevu (%) dhidi ya Mavuno (kg/ha) — Kukauka kwa VPD na Kuganda kwa Chavua",
    "Recoverable Loss": "Hasara Inayoweza Kuokolewa",
    "Crop Pollination Dependency (%)": "Utegemezi wa Zao kwa Uchavushaji (%)",
    "Percentage of crop yield dependent on bee pollination":
      "Asilimia ya mavuno ya zao inayotegemea uchavushaji wa nyuki",
    "Dependency": "Utegemezi",
    "Global pollination value/yr": "Thamani ya uchavushaji duniani/mwaka",
    "Crops need pollinators": "Mazao yanayohitaji wachavushaji",
    "Leading food crops": "Mazao makuu ya chakula",
    "Global food from bees": "Chakula duniani kutokana na nyuki",
    "Economic Value of Pollination by Region":
      "Thamani ya Kiuchumi ya Uchavushaji kwa Kanda",
    "Annual pollination services value in billions USD":
      "Thamani ya kila mwaka ya huduma za uchavushaji kwa mabilioni ya USD",
    "Value": "Thamani",
    "Asia-Pacific": "Asia-Pasifiki",
    "Europe": "Ulaya",
    "North America": "Amerika Kaskazini",
    "Latin America": "Amerika ya Kusini",
    "Africa": "Afrika",
    "Middle East": "Mashariki ya Kati",
    "Total: $577B/year": "Jumla: $577B/mwaka",
    "Seasonal Pollination Activity Index": "Kipimo cha Shughuli za Uchavushaji kwa Msimu",
    "Relative pollination activity by pollinator type throughout the year (Northern Hemisphere)":
      "Kiwango cha shughuli za uchavushaji kulingana na aina ya mchavushaji kwa mwaka mzima (Kizio cha Kaskazini)",
    "Honey Bees": "Nyuki wa Asali",
    "Wild Bees": "Nyuki wa Pori",
    "Bumblebees": "Nyuki Wakubwa (Bumblebees)",
    "Pollination Stocking Density Lookup (PSI & Frames per Acre)":
      "Kigezo cha Msongamano wa Mizinga ya Uchavushaji (PSI na Masega kwa Ekari)",
    "Instant colony stocking density, minimum frames of bees, and side-by-side crop comparison":
      "Msongamano wa haraka wa makundi, kiwango cha chini cha masega ya nyuki, na ulinganisho wa mazao",
    "Export CSV": "Hamisha CSV",
    "Stocking density CSV exported": "CSV ya msongamano wa mizinga imehamishwa",
    "Area (Acres)": "Eneo (Ekari)",
    "Area (Hectares)": "Eneo (Hekta)",
    "Area Unit": "Kipimo cha Eneo",
    "Hectares": "Hekta",
    "Recommended Colonies": "Makundi Yanayopendekezwa",
    "Frames of Bees Needed": "Masega ya Nyuki Yanayohitajika",
    "Bloom Window": "Dirisha la Kuchanua",
    "Agronomy Note": "Dokezo la Kilimo",
    "Compare Crops (select up to 3)": "Linganisha Mazao (chagua hadi 3)",
    "Hives / Acre": "Mizinga / Ekari",
    "Hives / Ha": "Mizinga / Ha",
    "Frames Needed": "Masega Yanayohitajika",
    "Bloom Days": "Siku za Kuchanua",
    "Flies and bees co-pollinate; warm morning weather critical.":
      "Nzi na nyuki huchavusha pamoja; hali ya hewa yenye joto asubuhi ni muhimu sana.",
    "Dichogamous bloom (Type A/B); needs heavy bee saturation.":
      "Maua yanayochanua kwa zamu (Aina A/B); yanahitaji msongamano mkubwa wa nyuki.",
    "Dense racemes benefit from interior block drops.":
      "Vichala vizito vya maua hunufaika na mizinga inayowekwa ndani ya shamba.",
    "Target ~1 honey bee per head during peak bloom.":
      "Lenga takriban nyuki 1 wa asali kwa kila ua la alizeti wakati wa kilele cha kuchanua.",
    "Female flowers require 8–12 morning visits for symmetrical fruit.":
      "Maua ya kike yanahitaji ziara 8–12 za asubuhi ili kutoa tunda lenye umbo zuri.",
    "Boosts berry weight ~20%; short post-rain mass bloom.":
      "Huongeza uzito wa buni kwa ~20%; kuchanua kwa pamoja kwa muda mfupi baada ya mvua.",
    "High nectar reward; boosts fruit size and citrus honey.":
      "Mbochi mwingi; huongeza ukubwa wa matunda na uzalishaji wa asali ya machungwa.",
    "Tripping keeled flowers increases pod fill and reduces drop.":
      "Kufungua maua huongeza ujazo wa maganda na kupunguza kuanguka kwa maua.",
    "Grade-A >=8-frame colonies mandatory.":
      "Makundi ya Daraja A yenye masega ≥8 ni ya lazima.",
    "King bloom drives top fruit set.":
      "Maua ya kwanza (king bloom) huleta ushikaji bora zaidi wa matunda.",
    "High stocking density boosts berry mass.":
      "Msongamano mkubwa wa mizinga huongeza uzito wa matunda ya bluberi.",
    "Under-pollination causes deformed berries.":
      "Uchavushaji duni husababisha stroberi zenye maumbo yaliyoharibika.",
    "US Annual Colony Loss Rate (%)":
      "Kiwango cha Kila Mwaka cha Upotevu wa Makundi Marekani (%)",
    "Managed honey bee colony losses reported by the Bee Informed Partnership":
      "Upotevu wa makundi ya nyuki wa asali uliorekodiwa na Bee Informed Partnership",
    "Colony Loss": "Upotevu wa Kundi",
    "Peak loss (2023)": "Upotevu wa juu zaidi (2023)",
    "10-year average": "Wastani wa miaka 10",
    "Acceptable threshold": "Kiwango kinachokubalika",

    // ── PollinationPlanning.tsx ─────────────────────────────────────────────
    "Scientific Pollination Planning & Bloom Synchrony":
      "Mipango ya Kisayansi ya Uchavushaji na Uwiano wa Kuchanua",
    "Separates simultaneous floral competition (Free 1993) from off-season nutritional buffers · Zero-harm pesticide interlock":
      "Hutenganisha ushindani wa maua wakati wa kuchanua (Free 1993) na malisho ya lishe nje ya msimu · Udhibiti wa viuatilifu bila madhara",
    "Re-Sync GPS Pads": "Sawazisha Tena Vituo vya GPS",
    "Target Crop": "Zao Linalolengwa",
    "Total Acreage (ac)": "Jumla ya Ekari (ac)",
    "Sourcing Region": "Eneo la Chanzo",
    "Precision Stocking (≥90% Set)": "Msongamano wa Usahihi (Ushikaji ≥90%)",
    "Proven Yield Lift": "Ongezeko la Mavuno Lililothibitishwa",
    "Incremental Crop Mass": "Uzito wa Ziada wa Zao",
    "Net Agronomic ROI": "Faida Halisi ya Kilimo (ROI)",
    "Off-Season Nutritional Buffer Flora (Pre- & Post-Bloom Only)":
      "Mimea ya Lishe ya Nje ya Msimu (Kabla na Baada ya Kuchanua Tu)",
    "Mandatory Pollinator Spray-Safety Interlock":
      "Kizuizi cha Lazima cha Usalama wa Unyunyiziaji kwa Wachavushaji",
    "Generate Evidence-Backed Field Deployment Plan":
      "Tengeneza Mpango wa Usambazaji Shambani Wenye Ushahidi",
    "Includes bloom timing, spatial drop spacing, floral competition control, and bagged-flower yield proof protocol.":
      "Inajumuisha muda wa kuchanua, umbali wa vituo vya mizinga, udhibiti wa ushindani wa maua, na utaratibu wa uthibitisho wa mavuno kwa maua yaliyofunikwa.",
    "Building Plan...": "Inaunda Mpango...",
    "Generate Scientific Plan": "Tengeneza Mpango wa Kisayansi",
    "Scientific deployment plan generated": "Mpango wa kisayansi wa usambazaji umetengenezwa",

    // ── MOAView.tsx ─────────────────────────────────────────────────────────
    "Multi-Objective Apiary View": "Mtazamo wa Malengo Mengi wa Shamba la Nyuki",
    "Map · bloom · flight · coverage · diagnostics — synced per version":
      "Ramani · kuchanua · safari · ufunikaji · uchunguzi — imesawazishwa kwa kila toleo",
    "— run —": "— jaribio —",
    "— no versions —": "— hakuna matoleo —",
    "Map PDF": "PDF ya Ramani",
    "Map + Panels PDF": "PDF ya Ramani na Paneli",
    "Save filters": "Hifadhi vichujio",
    "SPRAY LOCKOUT ACTIVE (BBCH 61–65) — Nighttime Only 22:00–04:30":
      "KIZUIZI CHA UNYUNYIZIAJI KIKO HAI (BBCH 61–65) — Usiku Tu 22:00–04:30",
    "Crop override:": "Badilisha zao:",
    "(use run crop)": "(tumia zao la jaribio)",
    "From:": "Kuanzia:",
    "To:": "Hadi:",
    "Panels:": "Paneli:",
    "Coverage": "Ufunikaji",
    "Flight": "Safari",
    "Diagnostics": "Uchunguzi",
    "clear": "ondoa",
    "No saved harvest runs yet. Save a run from the Harvest Calculator to load the MOA view.":
      "Hakuna majaribio ya mavuno yaliyohifadhiwa bado. Hifadhi jaribio kutoka Kikokotoo cha Mavuno ili kupakia Mtazamo wa MOA.",
    "Pollination Coverage": "Ufunikaji wa Uchavushaji",
    "Field area": "Ukubwa wa shamba",
    "Total coverage": "Jumla ya ufunikaji",
    "Coverage %": "Ufunikaji %",
    "HHI": "HHI",
    "No matching bloom observations.": "Hakuna uchunguzi wa kuchanua unaolingana.",
    "Flight Activity (all hives)": "Shughuli za Safari za Nyuki (mizinga yote)",
    "Total bees/min": "Jumla ya nyuki/dak",
    "Avg pollen loads": "Wastani wa mizigo ya chavua",
    "Observations": "Uchunguzi",
    "Combined Bloom × Flight Diagnostics": "Uchunguzi Pamoja wa Kuchanua × Safari",
    "Run AI diagnostics": "Endesha uchunguzi wa AI",
    "Click above to generate gap analysis, placement actions, and feeding/florage plan.":
      "Bofya hapo juu kutengeneza uchambuzi wa pengo, hatua za upangaji, na mpango wa ulishaji/malisho.",
    "Run Summary": "Muhtasari wa Jaribio",
    "Region": "Mkoa",
    "Apiary": "Shamba la Nyuki",
    "Save failed": "Uhifadhi umeshindwa",
    "MOA view saved to version": "Mtazamo wa MOA umehifadhiwa kwenye toleo",
    "AI generation failed. Please try again.":
      "Utengenezaji wa AI umeshindwa. Tafadhali jaribu tena.",
    "MOA PDF exported": "PDF ya MOA imehamishwa",
    "PDF export failed": "Uhamishaji wa PDF umeshindwa",

    // ── MOACompare.tsx ──────────────────────────────────────────────────────
    "Overlay two saved version snapshots side-by-side and diff forecast, layout, and filters":
      "Linganisha picha mbili za matoleo yaliyohifadhiwa bega kwa bega na uone tofauti za utabiri, mpangilio, na vichujio",
    "Saved run": "Jaribio lililohifadhiwa",
    "— choose —": "— chagua —",
    "Version A (baseline)": "Toleo A (msingi)",
    "Version B (compare)": "Toleo B (linganisho)",
    "Pick a saved run above to compare its versions.":
      "Chagua jaribio lililohifadhiwa hapo juu ili kulinganisha matoleo yake.",
    "Differences": "Tofauti",
    "Field vertices": "Pembe za shamba",
    "Local estimate": "Makadirio ya ndani",
    "Prompt variant": "Aina ya maelekezo",
    "No forecast saved.": "Hakuna utabiri uliohifadhiwa.",
    "Version A": "Toleo A",
    "Version B": "Toleo B",
    "hives": "mizinga",
    "field verts": "pembe za shamba",
    "kg est.": "makadirio kg",

    // ── PollinationReports.tsx ──────────────────────────────────────────────
    "Pollination Report": "Ripoti ya Uchavushaji",
    "Farm Pollination Report": "Ripoti ya Uchavushaji wa Shamba",
    "Hide Inputs": "Ficha Vipimo",
    "Edit Inputs": "Hariri Vipimo",
    "Bloom stage": "Hatua ya kuchanua",
    "Area (ha)": "Eneo (ha)",
    "Frames / hive": "Masega / mzinga",
    "Temp (°C)": "Halijoto (°C)",
    "Expected Harvest": "Mavuno Yanayotarajiwa",
    "Active Bee Hours / Day": "Saa Hai za Nyuki / Siku",
    "Pollination Score": "Alama ya Uchavushaji",
    "Bloom & Bee Match": "Uwiano wa Kuchanua na Nyuki",
    "Summary & Actions": "Muhtasari na Hatua",
    "Weather & Harvest": "Hali ya Hewa na Mavuno",
    "Crop Guides": "Miongozo ya Mazao",
    "Verification Certificate": "Cheti cha Uthibitisho",
    "Seasonal Bee-Hours": "Saa za Nyuki kwa Msimu",
    "Colony Grade": "Daraja la Kundi",
    "Packout Effect": "Athari ya Ubora wa Matunda",
    "Fix to protect harvest": "Rekebisha kulinda mavuno",
    "Everything is on track — bee activity, hive strength, coverage, and bloom timing look great.":
      "Kila kitu kiko sawa — shughuli za nyuki, nguvu ya mizinga, ufunikaji, na muda wa kuchanua ni bora.",
    "How to Boost Your Harvest": "Jinsi ya Kuongeza Mavuno Yako",
    "Sorted by highest extra income": "Imepangwa kuanzia mapato ya ziada ya juu zaidi",
    "All parameters are currently within optimal scientific bounds.":
      "Vipimo vyote kwa sasa viko ndani ya viwango bora vya kisayansi.",
    "Cold Spots": "Maeneo Hafifu",
    "Decay λ_eff": "Kupungua λ_eff",
    "Pad": "Kituo",
    "GPS Coordinates": "Majira ya GPS",
    "Entrance Bearing": "Mwelekeo wa Mlango",
    "Local Saturation": "Ujazo wa Eneo",
    "Published Crop Benchmarks": "Viwango Vilivyochapishwa vya Mazao",
    "Tap any crop to switch audit": "Gusa zao lolote kubadilisha ukaguzi",
    "Published Yield Lift": "Ongezeko la Mavuno Lililochapishwa",
    "Bee-Hrs/ha/d": "Saa za Nyuki/ha/siku",
    "Visits/100 Flw/m": "Ziara/Maua 100/dak",
    "Reference": "Rejea",
    "Downloaded report HTML (open to print PDF)":
      "Ripoti ya HTML imepakuliwa (fungua ili kuchapisha PDF)",
    "Exported CSV report": "Ripoti ya CSV imehamishwa",
    "Exported JSON audit": "Ukaguzi wa JSON umehamishwa",
  },

  patterns: [
    // ── PollinationEngine & PrecisionDrilldown dynamic banners ──────────────
    {
      regex:
        /^Flowers stay open ([\d.]+) days · ([\d.]+) good bee hrs\/day · Target ([\d.]+) bee hrs\/ha$/,
      replace: (m) =>
        `Maua hubaki wazi siku ${m[1]} · saa ${m[2]} nzuri za nyuki/siku · Lengo saa ${m[3]} za nyuki/ha`,
    },
    {
      regex:
        /^Flowers stay open ([\d.]+) days · ([\d.]+) of ([\d.]+) good bee hrs\/day · Target ([\d.]+) bee hrs\/ha$/,
      replace: (m) =>
        `Maua hubaki wazi siku ${m[1]} · saa ${m[2]} kati ya ${m[3]} nzuri za nyuki/siku · Lengo saa ${m[4]} za nyuki/ha`,
    },
    {
      regex: /^CI \+([\d.]+)[–-]([\d.]+)%$/,
      replace: (m) => `CI +${m[1]}–${m[2]}%`,
    },
    {
      regex: /^95% CI: \+([\d.]+)% [–-] \+([\d.]+)%$/,
      replace: (m) => `95% CI: +${m[1]}% – +${m[2]}%`,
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
      replace: (m) => `Faida (ROI) ${m[1]}×`,
    },
    {
      regex: /^Expected colony activity: (\d+) bees\/min$/,
      replace: (m) => `Shughuli za kundi zinazotarajiwa: nyuki ${m[1]}/dak`,
    },
    {
      regex: /^\((\d+) selected · ([\d.]+)× multiplier\)$/,
      replace: (m) => `(Mimea ${m[1]} imechaguliwa · kizidisho ${m[2]}×)`,
    },
    {
      regex:
        /^Target FPA is ([\d.]+)\. Current apiary inventory is (\d+) hives across ([\d.]+) acres\.$/,
      replace: (m) =>
        `Lengo la FPA ni ${m[1]}. Idadi ya sasa ya shamba la nyuki ni mizinga ${m[2]} kwenye ekari ${m[3]}.`,
    },
    {
      regex:
        /^Applied today's trained data points \(([\d.]+)× hive density, ([\d.]+)h flight\) to Pollination Planning\.$/,
      replace: (m) =>
        `Data ya mafunzo ya leo (msongamano ${m[1]}×, saa ${m[2]} za safari) imetumika kwenye Mipango ya Uchavushaji.`,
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
        `Ongeza mizinga ${m[1]} zaidi au imarisha nguvu ya masega ili kufikia msongamano unaolengwa wa uchavushaji.`,
    },
    {
      regex: /^(\d+) adjusted trees \/ acre$/,
      replace: (m) => `Miti ${m[1]} iliyorekebishwa / ekari`,
    },
    {
      regex: /^(\d+) target frames \/ hive$/,
      replace: (m) => `Masega ${m[1]} yanayolengwa / mzinga`,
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
      replace: (m) => `η_afya = ${m[1]} (nguvu ${m[2]}%)`,
    },
    {
      regex: /^Varroa \(([\d.]+)%\)$/,
      replace: (m) => `Kupe wa Varroa (${m[1]}%)`,
    },
    {
      regex: /^FrameSense \((\d+)% brood\)$/,
      replace: (m) => `FrameSense (kizazi ${m[1]}%)`,
    },
    {
      regex: /^(\d+) IoT · ([\d.]+)°C$/,
      replace: (m) => `Vihisi ${m[1]} IoT · ${m[2]}°C`,
    },
    {
      regex: /^(\d+) IoT$/,
      replace: (m) => `Vihisi ${m[1]} IoT`,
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
      replace: (m) => `Hujifunza kila siku · pointi ${m[1]} leo`,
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
      replace: (m) => `Msongamano ${m[1]}×`,
    },
    {
      regex: /^14d trend ([+-]?[\d.]+)$/,
      replace: (m) => `Mwelekeo siku 14: ${m[1]}`,
    },
    {
      regex: /^Competing flora ~(\d+)%$/,
      replace: (m) => `Mimea shindani ~${m[1]}%`,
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
        return `Hatari ya uhaba wa malisho: ${sw}`;
      },
    },
    {
      regex: /^(\d+)% spacing$/,
      replace: (m) => `Umbali ${m[1]}%`,
    },
    {
      regex: /^Recommended action: (.+)$/,
      replace: (m) => `Hatua inayopendekezwa: ${m[1]}`,
    },

    // ── CropYieldCausalityPanel patterns ────────────────────────────────────
    {
      regex: /^\(\+([\d.]+)% from bees\)$/,
      replace: (m) => `(+${m[1]}% kutokana na nyuki)`,
    },
    {
      regex: /^\+([\d,]+) kg you can still gain$/,
      replace: (m) => `+${m[1]} kg bado unaweza kuongeza`,
    },
    {
      regex: /^How to Fix \((\d+)\)$/,
      replace: (m) => `Jinsi ya Kurekebisha (${m[1]})`,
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
      replace: (m) => `Dirisha bora la chavua: ${m[1]}–${m[2]}°C`,
    },
    {
      regex: /^Safe VPD ≤ ([\d.]+) kPa · Clumping > (\d+)% RH$/,
      replace: (m) => `VPD salama ≤ ${m[1]} kPa · Kuganda > ${m[2]}% RH`,
    },
    {
      regex: /^Target pad reach ≤ (\d+) m$/,
      replace: (m) => `Upeo wa kituo unaolengwa ≤ ${m[1]} m`,
    },
    {
      regex: /^Source: (.+)$/,
      replace: (m) => `Chanzo: ${m[1]}`,
    },
    {
      regex:
        /^Weather updated \(([^)]+)\): (\d+)°C, (\d+)% RH, (\d+) hPa \(Δ3h ([+-]?[\d.]+)\)$/,
      replace: (m) =>
        `Hali ya hewa imesasishwa (${m[1]}): ${m[2]}°C, unyevu ${m[3]}%, ${m[4]} hPa (Δsaa 3 ${m[5]})`,
    },

    // ── PrecisionDrilldown patterns ─────────────────────────────────────────
    {
      regex: /^Introduce hives at (.+)\. Diurnal peak: (.+)\.$/,
      replace: (m) => `Ingiza mizinga wakati wa ${m[1]}. Kilele cha mchana: ${m[2]}.`,
    },
    {
      regex: /^Bloom & Bee Timing Match: (\d+)% \((.+)\)$/,
      replace: (m) => `Uwiano wa Muda wa Kuchanua na Nyuki: ${m[1]}% (${m[2]})`,
    },
    {
      regex:
        /^Linked to Real Non-Symmetrical GPS Placement \((\d+) pads · (\d+) hives\)$/,
      replace: (m) =>
        `Imeunganishwa na Upangaji Halisi wa GPS Usiolinganifu (vituo ${m[1]} · mizinga ${m[2]})`,
    },
    {
      regex:
        /^Using actual farm polygon \(([\d.]+) ac\) & anisotropic GPS drops \((\d+)% saturation, (\d+)% cold spots\) instead of a rectangular grid\.$/,
      replace: (m) =>
        `Inatumia umbo halisi la shamba (ekari ${m[1]}) na vituo halisi vya GPS (ujazo ${m[2]}%, maeneo hafifu ${m[3]}%) badala ya gridi ya mstatili.`,
    },
    {
      regex: /^Colony Strength: (\d+) frames\/hive$/,
      replace: (m) => `Nguvu ya Kundi: masega ${m[1]}/mzinga`,
    },
    {
      regex: /^Ambient Temp: (\d+)°C \(η_T=([\d.]+)\)$/,
      replace: (m) => `Halijoto ya Mazingira: ${m[1]}°C (η_T=${m[2]})`,
    },
    {
      regex: /^Wind: (\d+) km\/h \(λ_eff=([\d.]+)m\)$/,
      replace: (m) => `Upepo: ${m[1]} km/h (λ_eff=${m[2]}m)`,
    },
    {
      regex: /^Competing Flora: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Mimea Shindani: ${m[1]}% (η_C=${m[2]})`,
    },
    {
      regex: /^Entrance Bearing: (\d+)° \(([^)]+)\) • Buffer: (\d+)m$/,
      replace: (m) => `Mwelekeo wa Mlango: ${m[1]}° (${m[2]}) • Kingo: ${m[3]}m`,
    },
    {
      regex: /^Prevailing Wind FROM: ([A-Z]+) \((\d+)°\)$/,
      replace: (m) => `Upepo Mkuu KUTOKA: ${m[1]} (${m[2]}°)`,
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
      replace: (m) => `Gridi ya Vituo (vituo ${m[1]})`,
    },
    {
      regex: /^(\d+) hives \/ pad$/,
      replace: (m) => `Mizinga ${m[1]} / kituo`,
    },
    {
      regex:
        /^Real Non-Symmetrical GPS Polygon & Hive Pads \(([\d.]+) ac · (\d+) pads\)$/,
      replace: (m) =>
        `Poligoni Halisi ya GPS na Vituo vya Mizinga (ekari ${m[1]} · vituo ${m[2]})`,
    },
    {
      regex: /^2D Spatial Pollination Saturation Heatmap \((\d+)m × (\d+)m\)$/,
      replace: (m) =>
        `Ramani ya Joto ya Ujazo wa Uchavushaji 2D (${m[1]}m × ${m[2]}m)`,
    },
    {
      regex:
        /^Each grid cell computes exponential decay from all (\d+) hive drop pads \(white circles\)\.$/,
      replace: (m) =>
        `Kila seli ya gridi huhesabu kupungua kwa umbali kutoka vituo vyote ${m[1]} vya mizinga (miduara myeupe).`,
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
      replace: (m) => `Rejea: ${m[1]}`,
    },

    // ── PollinationCalcs patterns ───────────────────────────────────────────
    {
      regex: /^Use My Hives \((\d+)\)$/,
      replace: (m) => `Tumia Mizinga Yangu (${m[1]})`,
    },
    {
      regex: /^Loaded (\d+) hives from your BeeYield registry$/,
      replace: (m) => `Mizinga ${m[1]} imepakiwa kutoka sajili yako ya BeeYield`,
    },
    {
      regex:
        /^Synced with Precise Hive Placement \((\d+) GPS pads · (\d+) hives · ([\d.]+) ha\)$/,
      replace: (m) =>
        `Imesawazishwa na Upangaji Sahihi wa Mizinga (vituo ${m[1]} vya GPS · mizinga ${m[2]} · ha ${m[3]})`,
    },
    {
      regex: /^Hives\/Acre & Flight Biophysics \(([\d.]+) ac\)$/,
      replace: (m) => `Mizinga/Ekari na Biofizikia ya Safari (ekari ${m[1]})`,
    },
    {
      regex: /^Diurnal peak: (.+)\.$/,
      replace: (m) => `Kilele cha mchana: ${m[1]}.`,
    },
    {
      regex: /^Bloom Temp: (\d+)°C \(η_T=([\d.]+)\)$/,
      replace: (m) => `Halijoto ya Kuchanua: ${m[1]}°C (η_T=${m[2]})`,
    },
    {
      regex: /^Avg Wind: (\d+) km\/h \(η_W=([\d.]+)\)$/,
      replace: (m) => `Wastani wa Upepo: ${m[1]} km/h (η_W=${m[2]})`,
    },
    {
      regex: /^Competing Wild Flora: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Mimea Shindani ya Pori: ${m[1]}% (η_C=${m[2]})`,
    },
    {
      regex: /^\+(\d+) short · ([\d,]+) foragers\/ha$/,
      replace: (m) => `Upungufu +${m[1]} · watafutaji ${m[2]}/ha`,
    },
    {
      regex: /^(\d+) surplus · ([\d,]+) foragers\/ha$/,
      replace: (m) => `Ziada ${m[1]} · watafutaji ${m[2]}/ha`,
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
      replace: (m) => `Uthibitisho wa Kisayansi (${m[1]})`,
    },
    {
      regex: /^(\d+) truck\(s\) · \$([\d,]+)$/,
      replace: (m) => `Malori ${m[1]} · $${m[2]}`,
    },
    {
      regex:
        /^Dryland heat stress \((\d+)°C\): foragers divert to water collection for evaporative brood cooling \(η_T=([\d.]+)\)\. Provide shaded hives & water within 40 m\.$/,
      replace: (m) =>
        `Msongo wa joto kavu (${m[1]}°C): nyuki watafutaji hugeukia kutafuta maji kupoza kizazi (η_T=${m[2]}). Weka kivuli kwenye mizinga na maji ndani ya m 40.`,
    },
    {
      regex: /^Bloom & Harvest Timeline \((\d+)d bloom\)$/,
      replace: (m) => `Ratiba ya Kuchanua na Mavuno (siku ${m[1]} za kuchanua)`,
    },
    {
      regex: /^Introduce hives \((.+)\)$/,
      replace: (m) => `Ingiza mizinga (${m[1]})`,
    },
    {
      regex:
        /^Applied (\d+) GPS hive pads \((\d+) hives · (\d+)% spatial coverage\) to calculations\.$/,
      replace: (m) =>
        `Vituo ${m[1]} vya GPS (mizinga ${m[2]} · ufunikaji ${m[3]}%) vimetumika kwenye hesabu.`,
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
      replace: (m) => `Kifaa Kimesawazishwa (${m[1]})`,
    },
    {
      regex: /^All Logged Hives \((\d+) Total Colonies\)$/,
      replace: (m) => `Mizinga Yote Iliyosajiliwa (Jumla ya Makundi ${m[1]})`,
    },
    {
      regex: /^Aggregated Fleet \((\d+) Colonies · Scale Avg ([\d.]+)kg\)$/,
      replace: (m) => `Jumla ya Makundi (${m[1]} · Wastani wa Mizani kg ${m[2]})`,
    },
    {
      regex: /^⚖️ Scale Synced: (.+) \(([\d.]+) kg\)$/,
      replace: (m) => `⚖️ Mizani Imesawazishwa: ${m[1]} (kg ${m[2]})`,
    },
    {
      regex: /^([\d.]+) \/ (\d+) productive$/,
      replace: (m) => `${m[1]} / ${m[2]} yenye uzalishaji`,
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
      replace: (m) => `Mizani (kg ${m[1]}) − Uzito Tupu (kg ${m[2]})`,
    },
    {
      regex: /^([\d.]+) kg Net$/,
      replace: (m) => `kg ${m[1]} Halisi`,
    },
    {
      regex: /^\+([\d.]+) kg\/d influx$/,
      replace: (m) => `+kg ${m[1]}/siku mtiririko`,
    },
    {
      regex: /^-(\d+)% yield impact$/,
      replace: (m) => `-${m[1]}% athari ya mavuno`,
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
      replace: (m) => `P10–P90: kg ${m[1]}–${m[2]}`,
    },
    {
      regex: /^~([\d,]+) kg\/yr \(([\d.]+)\/(\d+) hives\)$/,
      replace: (m) => `~kg ${m[1]}/mwaka (mizinga ${m[2]}/${m[3]})`,
    },
    {
      regex: /^~KES ([\d,]+)\/yr @ ([\d,]+)$/,
      replace: (m) => `~KES ${m[1]}/mwaka @ ${m[2]}`,
    },
    {
      regex: /^Active Anomalies & Attrition \((\d+)\)$/,
      replace: (m) => `Kasoro Hai na Upotevu (${m[1]})`,
    },
    {
      regex: /^Reserve: ([\d.]+)kg · Loss: (\d+)%$/,
      replace: (m) => `Akiba: kg ${m[1]} · Upotevu: ${m[2]}%`,
    },
    {
      regex:
        /^No active biological, mortality, or severe weather anomalies logged\. Ethical 50\/50 reserve and (\d+)% extraction loss still applied\.$/,
      replace: (m) =>
        `Hakuna kasoro za kibiolojia, vifo, au hali mbaya ya hewa zilizorekodiwa. Akiba ya kimaadili ya 50/50 na upotevu wa ukamuaji wa ${m[1]}% bado vimetumika.`,
    },
    {
      regex: /^Base Surplus: ([\d.]+)kg → D(\d+) \(([\d.]+)kg\)$/,
      replace: (m) => `Ziada ya Msingi: kg ${m[1]} → Siku ${m[2]} (kg ${m[3]})`,
    },
    {
      regex: /^All Apiaries \((\d+)\)$/,
      replace: (m) => `Mashamba Yote ya Nyuki (${m[1]})`,
    },
    {
      regex: /^Device-Linked \((\d+)\)$/,
      replace: (m) => `Yenye Vifaa (${m[1]})`,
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
      replace: (m) => `Vifaa ${m[1]} Vimesawazishwa`,
    },
    {
      regex: /^([\d.]+) kg Recorded Crop$/,
      replace: (m) => `kg ${m[1]} Mavuno Yaliyorekodiwa`,
    },
    {
      regex: /^(\d+) Brood Frames$/,
      replace: (m) => `Masega ${m[1]} ya Kizazi`,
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
      replace: (m) => `Ficha Ratiba ya Data (kumbukumbu ${m[1]})`,
    },
    {
      regex: /^View Recent Sensor Logs \((\d+) logs\)$/,
      replace: (m) => `Tazama Kumbukumbu za Vihisi za Hivi Karibuni (kumbukumbu ${m[1]})`,
    },
    {
      regex: /^\((\d+) logs\)$/,
      replace: (m) => `(kumbukumbu ${m[1]})`,
    },
    {
      regex: /^Crop Pollination Lift: \+\$([\d,]+) USD$/,
      replace: (m) => `Ongezeko la Uchavushaji wa Zao: +$${m[1]} USD`,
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
      replace: (m) => `Imepakia ${m[1]} pamoja na kifaa ${m[2]} kwenye Utabiri wa Mavuno`,
    },
    {
      regex: /^Loaded (.+) \(No device synced · manual data mode\)$/,
      replace: (m) => `Imepakia ${m[1]} (Hakuna kifaa kilichosawazishwa · hali ya mkono)`,
    },

    // ── PollinationCharts patterns ──────────────────────────────────────────
    {
      regex: /^(.+) — Live Temperature & Humidity\/VPD Yield Response$/,
      replace: (m) => `${m[1]} — Mwitikio Halisi wa Mavuno kwa Halijoto na Unyevunyevu/VPD`,
    },
    {
      regex: /^Counterfactual Yield Loss by Stressor \(kg across ([\d.]+) ha\)$/,
      replace: (m) => `Hasara ya Mavuno kwa Kila Kichocheo cha Msongo (kg kwenye ha ${m[1]})`,
    },
    {
      regex: /^Min (\d+) frames \/ colony$/,
      replace: (m) => `Kiwango cha chini masega ${m[1]} / kundi`,
    },
    {
      regex: /^Days to PSI=1\.0: ~(\d+)d$/,
      replace: (m) => `Siku kufikia PSI=1.0: ~siku ${m[1]}`,
    },
    {
      regex: /^Colonies \(([\d.]+) (acre|ha)\)$/,
      replace: (m) => `Makundi (${m[1]} ${m[2] === "acre" ? "ekari" : "ha"})`,
    },

    // ── PollinationPlanning patterns ────────────────────────────────────────
    {
      regex:
        /^Synced with Precise GPS Hive Placement \((\d+) pads · (\d+) hives · ([\d.]+) ac\)$/,
      replace: (m) =>
        `Imesawazishwa na Upangaji Sahihi wa GPS (vituo ${m[1]} · mizinga ${m[2]} · ekari ${m[3]})`,
    },
    {
      regex: /^Bloom Temp: (\d+)°C · Wind: (\d+) km\/h$/,
      replace: (m) => `Halijoto ya Kuchanua: ${m[1]}°C · Upepo: ${m[2]} km/h`,
    },
    {
      regex: /^Simultaneous Competing Weeds: (\d+)% \(η_C=([\d.]+)\)$/,
      replace: (m) => `Magugu Shindani ya Wakati Mmoja: ${m[1]}% (η_C=${m[2]})`,
    },
    {
      regex: /^Intro at: (.+)$/,
      replace: (m) => `Ingiza wakati wa: ${m[1]}`,
    },
    {
      regex: /^\+\$([\d,]+) gross value$/,
      replace: (m) => `+$${m[1]} thamani ya jumla`,
    },
    {
      regex: /^Klein D=([\d.]+) · (\d+)% sat$/,
      replace: (m) => `Klein D=${m[1]} · ujazo ${m[2]}%`,
    },
    {
      regex:
        /^Scientifically separated from in-bloom weeds: select hedgerow\/cover species that nourish colonies before & after (.+) flowering without competing during anthesis\.$/,
      replace: (m) =>
        `Imetenganishwa kisayansi na magugu ya msimu wa kuchanua: chagua mimea ya ua inayolisha makundi kabla na baada ya kuchanua kwa ${m[1]} bila kushindana wakati wa maua.`,
    },

    // ── MOAView & MOACompare patterns ───────────────────────────────────────
    {
      regex: /^Spray Advisory: (.+)$/,
      replace: (m) => `Ushauri wa Unyunyiziaji: ${m[1]}`,
    },
    {
      regex: /^Synced to Hive (\d+)$/,
      replace: (m) => `Imesawazishwa na Mzinga ${m[1]}`,
    },
    {
      regex: /^Hive (\d+) — click to sync panels$/,
      replace: (m) => `Mzinga ${m[1]} — bofya kusawazisha paneli`,
    },
    {
      regex: /^Foraging: (\d+)m$/,
      replace: (m) => `Malisho: m ${m[1]}`,
    },
    {
      regex: /^Bloom — (.+)$/,
      replace: (m) => `Kuchanua — ${m[1]}`,
    },
    {
      regex: /^Intensity (\d+)%$/,
      replace: (m) => `Kiwango ${m[1]}%`,
    },
    {
      regex: /^start (.+) · peak (.+) · end (.+)$/,
      replace: (m) => `mwanzo ${m[1]} · kilele ${m[2]} · mwisho ${m[3]}`,
    },
    {
      regex: /^Flight Activity — Hive (\d+)$/,
      replace: (m) => `Shughuli za Safari — Mzinga ${m[1]}`,
    },
    {
      regex: /^(\d+) hives · ([\d.]+) ac$/,
      replace: (m) => `Mizinga ${m[1]} · ekari ${m[2]}`,
    },
    {
      regex:
        /^This run has (\d+) saved versions?\. Save another version from Hive Placement Map to enable comparison\.$/,
      replace: (m) =>
        `Jaribio hili lina matoleo ${m[1]} yaliyohifadhiwa. Hifadhi toleo jingine kutoka Ramani ya Upangaji wa Mizinga ili kuwezesha ulinganisho.`,
    },
    {
      regex: /^MOA filter changes \((\d+)\)$/,
      replace: (m) => `Mabadiliko ya vichujio vya MOA (${m[1]})`,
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
