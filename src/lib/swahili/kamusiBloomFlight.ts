import { SwahiliKamusiModule } from "./types";

/**
 * Kamusi ya Kiswahili Sanifu — Bloom Phenology, Bee Flight, Forage Zones,
 * Precision Hive Placement, Orchard Telemetry, Biological Intelligence & Hourly Data Hub.
 *
 * Covers:
 *  1. FlightMapView.tsx
 *  2. FlightActivityToolsPanel.tsx
 *  3. lovable_ai/HivePlacementMap.tsx
 *  4. lovable_ai/ForageZonesPage.tsx
 *  5. lovable_ai/BloomPhenology.tsx
 *  6. lovable_ai/BeeFlightTracker.tsx
 *  7. OrchardDashboardView.tsx
 *  8. BiologicalIntelligenceSection.tsx
 *  9. UserHourlyDataHub.tsx
 * 10. CebaTrainingReportsPanel.tsx
 */
export const KAMUSI_BLOOM_FLIGHT: SwahiliKamusiModule = {
  phrases: {
    // ── 1. FlightMapView.tsx ─────────────────────────────────────────────────
    "Loading Bee Flight Data...": "Inapakia taarifa za kuruka kwa nyuki...",
    "Bee Flight": "Kuruka kwa Nyuki",
    "Bee Flight Area": "Eneo la Kuruka Nyuki",
    "Area": "Eneo",
    "Live forage, map, and route planning for your selected apiary":
      "Malisho ya nyuki sasa, ramani na mpango wa njia kwa shamba ulilochagua",
    "Refresh Flight Data & Live Weather": "Sasisha Hali ya Hewa na Kuruka",
    "Plan Route": "Panga Njia",
    "BeeFlight Data": "Taarifa za Kuruka",
    "Toggle if nearby farm pesticide spraying is active":
      "Washa iwapo dawa za kilimo zinanyunyiziwa mashambani jirani",
    "Spray Hazard: ACTIVE": "Hatari ya Dawa: SASA",
    "Report Nearby Spray": "Ripoti Dawa Jirani",
    "Live Flight Map & Crossings": "Ramani ya Kuruka na Njia za Nyuki",
    "Add Observation & Activity Counter": "Rekodi na Hesabu Nyuki",
    "7-Day Flight Forecaster (BFH)": "Utabiri wa Kuruka (Siku 7)",
    "0 active anomalies · All flight, entrance VPM & BFH tools unified":
      "Hakuna tahadhari sasa · Zana zote za kuruka na mlango wa mzinga zimeunganishwa",
    "Active Apiary": "Shamba Linalofuatiliwa",
    "Live flight efficiency": "Ufanisi wa kuruka sasa",
    "Live effective radius": "Umbali wa kuruka sasa",
    "0 m (Grounded)": "m 0 (Hawaruki)",
    "Feasible max reach": "Umbali wa juu zaidi",
    "Active anomalies": "Tahadhari za sasa",
    "What This Means For You Today": "Maana Yake Kwako Leo",
    "Hide Metric Guide": "Ficha Maelezo",
    "Explain Metrics Simply": "Eleza Vipimo kwa Urahisi",
    "Recommended Today": "Fanya Leo",
    "Avoid Today": "Epuka Leo",
    "For Beekeepers (Save Colonies)": "Kwa Wafugaji (Linda Nyuki)",
    "For Farmers (Protect Yield)": "Kwa Wakulima (Linda Mavuno)",
    "For Buyers (Verified Proof)": "Kwa Wanunuzi (Uthibitisho)",
    "Effective Radius (m)": "Umbali wa Kuruka (m)",
    "How far your bees can realistically fly right now after wind, heat, rain, and daylight are factored in.":
      "Umbali ambao nyuki wako wanaweza kuruka sasa tukizingatia upepo, joto, mvua na mwanga wa jua.",
    "Bees/Min (BPM)": "Nyuki kwa Dakika",
    "Workers landing per minute. 55–120 is healthy active foraging; <15 in warm sun means inspect the hive.":
      "Nyuki wanaotua mlangoni kwa dakika. 55–120 ni ishara ya afya nzuri; chini ya 15 kukiwa na jua zuri, kagua mzinga wako mapema.",
    "Pollen Ratio (PFR %)": "Asilimia ya Chavua (%)",
    "Share of returning bees carrying pollen. 20–45% means active brood; <12% in good weather warns of queenlessness or pollen dearth.":
      "Asilimia ya nyuki wanaorudi wakiwa na chavua miguuni. 20–45% huonyesha mabuu yanakua vizuri; chini ya 12% katika hali nzuri huashiria kukosekana kwa malkia au uhaba wa chavua.",
    "Dry Air Stress (VPD kPa)": "Ukavu wa Hewa",
    "Above 2.5 kPa means dry air is drying up flower nectar fast — bees work best in early morning hours.":
      "Ukavu unapozidi 2.5, hewa kavu hukausha mbochi (nekta) wa maua haraka — nyuki hufanya kazi vizuri zaidi asubuhi mapema.",
    "Pressure Drop (Baro Δ3h)": "Kushuka kwa Shinikizo la Hewa",
    "A drop of -2 hPa or more signals an approaching storm; bees rush home and get more defensive.":
      "Shinikizo linaposhuka haraka (-2 au zaidi), mvua au dhoruba inakaribia; nyuki hurudi mzingani haraka na huwa wakali zaidi.",
    "Bee Flight Hours (BFH)": "Saa za Kuruka Nyuki",
    "Total good working hours available today for bees to pollinate flowers and gather nectar.":
      "Jumla ya saa nzuri leo ambazo nyuki wanaweza kuchavusha maua na kukusanya mbochi (nekta).",
    "Live Flight & Field Anomaly Guard": "Tahadhari za Kuruka na Shambani",
    "(Daylight · Temp · Wind/Gusts · Rain · VPD/RH · Barometer Δ3h · Topography · Brood Gate · Entrance Logs)":
      "(Mchana · Joto · Upepo · Mvua · Ukavu wa Hewa · Shinikizo · Mwinuko · Mabuu · Mlangoni)",
    "+ Add Field Observation": "+ Rekodi Uchunguzi",
    "Daylight": "Mchana",
    "Thermal": "Joto",
    "Wind": "Upepo",
    "Rain": "Mvua",
    "VPD/RH": "Ukavu/Unyevu",
    "Baro/Sky": "Shinikizo/Anga",
    "Colony": "Kundi la Nyuki",
    "Flight Map Overlays:": "Onyesha Kwenye Ramani:",
    "Toggle data and forage layers": "Chagua taarifa na malisho ya kuonyesha",
    "Effective area": "Eneo la kuruka sasa",
    "Maximum range": "Umbali wa juu",
    "Flight heatmap": "Ramani ya wingi wa kuruka",
    "Forage potential": "Wingi wa malisho",
    "Field observations": "Uchunguzi wa shambani",
    "My locations": "Maeneo yangu",
    "Live monitoring location": "Eneo linalofuatiliwa sasa",
    "Select an apiary": "Chagua shamba la nyuki",
    "Land type & Flora": "Aina ya Ardhi na Mimea",
    "Open Forage Zones & Floral Resources": "Fungua Maeneo ya Malisho na Maua",
    "Forage Zones": "Maeneo ya Malisho",
    "Choose forage zone / flora": "Chagua eneo la malisho / mimea",
    "No forage zones logged for this apiary yet.":
      "Bado hujaongeza maeneo ya malisho kwa shamba hili.",
    "Estimated forage share:": "Makadirio ya malisho:",
    "Nominal / Live radius": "Umbali wa kawaida / sasa",
    "Maximum reach": "Umbali wa juu zaidi",
    "Realistic cap: 6,000m": "Kikomo halisi: m 6,000",
    "Monitoring Site": "Eneo la Ufuatiliaji",
    "Active Perimeter": "Mzingo wa Sasa",
    "GPS LOCKED": "GPS IMENASA",
    "Forage zone": "Eneo la malisho",
    "Forage Corridor": "Njia ya Malisho",
    "Apiary anchor": "Mahali pa Mizinga",
    "Geographical Coordinates:": "Mahali (GPS):",
    "Ask Ceba AI": "Uliza Ceba AI",
    "Apiary anchor telemetry": "Vipimo vya eneo la mizinga",
    "Active bloom corridor": "Njia ya maua yanayochanua",
    "Live Microclimate & Weather": "Hali ya Hewa ya Sasa Shambani",
    "OPEN-METEO LIVE": "HALI YA HEWA SASA",
    "ONLINE": "MTANDAONI",
    "OFFLINE": "NJE YA MTANDAO",
    "Live local weather feed is active.": "Taarifa za hali ya hewa ya eneo lako zinafanya kazi sasa.",
    "Live view is anchored to your active apiary coordinates.":
      "Ramani inaonyesha mahali halisi pa shamba lako la nyuki.",
    "Use the land type dropdown to compare nearby forage zones.":
      "Tumia orodha ya aina ya ardhi kulinganisha malisho ya jirani.",
    "Foraging flight routing preview for your selected apiary.":
      "Muhtasari wa njia za malisho kwa shamba ulilochagua.",
    "Temp": "Joto",
    "Humidity / VPD": "Unyevu / Ukavu",
    "Wind / Gusts": "Upepo / Wa Ghafla",
    "Rain / Baro Δ3h": "Mvua / Shinikizo",
    "Apiculture Radar Guidance": "Ushauri wa Hali ya Hewa kwa Nyuki",
    "Economic Route": "Njia Fupi",
    "Economic Route Planner": "Mpango wa Njia Fupi ya Ukaguzi",
    "Planner": "Mpango",
    "Configure starting waypoint and inspect hives in optimal sequence.":
      "Chagua mahali pa kuanzia ili ukague mizinga yako kwa njia fupi zaidi.",
    "Dispatch / Start Waypoint": "Mahali pa Kuanzia",
    "Select a start point": "Chagua mahali pa kuanzia",
    "Perimeter Flight Optimization": "Mpangilio Bora wa Kutembelea Mizinga",
    "Route calculations order colonies based on geodesic proximity and elevation contours to minimize walking distance during field inspections.":
      "Mfumo hupanga mizinga kulingana na ukaribu na mwinuko wa ardhi ili upunguze mwendo wa kutembea wakati wa ukaguzi.",
    "Hives to Visit": "Mizinga ya Kutembelea",
    "All": "Zote",
    "Active": "Inafanya Kazi",
    "Healthy": "Afya Nzuri",
    "Weak": "Dhaifu",
    "Critical": "Hatari Kubwa",
    "Warning": "Tahadhari",
    "Optimal": "Bora Zaidi",
    "Constrained": "Imepungua",
    "Restricted": "Imezuiliwa Kiasi",
    "Grounded": "Hawaruki",
    "No hives match this status filter.": "Hakuna mizinga yenye hali hii.",
    "Calculate Path": "Tafuta Njia",
    "Start Base": "Mahali pa Kuanzia",
    "Waypoint": "Kituo",
    "All Apiaries": "Mashamba Yote",
    "Overview": "Muhtasari",
    "All Apiaries Overview": "Muhtasari wa Mashamba Yote",
    "Regional geospatial distribution for registered apiary installations.":
      "Ramani ya mashamba yote ya nyuki uliyosajili katika eneo hili.",
    "Hide Regional Radii": "Ficha Mizingo ya Kuruka",
    "Show Regional Radii": "Onyesha Mizingo ya Kuruka",
    "Choose a start point first.": "Chagua mahali pa kuanzia kwanza.",
    "Select at least one hive to build a route.": "Chagua angalau mzinga mmoja ili kupanga njia.",
    "Flight route preview ready.": "Njia ya ukaguzi iko tayari.",
    "No route could be generated for the selected hives.":
      "Imeshindwa kutengeneza njia kwa mizinga uliyochagua.",
    "Failed to calculate the route.": "Imeshindwa kupanga njia.",
    "Vicens & Bosch (2000) Flight Envelope × Bloom Phenology Sync":
      "Uwezo wa Kuruka Nyuki na Kuchanua Maua",
    "Flight Efficiency (η_T·η_W)": "Ufanisi wa Kuruka",
    "Effective Decay λ_eff": "Umbali Bora wa Uchavushaji",
    "Cunningham (2016) 63% reach": "Umbali unaofikiwa na 63% ya nyuki",
    "Overlapping BFH": "Saa Nzuri za Uchavushaji",
    "Effective Pollination (EPP)": "Muda Bora wa Uchavushaji",

    // ── 2. FlightActivityToolsPanel.tsx ──────────────────────────────────────
    "Guided Entrance Observation & Activity Counter":
      "Kuhesabu Nyuki Mlangoni",
    "How to log an accurate observation (Field SOP):":
      "Jinsi ya kuhesabu nyuki kwa usahihi:",
    "1. Target Hive": "1. Chagua Mzinga",
    "+ Enter Custom Hive Name...": "+ Andika Jina la Mzinga...",
    "e.g. Kibwezi KTBH-04": "k.m. Kibwezi KTBH-04",
    "Live Weather Context": "Hali ya Hewa ya Sasa",
    "Auto-Fill Live": "Jaza Hali ya Hewa",
    "Click Auto-Fill Live (temp, wind, RH, rain)":
      "Bonyeza Jaza Hali ya Hewa (joto, upepo, unyevu, mvua)",
    "Count Window": "Muda wa Kuhesabu",
    "Manual Entry (Per Min)": "Andika Mwenyewe (Kwa Dakika)",
    "Returning / min": "Wanaorudi / dak",
    "+1 Returning Bee (No Pollen)": "+1 Anayerudi (Bila Chavua)",
    "+1 Returning WITH Pollen Basket": "+1 Anayerudi NA Chavua",
    "Pause": "Simamisha",
    "Timer": "Saa",
    "Reset": "Anza Upya",
    "Manual ON": "Kuandika: WAZI",
    "Type #": "Andika Idadi",
    "Returning Bees / min": "Nyuki Wanaorudi / dak",
    "Pollen Loads / min (≤ returning)": "Wenye Chavua / dak (≤ wanaorudi)",
    "Observed Entrance Behavior": "Hali Iliyoonekana Mlangoni",
    "Exiting / min (optional swarm check)":
      "Wanaotoka / dak (hiari — kukagua kuhama)",
    "Leave blank if not counted": "Acha wazi kama hujahesabu",
    "Flight Direction & Est. Distance": "Mwelekeo na Umbali wa Malisho",
    "Estimated forage distance in meters": "Kadiria umbali wa malisho kwa mita",
    "Target Flora / Bloom Source": "Mimea / Maua Wanayotembelea",
    "e.g. Acacia, Mango, Sunflower": "k.m. Mgunga, Mwembe, Alizeti",
    "Field notes (e.g. pollen color, shade, nearby farm sprays, ants on stand)...":
      "Maelezo ya shambani (k.m. rangi ya chavua, kivuli, dawa jirani, siafu kwenye stendi)...",
    "Save Verified Observation": "Hifadhi Uchunguzi",
    "Cannot save — fix unrealistic values first:":
      "Haiwezi kuhifadhi — rekebisha kwanza namba hizi:",
    "Observation passes all physical & biological plausibility checks.":
      "Uchunguzi wako ni sahihi na umekubaliwa.",
    "Delete observation": "Futa uchunguzi",
    "7-Day Anomaly-Aware Flight Forecaster (BFH)":
      "Utabiri wa Kuruka kwa Nyuki (Siku 7)",
    "Refresh Forecast": "Sasisha Utabiri",
    "Anomaly-Adjusted Bees/Min": "Nyuki/Dakika (Kulingana na Hali ya Hewa)",
    "Temp (°C)": "Joto (°C)",
    "Wind (km/h)": "Upepo (km/h)",
    "Fetching Open-Meteo 7-day hourly microclimate & anomaly forecast...":
      "Inapakia utabiri wa hali ya hewa wa saa kwa siku 7...",
    "Click Refresh Forecast to load 7-day hourly predictions.":
      "Bonyeza Sasisha Utabiri kuona utabiri wa siku 7.",
    "Upcoming 7-Day Weather Anomaly Windows Detected":
      "Tahadhari za Hali ya Hewa kwa Siku 7 Zijazo",
    "Sync apiary GPS coordinates first to fetch live weather.":
      "Weka kwanza GPS ya shamba la nyuki ili upate hali ya hewa ya sasa.",
    "Could not fetch Open-Meteo weather right now.":
      "Imeshindwa kupata hali ya hewa kwa sasa. Jaribu tena.",
    "Fix validation issues before saving.": "Rekebisha makosa yaliyoonyeshwa kabla ya kuhifadhi.",
    "Observation removed": "Uchunguzi umefutwa",
    "Could not load Open-Meteo 7-day flight forecast":
      "Imeshindwa kupakia utabiri wa siku 7 kwa sasa",
    "Normal Foraging": "Malisho ya Kawaida",
    "Orientation / Play Flight": "Kuruka kwa Kuzoea Mazingira",
    "Bearding / Heat Fanning": "Nyuki Wamejaa Mlangoni (Joto Kali)",
    "Robbing / Fighting": "Wizi wa Asali / Mapigano",
    "Swarm / Absconding Outflow": "Nyuki Wanahama / Wanatoroka",
    "Crawling / Trembling (Pesticide)": "Wanatambaa / Kutetemeka (Sumu ya Dawa)",
    "Dead Bees at Entrance": "Nyuki Waliokufa Mlangoni",
    "Grounded / Inactive": "Wamebaki Ndani / Hawaruki",

    // ── 3. lovable_ai/HivePlacementMap.tsx ───────────────────────────────────
    "Precision Hive Placement Map": "Ramani ya Kuweka Mizinga",
    "(read-only)": "(kusoma tu)",
    "Map, bloom phenology, bee-flight data, and coverage panels stay synced per saved run version.":
      "Ramani, hatua za kuchanua maua, data ya kuruka na ufunikaji husasishwa pamoja kwa kila toleo ulilohifadhi.",
    "Push exact GPS polygon and hive pads to Pollination Planning, Pollination Calcs, and Precision Builds":
      "Tuma mpaka wa shamba na mahali pa mizinga kwenye Mpango wa Uchavushaji na Vikokotoo",
    "Sync to Planning, Calcs & Precision Build":
      "Tuma kwa Mpango na Vikokotoo",
    "Close": "Funga",
    "Add field corner": "Weka kona ya shamba",
    "Drop hive": "Weka mzinga",
    "Pin comment": "Weka maoni",
    "Frames/hive": "Masega/mzinga",
    "Satellite": "Setilaiti",
    "Street": "Barabara",
    "Attach to harvest run...": "Unganisha na msimu...",
    "current layout": "mpangilio wa sasa",
    "Save layout": "Hifadhi mpangilio",
    "Save as new version": "Hifadhi toleo jipya",
    "Export Map PDF": "Pakua Ramani (PDF)",
    "CEBA AI Forage-Pattern Hive Placement Optimizer":
      "Mpango wa Ceba AI wa Kuweka Mizinga Shambani",
    "Anisotropic wind/odor-plume kernel + submodular cold-spot elimination":
      "Huzingatia mwelekeo wa upepo na harufu ya maua ili kila sehemu ya shamba ichavushwe",
    "Load Makueni Demo Orchard": "Pakia Shamba la Mfano (Makueni)",
    "Run CEBA AI Placement": "Panga Mizinga na Ceba AI",
    "Field corners": "Kona za shamba",
    "Field area": "Ukubwa wa shamba",
    "Hives placed": "Mizinga iliyowekwa",
    "Frames / acre": "Masega / ekari",
    "Coverage": "Ufunikaji",
    "Click the map to add field corners, drop hives, or pin comments.":
      "Gusa ramani kuweka kona za shamba, kuweka mizinga au kuongeza maoni.",
    "Copy GPS Plan": "Nakili Mpango wa GPS",
    "Pad": "Kituo",
    "GPS Coordinates": "Mahali (GPS)",
    "Hives": "Mizinga",
    "Entrance": "Mlango wa Mzinga",
    "Forage-Pattern Rationale": "Sababu ya Kuweka Hapa",
    "MOA filters": "Vichujio vya Shamba",
    "Crop": "Zao",
    "Date from": "Kuanzia tarehe",
    "Date to": "Hadi tarehe",
    "Bloom": "Maua",
    "Flight": "Kuruka",
    "Comments": "Maoni",
    "Map focus": "Eneo la ramani",
    "Coverage panel": "Ufunikaji wa Shamba",
    "Radius": "Umbali",
    "Bloom records": "Rekodi za maua",
    "Flight records": "Rekodi za kuruka",
    "Bloom panel": "Taarifa za Maua",
    "No bloom observations match the selected run version, date range, and map focus.":
      "Hakuna rekodi za maua kwa toleo, tarehe na eneo ulilochagua.",
    "Bee-flight panel": "Taarifa za Kuruka Nyuki",
    "No flight logs match the selected run version, date range, and map focus.":
      "Hakuna rekodi za kuruka kwa toleo, tarehe na eneo ulilochagua.",
    "Your name (optional)": "Jina lako (hiari)",
    "Write your reply...": "Andika jibu lako...",
    "General comment, or click the map with Pin comment mode to anchor it":
      "Andika maoni ya jumla, au gusa ramani kuweka maoni mahali maalum",
    "Post reply": "Tuma jibu",
    "Post comment": "Tuma maoni",
    "Clear anchor / reply": "Ondoa alama / jibu",
    "No comments yet — be the first to leave one.":
      "Bado hakuna maoni — anza kwa kuandika yako.",
    "Reply": "Jibu",
    "Pick a saved harvest run to attach this layout to":
      "Chagua msimu wa mavuno uliohifadhiwa ili kuunganisha mpangilio huu",
    "Failed to save version": "Imeshindwa kuhifadhi toleo",
    "Failed to save layout": "Imeshindwa kuhifadhi mpangilio",
    "Site layout saved to harvest run": "Mpangilio wa shamba umehifadhiwa kwenye msimu wa mavuno",
    "Map PDF exported": "Ramani ya PDF imepakuliwa",
    "Failed to export map PDF": "Imeshindwa kupakua ramani ya PDF",
    "Open a saved harvest run to comment": "Fungua msimu wa mavuno uliohifadhiwa ili kuandika maoni",
    "Write a comment first": "Andika maoni kwanza",
    "Failed to post comment": "Imeshindwa kutuma maoni",
    "Reply posted": "Jibu limetumwa",
    "Comment posted": "Maoni yametumwa",
    "Draw at least 3 field corners first (or click Load Makueni Demo Orchard).":
      "Weka angalau kona 3 za shamba kwanza (au bonyeza Pakia Shamba la Mfano).",
    "Draw a field polygon (≥3 points) and place at least 1 hive pad first.":
      "Chora mpaka wa shamba (angalau kona 3) na weka angalau kituo 1 cha mzinga kwanza.",
    "Synced AI GPS placement to Pollination Planning, Calcs & Precision Builds.":
      "Mpango wa GPS wa AI umetumwa kwenye Mpango wa Uchavushaji na Vikokotoo.",
    "Copied GPS pad coordinates & entrance bearings to clipboard":
      "Mahali pa GPS na mielekeo ya milango vimenakiliwa",
    "Manual GPS hive drop": "Mzinga uliowekwa kwa mkono",
    "Almonds": "Lozi",
    "Apples": "Tufaha",
    "Blueberries": "Bluberi",
    "Avocado": "Parachichi",
    "Sunflower": "Alizeti",
    "Coffee": "Kahawa",
    "Macadamia": "Makadamia",
    "Mango": "Embe",
    "Sidr": "Mkunazi",

    // ── 4. lovable_ai/ForageZonesPage.tsx ────────────────────────────────────
    "Forage Zones & Floral Resources": "Maeneo ya Malisho na Maua",
    "Map nectar corridors, floral phenology, and hive flight coverage":
      "Chora maeneo ya mbochi (nekta), kuchanua kwa maua na umbali wa kuruka nyuki",
    "Refresh forage zones": "Sasisha maeneo ya malisho",
    "Add Forage Zone": "Ongeza Eneo la Malisho",
    "Record New Forage Zone": "Sajili Eneo Jipya la Malisho",
    "Log flora species, bloom density, and flight radii to predict nectar flow and carrying capacity":
      "Rekodi aina ya mimea, wingi wa maua na umbali wa kuruka ili kujua wingi wa mbochi (nekta) na mizinga inayoweza kulishwa",
    "Total Zones": "Maeneo Yote",
    "Active forage zones": "Maeneo yenye malisho sasa",
    "Prime / Surplus Flow": "Mbochi Mwingi / Ziada",
    "Bloom density ≥ 70%": "Wingi wa maua ≥ 70%",
    "Avg Flight Radius": "Wastani wa Umbali",
    "Apiaries Covered": "Mashamba Yaliyofunikwa",
    "Connected apiary yards": "Mashamba yaliyounganishwa",
    "Edit Forage Zone": "Hariri Eneo la Malisho",
    "Log New Forage Zone": "Sajili Eneo Jipya la Malisho",
    "BeeGPT Floral & Forage Intelligence": "Mshauri wa BeeGPT wa Mimea na Malisho",
    "Generating botanical advice...": "Inaandaa ushauri wa mimea ya nyuki...",
    "Calculate colony carrying capacity for this zone":
      "Kokotoa idadi ya mizinga inayoweza kulishwa eneo hili",
    "Acacia nectar secretion timings & brix index":
      "Nyakati za migunga kutoa mbochi (nekta) na kiwango cha utamu",
    "Bee-friendly floral buffer crops to prevent dearth":
      "Mimea ya maua ya kupanda ili kuzuia uhaba wa malisho",
    "Assess pesticide drift hazards in surrounding fields":
      "Kagua hatari ya upepo kuleta dawa kutoka mashamba ya jirani",
    "Ask BeeGPT about nectar flow, sugar concentrations, or carrying capacity...":
      "Uliza BeeGPT kuhusu mtiririko wa mbochi (nekta), utamu au idadi ya mizinga...",
    "Ask AI": "Uliza AI",
    "Field Advice & Calculations": "Ushauri na Hesabu za Shambani",
    "Insert into Notes": "Weka Kwenye Maelezo",
    "Advice copied into notes": "Ushauri umenakiliwa kwenye maelezo",
    "Associated Apiary": "Shamba la Nyuki Husika",
    "-- Select Apiary --": "-- Chagua Shamba la Nyuki --",
    "Zone Identifier / Name *": "Jina la Eneo *",
    "e.g. North Ridge Acacia Belt": "k.m. Ukanda wa Migunga Kaskazini",
    "Flowering Season": "Msimu wa Maua",
    "Current Bloom Peak": "Kilele cha Maua Sasa",
    "Wet Season Flow (Apr - Jun)": "Msimu wa Masika (Apr - Jun)",
    "Short Rains Flow (Nov - Dec)": "Msimu wa Vuli (Nov - Des)",
    "Dry Season Dearth Forage": "Malisho ya Kiangazi / Uhaba",
    "Year-Round Staggered Bloom": "Maua Yanayochanua Mwaka Mzima",
    "Flora Species / Dominant Crop *": "Aina ya Mimea / Zao Kuu *",
    "Select preset or type custom": "Chagua orodha au andika yako",
    "e.g. Acacia tortilis (Umbrella Thorn)": "k.m. Mgunga Mwavuli",
    "Acacia tortilis (Umbrella Thorn)": "Mgunga Mwavuli",
    "Acacia mellifera (Wait-a-bit)": "Kikwata (Mgunga)",
    "Citrus & Orange Orchards": "Mashamba ya Machungwa na Malimao",
    "Mango Trees (Apple/Kent)": "Miembe (Aina ya Apple na Kent)",
    "Wild Clover & Meadow Flowers": "Maua ya Mwituni na Nyasi",
    "Eucalyptus saligna": "Mkaratusi",
    "Sunflower Belts": "Mashamba ya Alizeti",
    "Macadamia Nut Trees": "Miti ya Makadamia",
    "Coffee Blossoms": "Maua ya Kahawa",
    "Avocado Groves": "Mashamba ya Miparachichi",
    "Flight Radius (km)": "Umbali wa Kuruka (km)",
    "0.5 km (Core)": "km 0.5 (Karibu)",
    "6.0 km (Max)": "km 6.0 (Juu Zaidi)",
    "Bloom Density Score": "Wingi wa Maua",
    "High / Surplus": "Mwingi / Ziada",
    "Moderate / Active": "Wastani / Yanachanua",
    "Low / Dearth Risk": "Chini / Hatari ya Uhaba",
    "Sparse (10%)": "Machache (10%)",
    "Moderate (50%)": "Wastani (50%)",
    "Surplus (100%)": "Mengi Sana (100%)",
    "Center Coordinates (Latitude, Longitude)": "Mahali pa Katikati (GPS)",
    "Use Device GPS": "Tumia GPS ya Simu",
    "Copy Apiary": "Nakili ya Shamba",
    "Latitude (e.g. -2.4251)": "Latitudo (k.m. -2.4251)",
    "Longitude (e.g. 37.9742)": "Longitudo (k.m. 37.9742)",
    "Field Notes & Phenological Observations": "Maelezo ya Shambani na Hali ya Maua",
    "Note blossom progression, nectar secretion, honey super additions, or nearby pesticide sprays...":
      "Andika hali ya maua, mbochi (nekta), kuongeza sanduku la asali au dawa mashambani jirani...",
    "Cancel": "Ghairi",
    "Update Forage Zone": "Sasisha Eneo",
    "Save Forage Zone": "Hifadhi Eneo",
    "Your Apiaries & Linked Flora": "Mashamba Yako na Mimea Yake",
    "(Click an apiary to filter or add/control its forage zones)":
      "(Gusa shamba kuchuja au kuongeza maeneo yake ya malisho)",
    "Show All Apiaries": "Onyesha Mashamba Yote",
    "Search by zone name, flora species, or notes...":
      "Tafuta kwa jina la eneo, mimea au maelezo...",
    "Flora:": "Mimea:",
    "All Flora": "Mimea Yote",
    "Density:": "Wingi:",
    "High (≥70%)": "Juu (≥70%)",
    "Medium (40-69%)": "Wastani (40-69%)",
    "Low (<40%)": "Chini (<40%)",
    "Season:": "Msimu:",
    "All Seasons": "Misimu Yote",
    "No matching forage zones found": "Hakuna maeneo ya malisho yaliyopatikana",
    "No forage zones registered yet": "Bado hujasajili eneo lolote la malisho",
    "Map floral resources around your apiaries to calculate flight ranges, predict nectar influx, and schedule super placement.":
      "Sajili maeneo ya maua karibu na mizinga yako ili kujua umbali wa kuruka, kutabiri mbochi (nekta) na kupanga wakati wa kuweka sanduku la asali.",
    "Add First Forage Zone": "Ongeza Eneo la Kwanza",
    "Download PDF report": "Pakua ripoti (PDF)",
    "Edit forage zone": "Hariri eneo",
    "Delete forage zone": "Futa eneo",
    "Floral Abundance Meter": "Kipimo cha Wingi wa Maua",
    "Copy": "Nakili",
    "Map": "Ramani",
    "Delete Forage Zone?": "Futa Eneo la Malisho?",
    "Confirm Delete": "Thibitisha Kufuta",
    "Please enter a question or select a prompt for BeeGPT":
      "Tafadhali andika swali au chagua pendekezo kwa BeeGPT",
    "AI service notice": "Taarifa ya AI",
    "Check network connection": "Kagua mtandao wako wa intaneti",
    "Please enter a zone name": "Tafadhali andika jina la eneo",
    "Please specify the flora species": "Tafadhali taja aina ya mimea",
    "Forage zone updated successfully": "Eneo la malisho limesasishwa",
    "Forage zone created successfully": "Eneo la malisho limehifadhiwa",
    "Forage zone deleted": "Eneo la malisho limefutwa",
    "Geolocation is not supported by your browser":
      "Simu au kivinjari chako hakitumii GPS",
    "Fetching GPS coordinates...": "Inatafuta mahali pa GPS...",
    "GPS coordinates locked & synced to your apiary":
      "GPS imenasa na kuunganishwa na shamba lako",
    "Failed to acquire GPS position": "Imeshindwa kupata mahali pa GPS",
    "Apiary coordinates copied to zone": "Mahali pa shamba pamenakiliwa kwenye eneo",
    "Selected apiary has no recorded coordinates":
      "Shamba ulilochagua bado halina mahali pa GPS",
    "Coordinates copied": "Mahali pa GPS pamenakiliwa",
    "Unnamed Apiary": "Shamba Lisilo na Jina",
    "Primary Apiary": "Shamba Kuu",

    // ── 5. lovable_ai/BloomPhenology.tsx ─────────────────────────────────────
    "Bloom Phenology & Pollination Synchrony":
      "Hatua za Maua na Uchavushaji",
    "BBCH · GDD · EPP · BFH": "Hatua za Maua · Joto · Uchavushaji · Kuruka",
    "Peer-reviewed thermal-time bloom models (Delaplane & Mayer 2000 · Klein et al. 2007 · Meier BBCH · Williams EPP)":
      "Mifumo ya kisayansi ya kufuatilia kuchanua kwa maua, joto na muda bora wa uchavushaji",
    "Sync GPS": "Pata GPS",
    "Export Report (.md)": "Pakua Ripoti",
    "Live Bloom Sync Active:": "Ufuatiliaji wa Maua Sasa:",
    "Pollination Planner": "Mpango wa Uchavushaji",
    "Drill-Down Grid": "Kagua Sehemu za Shamba",
    "Pollination Calcs": "Vikokotoo vya Uchavushaji",
    "Crop Species (12 Peer-Reviewed)": "Aina ya Zao (Mazao 12)",
    "Orchard / Field Acreage": "Ukubwa wa Shamba (Ekari)",
    "Colony Strength (Frames/Hive)": "Nguvu ya Kundi (Masega/Mzinga)",
    "8 Frames (Standard Min.)": "Masega 8 (Kiwango cha Chini)",
    "10 Frames (Strong Single)": "Masega 10 (Mzinga Imara)",
    "16 Frames (BeeYield Double — +30% Force)":
      "Masega 16 (Mzinga Mkubwa wa BeeYield — +30% Nguvu)",
    "Region & Coordinates": "Eneo na GPS",
    "Lat": "Lat",
    "Lng": "Lng",
    "BBCH Universal Phenological Stage (Meier 2001)":
      "Hatua ya Kuchanua Maua Shambani",
    "Select observed orchard stage to compute exact GDD countdown, EPP synchrony & spray lockout.":
      "Chagua hatua ya maua unayoona shambani ili kuona siku zilizobaki, muda bora wa uchavushaji na lini kusitisha dawa.",
    "MOVE-IN": "INGIZA MIZINGA",
    "ACTIVE NOW": "INAENDELEA SASA",
    "EPP × Foraging Synchrony": "Uwiano wa Maua na Malisho",
    "Weather-Adjusted Stocking": "Idadi Bora ya Mizinga (Kulingana na Hewa)",
    "Thermal Rate (GDD/Day)": "Kiwango cha Joto kwa Siku",
    "7-Day Thermal Time (GDD) & Bee-Foraging Hours (BFH)":
      "Joto la Maua na Saa za Kuruka Nyuki (Siku 7)",
    "Bee-Foraging Hours (h)": "Saa za Malisho (saa)",
    "Daily GDD": "Joto la Siku",
    "Date": "Tarehe",
    "GDD": "Joto la Maua",
    "BFH / Status": "Saa za Kuruka / Hali",
    "Floral Biology & Pollination Mechanics":
      "Hali ya Maua na Namna ya Uchavushaji",
    "Nectar & Pollen Profile:": "Mbochi (Nekta) na Chavua:",
    "Visits Required:": "Ziara za Nyuki Zinazohitajika:",
    "Peak Foraging Window:": "Saa Bora za Malisho:",
    "Pollenizer Layout (UC ANR / FAO):": "Mpangilio wa Miti ya Chavua:",
    "Pallet Spacing (Delaplane & Mayer):": "Umbali kati ya Vituo vya Mizinga:",
    "East Africa / Seasonal Window:": "Msimu wa Afrika Mashariki:",
    "Synchronous Protogynous Dichogamy (Type A × Type B)":
      "Kulingana kwa Maua (Aina A na B)",
    "Optimal Temp:": "Joto Bora:",
    "Peer-Reviewed Sources": "Vyanzo vya Kisayansi",
    "Garibaldi (2013/2016) · Cunningham (2016) · Klein (2007)":
      "Tafiti za Kisayansi za Uchavushaji (Garibaldi · Cunningham · Klein)",
    "Yield-Achievement, Spatial Decay & Competitive Bloom Simulator":
      "Utabiri wa Mavuno, Umbali na Ushindani wa Maua",
    "Competing Flora / Weeds": "Magugu / Mimea Inayoshindana",
    "Low (Mowed / Weed-Free)": "Chini (Shamba Safi / Limefyekwa)",
    "Moderate (Border Flora)": "Wastani (Mimea Mpakani)",
    "High (Citrus / Wildflowers Nearby)": "Juu (Machungwa / Maua ya Mwituni Jirani)",
    "Pollination Saturation": "Kiwango cha Uchavushaji",
    "Predicted Yield Lift": "Ongezeko la Mavuno",
    "Est. Revenue Lift": "Ongezeko la Mapato",
    "Surplus Honey / Drops": "Ziada ya Asali / Vituo",
    "Spatial Coverage:": "Ufunikaji wa Shamba:",
    "Foraging Fidelity & Competition:": "Uaminifu wa Nyuki na Ushindani:",
    "UC ANR · FAO · ICIPE Standards": "Viwango vya Kimataifa (FAO · ICIPE)",
    "Pollination Contract & Field Audit": "Mkataba wa Uchavushaji na Ukaguzi",
    "Log Field Bloom Observation & Run CEBA AI Phenology Briefing":
      "Rekodi Hali ya Maua na Pata Ushauri wa Ceba AI",
    "Records link directly to your saved pollination runs and export cleanly to CSV.":
      "Rekodi zako huhifadhiwa kwenye misimu ya uchavushaji na unaweza kuzipakua kama CSV.",
    "Run CEBA AI Briefing": "Pata Ushauri wa Ceba AI",
    "Save Observation": "Hifadhi Uchunguzi",
    "Region / Apiary": "Eneo / Shamba la Nyuki",
    "Observed On": "Tarehe ya Uchunguzi",
    "Bloom Start": "Mwanzo wa Maua",
    "Peak Bloom": "Kilele cha Maua",
    "Bloom End": "Mwisho wa Maua",
    "Linked Pollination Run (Optional)": "Msimu wa Uchavushaji (Hiari)",
    "Standalone observation": "Uchunguzi wa pekee",
    "Zone / Block Label": "Jina la Sehemu / Kitalu",
    "e.g., Block B — Hass/Fuerte Row 4": "k.m., Kitalu B — Mstari wa 4 (Hass/Fuerte)",
    "Field Notes": "Maelezo ya Shambani",
    "Competing weeds, morning bee count, spray cutoff...":
      "Magugu yanayoshindana, nyuki wa asubuhi, siku ya kusitisha dawa...",
    "Run Version": "Toleo la Msimu",
    "Current version": "Toleo la sasa",
    "Live Open-Meteo 7-Day Forecast": "Utabiri wa Hali ya Hewa wa Siku 7",
    "Regional Baseline (Offline)": "Kiwango cha Kawaida (Nje ya Mtandao)",
    "Geolocation not supported by this browser": "Simu au kivinjari hiki hakitumii GPS",
    "Syncing GPS coordinates for live GDD & foraging forecast...":
      "Inapata GPS kwa utabiri wa joto la maua na malisho...",
    "GPS sync failed": "Imeshindwa kupata GPS",
    "AI request failed. Please try again.": "Ombi la AI limeshindwa. Tafadhali jaribu tena.",
    "AI generation failed. Please try again.": "Imeshindwa kuandaa jibu la AI. Tafadhali jaribu tena.",
    "Save failed": "Imeshindwa kuhifadhi",
    "Scientific bloom observation saved & synced to Pollination + Ceba AI":
      "Uchunguzi wa maua umehifadhiwa na kutumwa kwa Ceba AI",
    "Scientific Phenology Report (.md) exported": "Ripoti ya Kuchanua Maua imepakuliwa",
    "Bloom CSV exported": "Faili ya CSV ya maua imepakuliwa",
    // BBCH stage names & contract checklist
    "Inflorescence / Bud Swell": "Matumba ya Maua Yanavimba",
    "Visible Flower Buds (Tight Cluster)": "Matumba ya Maua Yanaonekana",
    "First Petals Visible (Popcorn / Pink)": "Maua Yanaanza Kujitokeza",
    "First Flowers Open (Initial Anthesis)": "Maua ya Kwanza Yamefunguka",
    "Beginning of Flowering (Move-In Trigger)": "Mwanzo wa Maua (Ingiza Mizinga Sasa)",
    "Full Flowering (Peak Bloom)": "Maua Yamechanua Kamili (Kilele)",
    "Flowering Fading (Majority Petals Fallen)": "Maua Yanafifia (Yanaanguka)",
    "End of Flowering / Fruit Set": "Mwisho wa Maua / Matunda Yanaanza",
    "Beekeeper": "Mfugaji wa Nyuki",
    "Farmer / Grower": "Mkulima",
    "Joint": "Pamoja",
    "Apiarist": "Mtaalamu wa Nyuki",
    "Colony Strength Audit (UC ANR / Delaplane & Mayer)":
      "Ukaguzi wa Nguvu ya Mizinga",
    "48–72h Pre-Placement Spray Cutoff & Active Bloom Lock":
      "Sitisha Dawa Saa 48–72 Kabla ya Kuleta Mizinga na Wakati wa Maua",
    "Competitive Understory Weed Mowing Before Move-In":
      "Fyeka Magugu Yanayoshindana Kabla ya Kuleta Mizinga",
    "Interior Pallet Distribution (4–8 Hives / Drop)":
      "Sambaza Mizinga Ndani ya Shamba (Mizinga 4–8 Kila Kituo)",
    "Canopy Shade & Clean Water Troughs (East Africa Drylands)":
      "Weka Kivuli na Maji Safi ya Kunywa (Maeneo Makavu)",
    "Mid-Bloom Pollen Trap & Visitation Verification":
      "Kagua Chavua na Ziara za Nyuki Katikati ya Msimu",

    // ── 6. lovable_ai/BeeFlightTracker.tsx ───────────────────────────────────
    "Bee Flight & Activity Tracker": "Ufuatiliaji wa Kuruka kwa Nyuki",
    "Realistic entrance counter, Pollen Foraging Ratio & live anomaly checks (synced to Flight Map)":
      "Hesabu nyuki mlangoni, kagua chavua na upate tahadhari za moja kwa moja kwenye Ramani ya Kuruka",
    "Close Form": "Funga Fomu",
    "Add Observation": "Rekodi Uchunguzi",
    "Observations": "Uchunguzi",
    "Avg Returning": "Wastani Wanaorudi",
    "bees/min": "nyuki/dak",
    "Avg Pollen Ratio": "Wastani wa Chavua",
    "Flagged Anomalies": "Tahadhari",
    "Log Scientifically Validated Entrance Observation":
      "Rekodi Hesabu ya Nyuki Mlangoni",
    "Start Timer": "Anza Saa",
    "Using Manual Numbers": "Unaandika Mwenyewe",
    "Enter Numbers Manually": "Andika Namba Mwenyewe",
    "Target Hive": "Mzinga",
    "+ Custom hive name...": "+ Andika jina la mzinga...",
    "Live Weather": "Hali ya Hewa Sasa",
    "Auto-Fill": "Jaza Sasa",
    "Click Auto-Fill for Open-Meteo": "Bonyeza Jaza Sasa kupata hali ya hewa",
    "Exiting / min (optional)": "Wanaotoka / dak (hiari)",
    "For swarm outflow check": "Kwa kukagua kama kundi linahama",
    "Forage Bearing & Distance (m)": "Mwelekeo na Umbali (m)",
    "Primary Flora / Crop": "Mimea / Zao Kuu",
    "Hive Latitude": "Latitudo ya Mzinga",
    "Hive Longitude": "Longitudo ya Mzinga",
    "Use Device GPS + Weather": "Tumia GPS ya Simu + Hewa",
    "Notes (pollen color, shade, ants, nearby spraying)...":
      "Maelezo (rangi ya chavua, kivuli, siafu, dawa jirani)...",
    "Fix unrealistic entries before saving:":
      "Rekebisha kwanza namba hizi kabla ya kuhifadhi:",
    "Plausible observation · No biosecurity or weather-mismatch anomalies detected.":
      "Uchunguzi ni sahihi · Hakuna tahadhari ya afya ya nyuki wala hali ya hewa.",
    "Saving...": "Inahifadhi...",
    "Flight Activity & Pollen Return Trend":
      "Mwenendo wa Kuruka na Chavua",
    "Returning Bees/Min": "Nyuki Wanaorudi/Dak",
    "Pollen Loads/Min": "Wenye Chavua/Dak",
    "No flight observations logged yet": "Bado hujarekodi uchunguzi wowote wa kuruka",
    "Enter or GPS-lock apiary coordinates first to load real weather.":
      "Weka au nasa GPS ya shamba kwanza ili kupata hali ya hewa ya sasa.",
    "Could not fetch Open-Meteo live weather.":
      "Imeshindwa kupata hali ya hewa ya sasa.",
    "Browser geolocation is unavailable on this device.":
      "Huduma ya GPS haipatikani kwenye kifaa hiki.",
    "Location permission denied — enter coordinates manually.":
      "Ruhusa ya GPS imekataliwa — ingiza mahali kwa mkono.",

    // ── 7. OrchardDashboardView.tsx ──────────────────────────────────────────
    "No Apiary Selected": "Hujachagua Shamba la Nyuki",
    "Select an apiary to view data.": "Chagua shamba la nyuki ili kuona taarifa zake.",
    "Total Hives": "Jumla ya Mizinga",
    "Strength": "Nguvu",
    "Avg Weight": "Wastani wa Uzito",
    "Orchard Sector": "Sehemu ya Shamba la Matunda",
    "Fair": "Wastani",
    "Alert": "Tahadhari",
    "Live": "Moja kwa Moja",
    "Foraging Activity": "Shughuli za Malisho",
    "Today": "Leo",
    "Waiting for live sensor stream...": "Inasubiri taarifa kutoka kwa vihisi vya mzinga...",
    "Activity": "Shughuli",
    "Foraging": "Malisho",
    "Schedule Inspection": "Panga Ukaguzi",
    "Check colony health": "Kagua afya ya nyuki",
    "Log Harvest": "Rekodi Mavuno",
    "Record production metrics": "Andika kiasi cha mavuno",
    "Filtering by apiary...": "Inachuja kwa shamba la nyuki...",

    // ── 8. BiologicalIntelligenceSection.tsx ─────────────────────────────────
    "Biological Intelligence": "Maarifa ya Afya ya Nyuki",
    "Biological signals": "Ishara za ndani ya mzinga",
    "Sound, temperature and activity read straight from inside the colony.":
      "Sauti, joto na shughuli zinazosomwa moja kwa moja ndani ya mzinga.",
    "Environmental & satellite data": "Hali ya hewa na picha za setilaiti",
    "Weather, bloom timing and land cover around every apiary and field.":
      "Hali ya hewa, muda wa maua kuchanua na uoto karibu na kila shamba.",
    "AI": "AI",
    "Models that connect the signals and learn what normal looks like.":
      "Mifumo inayounganisha taarifa hizi na kujua hali nzuri ya nyuki.",
    "Understand": "Elewa",
    "what is happening now": "kinachoendelea sasa",
    "Predict": "Tabiri",
    "what comes next": "kinachokuja",
    "Act earlier": "Chukua hatua mapema",
    "before losses show": "kabla ya kupata hasara",
    "Where we started": "Tulipoanzia",
    "Helping beekeepers understand their colonies before problems become visible.":
      "Kuwasaidia wafugaji kuelewa mizinga yao kabla matatizo hayajazidi.",
    "Why it matters": "Kwa nini ni muhimu",
    "Strong colonies drive effective pollination, and pollination underpins agriculture and food production.":
      "Nyuki wenye nguvu huchavusha mazao vizuri, na uchavushaji ndio msingi wa mavuno bora na chakula.",
    "What we do today": "Tunachofanya leo",
    "Monitoring bee health and measuring pollination performance in the crops we serve.":
      "Kufuatilia afya ya nyuki na kupima mafanikio ya uchavushaji shambani.",
    "Understanding biology before the outcome is visible.":
      "Kujua hali ya nyuki mapema kabla hasara haijatokea.",
    "BeeYield combines biological signals from inside the hive with environmental and satellite data, then applies AI to understand what is happening across a pollination system, predict what comes next, and help farmers and beekeepers act earlier.":
      "BeeYield huunganisha ishara za ndani ya mzinga na taarifa za hali ya hewa na setilaiti, kisha kutumia AI kuelewa kinachoendelea shambani, kutabiri yanayokuja, na kuwasaidia wakulima na wafugaji kuchukua hatua mapema.",
    "What it gives you": "Faida kwako",
    "The future of resilient agriculture starts with":
      "Mustakabali wa kilimo imara unaanza na",
    "healthier bees.": "nyuki wenye afya bora.",
    "BeeYield grew out of the real challenges beekeepers face every day, from protecting colony health to knowing what is actually happening inside the hive.":
      "BeeYield ilizaliwa kutokana na changamoto halisi za wafugaji wa nyuki kila siku — kuanzia kulinda afya ya nyuki hadi kujua kinachoendelea ndani ya mzinga.",
    "We build smart, accessible technology that pairs biological signals, environmental data and AI with easy-to-use digital tools, turning complex data into clear, actionable insight. That means risks are spotted before they become visible, and decisions are better informed.":
      "Tunatengeneza teknolojia rahisi kutumia inayounganisha ishara za mzinga, hali ya hewa na AI, na kubadilisha data nyingi kuwa ushauri wazi wa kutekeleza. Hivyo hatari hugunduliwa mapema na unafanya maamuzi bora zaidi.",
    "In-hive sensing in partnership with": "Vihisi vya ndani ya mzinga kwa ushirikiano na",
    "This is BeeYield: starting with bees, advancing Biological Intelligence, and building a more resilient future for agriculture.":
      "Hii ndiyo BeeYield: tunaanza na nyuki, tunaendeleza maarifa ya afya ya nyuki, na tunajenga kilimo imara zaidi.",

    // ── 9. UserHourlyDataHub.tsx ─────────────────────────────────────────────
    "Good Flight": "Kuruka Kuzuri",
    "Fair Flight": "Kuruka kwa Wastani",
    "Bees Inside": "Nyuki Ndani",
    "Night Rest": "Mapumziko ya Usiku",
    "Your Hourly Hive Data Points & Forage Map":
      "Taarifa za Kila Saa za Mizinga na Ramani ya Malisho",
    "No IoT sensor data faked": "Hakuna data bandia ya vihisi",
    "Select hive for hourly data points": "Chagua mzinga kuona taarifa za kila saa",
    "Export CSV": "Pakua CSV",
    "Best Bee Flight Window": "Saa Bora za Kuruka Nyuki",
    "No full optimal window today": "Hakuna saa kamili bora za kuruka leo",
    "Bee-Safe Spray Window": "Muda Salama wa Kunyunyizia Dawa",
    "Check wind & rain before spraying": "Kagua upepo na mvua kabla ya kunyunyizia",
    "Avoid spraying while bees are flying": "Usinyunyizie dawa wakati nyuki wanaruka",
    "Weather Watch": "Hali ya Hewa Leo",
    "No heavy rain expected": "Hakuna mvua kubwa inayotarajiwa",
    "Smooth daytime flying": "Nyuki wataruka vizuri mchana",
    "Your Daily Data Points Total": "Jumla ya Vipimo vya Leo",
    "Hourly Data (24h)": "Taarifa za Kila Saa (Saa 24)",
    "GPS Crop, Forage & Heatmap": "Mazao, Malisho na Ramani ya Joto",
    "24-Hour Bee Flight Heatmap": "Ramani ya Kuruka Nyuki (Saa 24)",
    "Good": "Nzuri",
    "Stay Inside": "Baki Ndani",
    "Night": "Usiku",
    "Per Data Point": "Kwa Kila Kipimo",
    "Cards": "Kadi",
    "Table": "Jedwali",
    "All Data Points (40)": "Vipimo Vyote (40)",
    "Flight, Weather & Sun": "Kuruka, Hewa na Jua",
    "Wind, Pressure & Clouds": "Upepo, Shinikizo na Mawingu",
    "Soil (All 9 Depths)": "Udongo (Vina 9)",
    "Air Quality (7)": "Usafi wa Hewa (7)",
    "Satellite & GPS Forage": "Setilaiti na Malisho",
    "Data Point (Every Hour)": "Kipimo (Kila Saa)",
    "Bee Flight Status": "Hali ya Kuruka Nyuki",
    "live model": "taarifa ya sasa",
    "Flight Efficiency": "Ufanisi wa Kuruka",
    "Effective Forage Radius": "Umbali wa Malisho Sasa",
    "Temperature (2m)": "Joto la Hewa (m 2)",
    "Feels Like": "Joto Linalohisika",
    "Dew Point (2m)": "Kiwango cha Umande",
    "Relative Humidity": "Unyevu wa Hewa",
    "VPD (Nectar Drying)": "Ukavu wa Hewa (Kukauka Mbochi)",
    "Total Precipitation": "Jumla ya Mvua",
    "Rain / Showers": "Mvua / Manyunyu",
    "Rain Probability": "Uwezekano wa Mvua",
    "Sunlight (Solar GHI)": "Nguvu ya Mwanga wa Jua",
    "UV Index": "Ukali wa Miale ya Jua",
    "ET₀ Evapotranspiration": "Upotevu wa Maji Mimea",
    "Wind Speed (10m)": "Kasi ya Upepo (m 10)",
    "Wind Gusts (10m)": "Upepo Mkali wa Ghafla (m 10)",
    "Canopy Wind (80m)": "Upepo Juu ya Miti (m 80)",
    "Wind Direction": "Mwelekeo wa Upepo",
    "Sea-Level Pressure": "Shinikizo la Hewa (Bahari)",
    "Surface Pressure": "Shinikizo la Hewa (Ardhini)",
    "Cloud Cover (Total)": "Mawingu (Jumla)",
    "Clouds (Low / Mid / High)": "Mawingu (Chini / Kati / Juu)",
    "Visibility": "Umbali wa Kuona",
    "Soil Temp (0 cm)": "Joto la Udongo (sm 0)",
    "Soil Temp (6 cm)": "Joto la Udongo (sm 6)",
    "Soil Temp (18 cm)": "Joto la Udongo (sm 18)",
    "Soil Temp (54 cm)": "Joto la Udongo (sm 54)",
    "Soil Moisture (0–1 cm)": "Unyevu wa Udongo (sm 0–1)",
    "Soil Moisture (1–3 cm)": "Unyevu wa Udongo (sm 1–3)",
    "Soil Moisture (3–9 cm)": "Unyevu wa Udongo (sm 3–9)",
    "Soil Moisture (9–27 cm)": "Unyevu wa Udongo (sm 9–27)",
    "Soil Moisture (27–81 cm)": "Unyevu wa Udongo (sm 27–81)",
    "Air Quality (US AQI)": "Usafi wa Hewa",
    "PM2.5 / PM10": "Vumbi Hewani (PM2.5 / PM10)",
    "Ozone (O₃) / NO₂": "Gesi Hewani (Ozoni / NO₂)",
    "CO / SO₂": "Moshi na Gesi (CO / SO₂)",
    "Exact Hive GPS": "GPS Sahihi ya Mzinga",
    "Cropland / Woodland": "Mashamba / Misitu",
    "Mapped Forage Zones": "Maeneo ya Malisho",
    "Sentinel-2 NDVI (250m)": "Ukijani wa Mimea (m 250)",
    "Sentinel-2 NDVI (1.5km)": "Ukijani wa Mimea (km 1.5)",
    "14-Day NDVI Trend": "Mabadiliko ya Ukijani (Siku 14)",
    "Canopy Moisture (NDMI)": "Unyevu wa Majani",
    "EVI / Surface Water NDWI": "Afya ya Mimea / Maji",
    "Bloom Index / Cloud %": "Kiwango cha Maua / Mawingu %",
    "Live Measurements / Hr": "Vipimo Hai / Saa",
    "Showing all live non-sensor hourly data points from MET Norway (Yr.no) + Open-Meteo (weather, sunlight, wind, pressure, 9 soil depths, and air quality). Hardware-only IoT sensor points (internal hive temp/humidity/light, weight, entrance traffic, acoustics, mechanical sprayer airflow) stay excluded until physical sensors are connected.":
      "Inaonyesha taarifa zote za kila saa za hali ya hewa, jua, upepo, shinikizo, vina 9 vya udongo na usafi wa hewa. Vipimo vya ndani ya mzinga (joto, unyevu, uzito, nyuki mlangoni na sauti) vitaonekana mara tu utakapounganisha vihisi halisi kwenye mzinga.",
    "Temp / Dew / Humidity": "Joto / Umande / Unyevu",
    "Wind 10m / 80m / Gusts": "Upepo m10 / m80 / Wa Ghafla",
    "Pressure / VPD / ET₀": "Shinikizo / Ukavu / Mvukizo",
    "Soil (6cm / Moisture) · AQI": "Udongo (sm 6 / Unyevu) · Hewa",
    "No hours match this filter today.": "Hakuna saa zinazolingana na chaguo hili leo.",
    "Hour": "Saa",
    "Bee Advice": "Ushauri wa Nyuki",
    "Temp / Dew": "Joto / Umande",
    "Wind / 80m": "Upepo / m 80",
    "Pressure": "Shinikizo",
    "Rain / ET₀": "Mvua / Mvukizo",
    "Soil (6cm / Moist)": "Udongo (sm 6 / Unyevu)",
    "Exact GPS Foraging Radius Map (250 m & 1.5 km)":
      "Ramani ya GPS ya Malisho (m 250 na km 1.5)",
    "Copernicus Sentinel-2 (10 m Satellite)": "Picha ya Setilaiti (m 10)",
    "Live Pass": "Picha ya Sasa",
    "Awaiting CDSE Key": "Inasubiri Kuunganishwa",
    "NDVI (250m)": "Ukijani (m 250)",
    "NDVI (1.5km)": "Ukijani (km 1.5)",
    "Moisture NDMI": "Unyevu wa Majani",
    "EVI Canopy": "Afya ya Majani",
    "Water NDWI": "Maji Eneo Hili",
    "14d ΔNDVI": "Mabadiliko (Siku 14)",
    "Zero fake NDVI numbers: add CDSE_CLIENT_ID & CDSE_CLIENT_SECRET in Vercel to activate live 10 m Sentinel-2 passes.":
      "Hakuna namba bandia za setilaiti: weka ufunguo wa CDSE kwenye mipangilio ya mfumo ili kuwasha picha za moja kwa moja za setilaiti.",
    "Live 3×3 Spatial Microclimate Heatmap (~1.3 km grid)":
      "Ramani ya Joto na Unyevu Shambani (eneo la ~km 1.3)",
    "Temp · Soil Moist · Elev": "Joto · Unyevu Udongo · Mwinuko",
    "Mapped Surrounding Crops, Trees & Water": "Mazao, Miti na Maji Jirani",
    "No mapped OpenStreetMap crop/woodland polygons within 1.5 km of these coordinates yet. Exact GPS soil, solar, and weather telemetry remain active.":
      "Hakuna ramani ya mazao au miti ndani ya km 1.5 ya eneo hili bado. Taarifa sahihi za GPS za udongo, jua na hali ya hewa zinaendelea kufanya kazi.",
    "CEBA AI Automatic Hourly Training Active":
      "Ceba AI Inajifunza Kiotomatiki Kila Saa",
    "Every hourly weather, soil, air-quality, and landscape data point for your hives is stored in your daily reports, sent to your Notification Center, and queued to train CEBA AI automatically.":
      "Kila taarifa ya kila saa ya hali ya hewa, udongo na mazingira ya mizinga yako huhifadhiwa kwenye ripoti zako za kila siku, kutumwa kwenye Arifa na kuifundisha Ceba AI kiotomatiki.",
    "Syncing...": "Inasasisha...",
    "Copied": "Imenakiliwa",
    "Share Summary": "Shiriki Muhtasari",
    "Daily Bee Flight Window": "Saa za Kuruka Nyuki Leo",
    "Temp & GDD": "Joto na Maua",
    "Rain & Wind": "Mvua na Upepo",
    "Soil & ET₀": "Udongo na Mvukizo",
    "Hives & Points": "Mizinga na Vipimo",
    "Your daily reports will appear here automatically as hourly data points sync.":
      "Ripoti zako za kila siku zitaonekana hapa kiotomatiki kadri taarifa za kila saa zinavyoingia.",

    // ── 10. CebaTrainingReportsPanel.tsx ─────────────────────────────────────
    "CEBA AI Training Proof & Audit Reports":
      "Ripoti za Mafunzo ya Ceba AI",
    "Trained & Active": "Imefundishwa na Inafanya Kazi",
    "Ready": "Tayari",
    "Authorized: Sole Admin": "Ruhusa: Msimamizi Mkuu Pekee",
    "Training CEBA AI...": "Inafundisha Ceba AI...",
    "Sync & Train Now": "Sasisha na Fundisha Sasa",
    "Export Report": "Pakua Ripoti",
    "Trained Data Points Today": "Vipimo Vilivyotumika Leo",
    "Users Trained": "Watumiaji Waliofundishwa",
    "Per-user isolated models": "Mfumo huru kwa kila mtumiaji",
    "Hives Trained": "Mizinga Iliyofundishwa",
    "Last Verified": "Ilithibitishwa Mwisho",
    "Auto-cron active": "Ratiba ya kiotomatiki inafanya kazi",
    "User / Account": "Mtumiaji / Akaunti",
    "Apiary": "Shamba la Nyuki",
    "Daily Points Trained": "Vipimo vya Leo",
    "Model Version": "Toleo la Mfumo",
    "Status": "Hali",
    'No per-user training records synced yet today — click "Sync & Train Now".':
      'Bado hakuna rekodi za mafunzo leo — bonyeza "Sasisha na Fundisha Sasa".',
    "Could not load CEBA AI training report":
      "Imeshindwa kupakia ripoti ya mafunzo ya Ceba AI",
    "Training trigger failed": "Imeshindwa kuanzisha mafunzo",
  },

  patterns: [
    // FlightMapView dynamic patterns
    {
      regex: /^Plan Route \((\d+)\)$/,
      replace: (m) => `Panga Njia (${m[1]})`,
    },
    {
      regex: /^(\d+) active flight\/field anomaly alert\(s\)$/,
      replace: (m) => `Tahadhari ${m[1]} za kuruka au shambani`,
    },
    {
      regex: /^Forage potential ~(\d+)% · (.+)$/,
      replace: (m) => `Wingi wa malisho ~${m[1]}% · ${m[2]}`,
    },
    {
      regex: /^Nominal baseline: (.+)$/,
      replace: (m) => `Kiwango cha kawaida: ${m[1]}`,
    },
    {
      regex: /^Nominal ceiling: (.+)$/,
      replace: (m) => `Kiwango cha juu: ${m[1]}`,
    },
    {
      regex: /^Forage share (\d+)% · (\d+) field logs$/,
      replace: (m) => `Malisho ${m[1]}% · Rekodi ${m[2]} za shambani`,
    },
    {
      regex: /^No meteorological, topographic, or biosecurity anomalies active right now\. Colonies can safely operate across the full ([\d.]+) km effective radius\.$/,
      replace: (m) =>
        `Hali ya hewa na usalama wa nyuki ni mzuri sasa. Nyuki wanaweza kuruka salama hadi umbali wa km ${m[1]}.`,
    },
    {
      regex: /^Action: (.+)$/,
      replace: (m) => `Hatua: ${m[1]}`,
    },
    {
      regex: /^Manage \((\d+)\) →$/,
      replace: (m) => `Simamia (${m[1]}) →`,
    },
    {
      regex: /^Nominal: (.+)$/,
      replace: (m) => `Kawaida: ${m[1]}`,
    },
    {
      regex: /^Core: (\d+)m$/,
      replace: (m) => `Karibu: m ${m[1]}`,
    },
    {
      regex: /^Field Obs: (.+)$/,
      replace: (m) => `Uchunguzi: ${m[1]}`,
    },
    {
      regex: /^Range: (\d+) m · Bearing: (\d+)°$/,
      replace: (m) => `Umbali: m ${m[1]} · Mwelekeo: ${m[2]}°`,
    },
    {
      regex: /^Flora: (.+)$/,
      replace: (m) => `Mimea: ${m[1]}`,
    },
    {
      regex: /^Status: (.+)$/,
      replace: (m) => `Hali: ${m[1]}`,
    },
    {
      regex: /^Bee Crossing: (.+)$/,
      replace: (m) => `Njia ya Nyuki: ${m[1]}`,
    },
    {
      regex: /^Synced IoT: (.+)$/,
      replace: (m) => `Kihisi cha Mzinga: ${m[1]}`,
    },
    {
      regex: /^Corridor Distance: (\d+) m$/,
      replace: (m) => `Umbali wa Njia: m ${m[1]}`,
    },
    {
      regex: /^Brood Temp: ([\d.]+)°C$/,
      replace: (m) => `Joto la Mabuu: ${m[1]}°C`,
    },
    {
      regex: /^IoT Bee Crossings: (ON|OFF) \((\d+) IoT\)$/,
      replace: (m) =>
        `Njia za Nyuki (Vihisi): ${m[1] === "ON" ? "ZIMEWASHWA" : "ZIMEZIMWA"} (Vihisi ${m[2]})`,
    },
    {
      regex: /^IoT-Synced Bee Crossing Zones \((\d+) corridors\)$/,
      replace: (m) => `Njia za Nyuki za Vihisi (njia ${m[1]})`,
    },
    {
      regex: /^(\d+) live IoT sensor\(s\) synced$/,
      replace: (m) => `Vihisi ${m[1]} vya mzinga vimeunganishwa`,
    },
    {
      regex: /^Live conditions: (.+)$/,
      replace: (m) => `Hali ya sasa: ${m[1]}`,
    },
    {
      regex: /^Weather feed active for (.+)\.$/,
      replace: (m) => `Taarifa za hali ya hewa zinafanya kazi kwa ${m[1]}.`,
    },
    {
      regex: /^Core flight window is strongest inside (\d+) km\.$/,
      replace: (m) => `Nyuki hufanya kazi vizuri zaidi ndani ya km ${m[1]}.`,
    },
    {
      regex: /^Selected: (\d+) of (\d+) hive\(s\)$/,
      replace: (m) => `Umechagua: mizinga ${m[1]} kati ya ${m[2]}`,
    },
    {
      regex: /^(\d+) target colony waypoint\(s\) selected$/,
      replace: (m) => `Vituo ${m[1]} vya mizinga vimechaguliwa`,
    },
    {
      regex: /^Calculated Route Itinerary \((\d+) IoT devices\)$/,
      replace: (m) => `Mpango wa Njia ya Ukaguzi (Vihisi ${m[1]})`,
    },
    {
      regex: /^Route plan ready with (\d+) stop\(s\)\.$/,
      replace: (m) => `Njia yako iko tayari ikiwa na vituo ${m[1]}.`,
    },
    {
      regex: /^(\d+) hive\(s\)$/,
      replace: (m) => (m[1] === "1" ? "mzinga 1" : `mizinga ${m[1]}`),
    },
    {
      regex: /^Bloom × Flight Sync: (\d+)%$/,
      replace: (m) => `Uwiano wa Maua na Kuruka: ${m[1]}%`,
    },
    {
      regex: /^Temp (\d+)% · Wind (\d+)%$/,
      replace: (m) => `Joto ${m[1]}% · Upepo ${m[2]}%`,
    },
    {
      regex: /^([\d.]+) h\/day$/,
      replace: (m) => `saa ${m[1]}/siku`,
    },
    {
      regex: /^of ([\d.]+)h stigma receptivity$/,
      replace: (m) => `kati ya saa ${m[1]} maua yanapopokea chavua`,
    },
    {
      regex: /^([\d.]+) days$/,
      replace: (m) => `siku ${m[1]}`,
    },
    {
      regex: /^GDD \+([\d.]+) °C·d\/day$/,
      replace: (m) => `Joto la maua +${m[1]} °C/siku`,
    },

    // FlightActivityToolsPanel & BeeFlightTracker dynamic patterns
    {
      regex: /^Scientifically validated field count for (.+) \((\d+) IoT devices\) · Plots directly onto Flight Map$/,
      replace: (m) =>
        `Hesabu ya nyuki kwa ${m[1]} (vihisi ${m[2]}) · Huonekana moja kwa moja kwenye Ramani ya Kuruka`,
    },
    {
      regex: /^Counting · (\d+)s left$/,
      replace: (m) => `Inahesabu · sekunde ${m[1]} zimebaki`,
    },
    {
      regex: /^(\d+)s remaining$/,
      replace: (m) => `sekunde ${m[1]} zimebaki`,
    },
    {
      regex: /^Projected Rate \((\d+)s window\)$/,
      replace: (m) => `Kadirio kwa Dakika (muda wa sek ${m[1]})`,
    },
    {
      regex: /^Pollen \((\d+)%\)$/,
      replace: (m) => `Chavua (${m[1]}%)`,
    },
    {
      regex: /^Pollen (\d+)%$/,
      replace: (m) => `Chavua ${m[1]}%`,
    },
    {
      regex: /^Pollen Loads \/ min \(≤ (\d+)\)$/,
      replace: (m) => `Wenye Chavua / dak (≤ ${m[1]})`,
    },
    {
      regex: /^\+1 Returning Bee \((\d+)\)$/,
      replace: (m) => `+1 Anayerudi (${m[1]})`,
    },
    {
      regex: /^\+1 Returning WITH Pollen \((\d+)\)$/,
      replace: (m) => `+1 Anayerudi NA Chavua (${m[1]})`,
    },
    {
      regex: /^Detected Observation Anomalies \((\d+)\)$/,
      replace: (m) => `Tahadhari Zilizogunduliwa (${m[1]})`,
    },
    {
      regex: /^Anomalies Detected \((\d+)\)$/,
      replace: (m) => `Tahadhari (${m[1]})`,
    },
    {
      regex: /^Recent Entrance Observations \((\d+)\)$/,
      replace: (m) => `Uchunguzi wa Karibuni (${m[1]})`,
    },
    {
      regex: /^Today BFH: ([\d.]+) h\/day$/,
      replace: (m) => `Kuruka Leo: saa ${m[1]}/siku`,
    },
    {
      regex: /^Colony Baseline Activity: (\d+) bees\/min$/,
      replace: (m) => `Shughuli ya Kawaida: nyuki ${m[1]}/dak`,
    },
    {
      regex: /^Forage Abundance Multiplier: ([\d.]+)×$/,
      replace: (m) => `Kiwango cha Wingi wa Malisho: ${m[1]}×`,
    },
    {
      regex: /^(\d+) pollen \((\d+)%\)$/,
      replace: (m) => `chavua ${m[1]} (${m[2]}%)`,
    },
    {
      regex: /^(\d+)s observation complete: (\d+) bees\/min \((\d+) with pollen\)$/,
      replace: (m) =>
        `Uchunguzi wa sek ${m[1]} umekamilika: nyuki ${m[2]}/dak (${m[3]} wenye chavua)`,
    },
    {
      regex: /^(\d+)s count complete: (\d+) bees\/min \((\d+) with pollen\)$/,
      replace: (m) =>
        `Hesabu ya sek ${m[1]} imekamilika: nyuki ${m[2]}/dak (${m[3]} wenye chavua)`,
    },
    {
      regex: /^Live weather synced: (.+)$/,
      replace: (m) => `Hali ya hewa imesasishwa: ${m[1]}`,
    },
    {
      regex: /^Live weather loaded: (.+)$/,
      replace: (m) => `Hali ya hewa imepakiwa: ${m[1]}`,
    },
    {
      regex: /^Loaded (\d+) anomaly-aware hourly flight forecasts & synced BFH$/,
      replace: (m) => `Utabiri wa saa ${m[1]} wa kuruka kwa nyuki umepakiwa`,
    },

    // HivePlacementMap dynamic patterns
    {
      regex: /^Wind: (\d+) km\/h$/,
      replace: (m) => `Upepo: km/h ${m[1]}`,
    },
    {
      regex: /^Wind FROM: (\d+)°$/,
      replace: (m) => `Upepo KUTOKA: ${m[1]}°`,
    },
    {
      regex: /^Temp: (\d+)°C$/,
      replace: (m) => `Joto: ${m[1]}°C`,
    },
    {
      regex: /^Competing Weeds: (\d+)%$/,
      replace: (m) => `Magugu Yanayoshindana: ${m[1]}%`,
    },
    {
      regex: /^CEBA AI GPS Hive-Pad Deployment Plan \((\d+) pads · (\d+) hives\)$/,
      replace: (m) => `Mpango wa Ceba AI wa Kuweka Mizinga (vituo ${m[1]} · mizinga ${m[2]})`,
    },
    {
      regex: /^Threaded comments \((\d+)\)$/,
      replace: (m) => `Maoni (${m[1]})`,
    },
    {
      regex: /^Comment pinned at ([\d.-]+), ([\d.-]+)$/,
      replace: (m) => `Maoni yamewekwa kwenye ${m[1]}, ${m[2]}`,
    },
    {
      regex: /^Focus map on ([\d.-]+), ([\d.-]+)$/,
      replace: (m) => `Onyesha ramani kwenye ${m[1]}, ${m[2]}`,
    },
    {
      regex: /^Saved layout-v(\d+) to harvest run$/,
      replace: (m) => `Mpangilio toleo la ${m[1]} umehifadhiwa kwenye msimu wa mavuno`,
    },

    // ForageZonesPage dynamic patterns
    {
      regex: /^(\d+) zones?$/,
      replace: (m) => (m[1] === "1" ? "eneo 1" : `maeneo ${m[1]}`),
    },
    {
      regex: /^All Apiaries \((\d+)\)$/,
      replace: (m) => `Mashamba Yote (${m[1]})`,
    },
    {
      regex: /^~([\d.]+) km² per zone$/,
      replace: (m) => `~km² ${m[1]} kwa kila eneo`,
    },
    {
      regex: /^([\d.]+) km radius \(~([\d.]+) km²\)$/,
      replace: (m) => `Umbali km ${m[1]} (~km² ${m[2]})`,
    },
    {
      regex: /^(\d+)% Density · (.+)$/,
      replace: (m) => `Wingi ${m[1]}% · ${m[2]}`,
    },
    {
      regex: /^Add forage zone for (.+)$/,
      replace: (m) => `Ongeza eneo la malisho kwa ${m[1]}`,
    },

    // BloomPhenology dynamic patterns
    {
      regex: /^Accumulated GDD \(Base (\d+)°C\)$/,
      replace: (m) => `Joto la Maua Lililokusanywa (Msingi ${m[1]}°C)`,
    },
    {
      regex: /^Klein et al\. \(2007\): (.+) \((.+) loss w\/o bees\)$/,
      replace: (m) => `Utafiti wa Uchavushaji: ${m[1]} (hasara ya ${m[2]} bila nyuki)`,
    },
    {
      regex: /^Hive Move-In \(BBCH (\d+)\)$/,
      replace: (m) => `Ingiza Mizinga (Hatua ${m[1]})`,
    },
    {
      regex: /^(\d+) Days$/,
      replace: (m) => `Siku ${m[1]}`,
    },
    {
      regex: /^(\d+) Hives$/,
      replace: (m) => (m[1] === "1" ? "Mzinga 1" : `Mizinga ${m[1]}`),
    },
    {
      regex: /^(\d+)\/100 \((.+) Risk\)$/,
      replace: (m) => {
        const lvl = m[2].toLowerCase();
        const sw =
          lvl === "high"
            ? "Juu"
            : lvl === "moderate" || lvl === "medium"
              ? "Wastani"
              : lvl === "low"
                ? "Chini"
                : m[2];
        return `${m[1]}/100 (Hatari: ${sw})`;
      },
    },
    {
      regex: /^Auto-Set Optimal \((\d+) Hives\)$/,
      replace: (m) => `Weka Idadi Bora (${m[1]} Mizinga)`,
    },
    {
      regex: /^Hives Deployed \((\d+) hives\)$/,
      replace: (m) => `Mizinga Iliyowekwa (${m[1]})`,
    },
    {
      regex: /^Max Tree Distance \((\d+) m · λ=(\d+) m\)$/,
      replace: (m) => `Umbali wa Juu wa Mti (m ${m[1]} · bora m ${m[2]})`,
    },
    {
      regex: /^Spatial: (\d+)%$/,
      replace: (m) => `Ufunikaji: ${m[1]}%`,
    },
    {
      regex: /^\+([\d.]+)% vs\. no bees$/,
      replace: (m) => `+${m[1]}% zaidi ya bila nyuki`,
    },
    {
      regex: /^(\d+) pallet drops?$/,
      replace: (m) => (m[1] === "1" ? "kituo 1 cha mizinga" : `vituo ${m[1]} vya mizinga`),
    },
    {
      regex: /^(\d+)\/(\d+) Ready$/,
      replace: (m) => `${m[1]}/${m[2]} Tayari`,
    },
    {
      regex: /^Export CSV \((\d+)\)$/,
      replace: (m) => `Pakua CSV (${m[1]})`,
    },
    {
      regex: /^Bloom Intensity \((\d+)%\)$/,
      replace: (m) => `Wingi wa Maua (${m[1]}%)`,
    },
    {
      regex: /^Saved Field Observations \((\d+)\)$/,
      replace: (m) => `Uchunguzi Uliohifadhiwa (${m[1]})`,
    },
    {
      regex: /^Recommended hive action: (.+)$/,
      replace: (m) => `Hatua inayopendekezwa: ${m[1]}`,
    },

    // OrchardDashboardView dynamic patterns
    {
      regex: /^(.+) conditions$/,
      replace: (m) => `Hali ya hewa: ${m[1]}`,
    },
    {
      regex: /^Live readings \| (.+)$/,
      replace: (m) => `Vipimo vya sasa | ${m[1]}`,
    },

    // UserHourlyDataHub & CebaTrainingReportsPanel dynamic patterns
    {
      regex: /^CEBA AI Auto-Training: (\d+) pts$/,
      replace: (m) => `Mafunzo ya Ceba AI: vipimo ${m[1]}`,
    },
    {
      regex: /^(\d+) hive\(s\) tracked hourly$/,
      replace: (m) =>
        m[1] === "1" ? "Mzinga 1 unafuatiliwa kila saa" : `Mizinga ${m[1]} inafuatiliwa kila saa`,
    },
    {
      regex: /^Peak heat: ([\d.]+)°C at (.+)$/,
      replace: (m) => `Joto la juu: ${m[1]}°C saa ${m[2]}`,
    },
    {
      regex: /^([\d.]+) mm around (.+)$/,
      replace: (m) => `mm ${m[1]} karibu saa ${m[2]}`,
    },
    {
      regex: /^(\d+) restricted hour\(s\) today$/,
      replace: (m) => `Saa ${m[1]} zilizozuiliwa leo`,
    },
    {
      regex: /^([\d,]+) live points today$/,
      replace: (m) => `Vipimo hai ${m[1]} leo`,
    },
    {
      regex: /^Saved Daily Reports \((\d+)\)$/,
      replace: (m) => `Ripoti za Kila Siku (${m[1]})`,
    },
    {
      regex: /^All 24h \((\d+)\)$/,
      replace: (m) => `Saa 24 Zote (${m[1]})`,
    },
    {
      regex: /^Best Flight \((\d+)\)$/,
      replace: (m) => `Kuruka Bora (${m[1]})`,
    },
    {
      regex: /^Rain \/ Wind Risk \((\d+)\)$/,
      replace: (m) => `Hatari ya Mvua / Upepo (${m[1]})`,
    },
    {
      regex: /^(.+) Hives \((\d+)\):$/,
      replace: (m) => `Mizinga ya ${m[1]} (${m[2]}):`,
    },
    {
      regex: /^\+(\d+) more \(use dropdown above\)$/,
      replace: (m) => `+${m[1]} zaidi (chagua juu)`,
    },
    {
      regex: /^(.+) · Hourly$/,
      replace: (m) => `${m[1]} · Kila Saa`,
    },
    {
      regex: /^Center: ([\d.-]+)°, ([\d.-]+)°$/,
      replace: (m) => `Katikati: ${m[1]}°, ${m[2]}°`,
    },
    {
      regex: /^Crops \((\d+)\)$/,
      replace: (m) => `Mazao (${m[1]})`,
    },
    {
      regex: /^Woodland & Forage \((\d+)\)$/,
      replace: (m) => `Misitu na Malisho (${m[1]})`,
    },
    {
      regex: /^Water \((\d+)\)$/,
      replace: (m) => `Maji (${m[1]})`,
    },
    {
      regex: /^Latest clear Sentinel-2 pass: (.+) \((\d+)d ago\)\.$/,
      replace: (m) => `Picha safi ya mwisho ya setilaiti: ${m[1]} (siku ${m[2]} zilizopita).`,
    },
    {
      regex: /^(\d+)% soil$/,
      replace: (m) => `udongo ${m[1]}%`,
    },
    {
      regex: /^(\d+) hourly points queued$/,
      replace: (m) => `Vipimo ${m[1]} vya kila saa vinasubiri`,
    },
    {
      regex: /^(low|moderate|high) dearth risk$/i,
      replace: (m) => {
        const level = m[1].toLowerCase();
        const sw = level === "high" ? "Hatari kubwa" : level === "moderate" ? "Hatari ya wastani" : "Hatari ndogo";
        return `${sw} ya uhaba wa malisho`;
      },
    },
    {
      regex: /^([\d.]+)h \/ 12h daylight \((\d+)%\)$/,
      replace: (m) => `saa ${m[1]} / saa 12 za mchana (${m[2]}%)`,
    },
    {
      regex: /^(\d+) hive\(s\) · (\d+) pts$/,
      replace: (m) =>
        `${m[1] === "1" ? "mzinga 1" : `mizinga ${m[1]}`} · vipimo ${m[2]}`,
    },
    {
      regex: /^([\d,]+) hive-hrs\/day$/,
      replace: (m) => `saa ${m[1]} za mizinga/siku`,
    },
    {
      regex: /^Auto-trains daily via cron \((.+)\) · Zero manual upload · Zero fake sensor data$/,
      replace: (m) =>
        `Hujifunza kiotomatiki kila siku (${m[1]}) · Hakuna kupakia kwa mkono · Hakuna data bandia ya vihisi`,
    },
  ],
};
