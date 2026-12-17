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
    "Loading Bee Flight Data...": "Inapakia Data ya Kuruka kwa Nyuki...",
    "Bee Flight": "Kuruka kwa Nyuki",
    "Bee Flight Area": "Eneo la Kuruka kwa Nyuki",
    "Area": "Eneo",
    "Live forage, map, and route planning for your selected apiary":
      "Malisho ya nyuki moja kwa moja, ramani na mipango ya njia kwa shamba lako la nyuki ulilochagua",
    "Refresh Flight Data & Live Weather": "Sasisha Data ya Kuruka na Hali ya Hewa ya Moja kwa Moja",
    "Plan Route": "Panga Njia",
    "BeeFlight Data": "Data ya Kuruka kwa Nyuki",
    "Toggle if nearby farm pesticide spraying is active":
      "Bonyeza iwapo unyunyiziaji wa dawa za kilimo unaendelea mashambani jirani",
    "Spray Hazard: ACTIVE": "Hatari ya Dawa za Kilimo: INAENDELEA",
    "Report Nearby Spray": "Ripoti Unyunyiziaji wa Dawa Jirani",
    "Live Flight Map & Crossings": "Ramani ya Kuruka Moja kwa Moja na Njia za Nyuki",
    "Add Observation & Activity Counter": "Ongeza Uchunguzi na Kihesabu Shughuli",
    "7-Day Flight Forecaster (BFH)": "Utabiri wa Kuruka wa Siku 7 (BFH)",
    "0 active anomalies · All flight, entrance VPM & BFH tools unified":
      "Hakuna hitilafu zinazoendelea · Zana zote za kuruka, mlango wa mzinga (VPM) na BFH zimeunganishwa",
    "Active Apiary": "Shamba la Nyuki Linalofanya Kazi",
    "Live flight efficiency": "Ufanisi wa kuruka moja kwa moja",
    "Live effective radius": "Umbali halisi wa kuruka sasa",
    "0 m (Grounded)": "m 0 (Hawaruki)",
    "Feasible max reach": "Umbali wa juu unaowezekana",
    "Active anomalies": "Hitilafu zinazoendelea",
    "What This Means For You Today": "Maana ya Hali Hii Kwako Leo",
    "Hide Metric Guide": "Ficha Mwongozo wa Vipimo",
    "Explain Metrics Simply": "Eleza Vipimo kwa Urahisi",
    "Recommended Today": "Inayopendekezwa Leo",
    "Avoid Today": "Epuka Leo",
    "For Beekeepers (Save Colonies)": "Kwa Wafugaji wa Nyuki (Okoa Makundi)",
    "For Farmers (Protect Yield)": "Kwa Wakulima (Linda Mavuno)",
    "For Buyers (Verified Proof)": "Kwa Wanunuzi (Uthibitisho Rasmi)",
    "Effective Radius (m)": "Umbali Halisi wa Kuruka (m)",
    "How far your bees can realistically fly right now after wind, heat, rain, and daylight are factored in.":
      "Umbali halisi ambao nyuki wako wanaweza kuruka hivi sasa baada ya kuzingatia upepo, joto, mvua na mwanga wa mchana.",
    "Bees/Min (BPM)": "Nyuki kwa Dakika (BPM)",
    "Workers landing per minute. 55–120 is healthy active foraging; <15 in warm sun means inspect the hive.":
      "Nyuki wafanyakazi wanaotua kwa dakika. 55–120 ni malisho yenye afya; chini ya 15 wakati wa jua kali inaashiria haja ya kukagua mzinga.",
    "Pollen Ratio (PFR %)": "Uwiano wa Chavua (PFR %)",
    "Share of returning bees carrying pollen. 20–45% means active brood; <12% in good weather warns of queenlessness or pollen dearth.":
      "Sehemu ya nyuki wanaorejea wakiwa na chavua. 20–45% huonyesha kizazi kinachokua; chini ya 12% katika hali nzuri ya hewa huonya kukosekana kwa malkia au uhaba wa chavua.",
    "Dry Air Stress (VPD kPa)": "Msongo wa Hewa Kavu (VPD kPa)",
    "Above 2.5 kPa means dry air is drying up flower nectar fast — bees work best in early morning hours.":
      "Zaidi ya 2.5 kPa inaonyesha hewa kavu inakausha mbochi wa maua haraka — nyuki hufanya kazi vyema zaidi saa za asubuhi mapema.",
    "Pressure Drop (Baro Δ3h)": "Kushuka kwa Shinikizo la Angahewa (Baro Δ3h)",
    "A drop of -2 hPa or more signals an approaching storm; bees rush home and get more defensive.":
      "Kushuka kwa -2 hPa au zaidi huashiria dhoruba inayokaribia; nyuki huharakisha kurudi mzingani na huwa wakali zaidi.",
    "Bee Flight Hours (BFH)": "Saa za Kuruka kwa Nyuki (BFH)",
    "Total good working hours available today for bees to pollinate flowers and gather nectar.":
      "Jumla ya saa nzuri za kazi zilizopo leo kwa nyuki kuchavusha maua na kukusanya mbochi.",
    "Live Flight & Field Anomaly Guard": "Mlinzi wa Hitilafu za Kuruka na Shambani Moja kwa Moja",
    "(Daylight · Temp · Wind/Gusts · Rain · VPD/RH · Barometer Δ3h · Topography · Brood Gate · Entrance Logs)":
      "(Mwanga wa Mchana · Halijoto · Upepo/Dhoruba · Mvua · VPD/RH · Shinikizo Δ3h · Mwinuko · Kizazi · Kumbukumbu za Mlangoni)",
    "+ Add Field Observation": "+ Ongeza Uchunguzi wa Shambani",
    "Daylight": "Mwanga wa Mchana",
    "Thermal": "Halijoto",
    "Wind": "Upepo",
    "Rain": "Mvua",
    "VPD/RH": "VPD/RH",
    "Baro/Sky": "Shinikizo/Anga",
    "Colony": "Kundi la Nyuki",
    "Flight Map Overlays:": "Tabaka za Ramani ya Kuruka:",
    "Toggle data and forage layers": "Washa au zima tabaka za data na malisho ya nyuki",
    "Effective area": "Eneo halisi la kuruka",
    "Maximum range": "Umbali wa juu",
    "Flight heatmap": "Ramani ya joto ya kuruka",
    "Forage potential": "Uwezo wa malisho",
    "Field observations": "Uchunguzi wa shambani",
    "My locations": "Maeneo yangu",
    "Live monitoring location": "Eneo la ufuatiliaji wa moja kwa moja",
    "Select an apiary": "Chagua shamba la nyuki",
    "Land type & Flora": "Aina ya ardhi na Mimea",
    "Open Forage Zones & Floral Resources": "Fungua Maeneo ya Malisho na Rasilimali za Maua",
    "Forage Zones": "Maeneo ya Malisho",
    "Choose forage zone / flora": "Chagua eneo la malisho / mimea",
    "No forage zones logged for this apiary yet.":
      "Hakuna maeneo ya malisho yaliyosajiliwa kwa shamba hili la nyuki bado.",
    "Estimated forage share:": "Makadirio ya sehemu ya malisho:",
    "Nominal / Live radius": "Umbali wa kawaida / halisi",
    "Maximum reach": "Umbali wa juu zaidi",
    "Realistic cap: 6,000m": "Kikomo halisi: m 6,000",
    "Monitoring Site": "Eneo la Ufuatiliaji",
    "Active Perimeter": "Mzingo Unaofanya Kazi",
    "GPS LOCKED": "GPS IMEFUNGWA",
    "Forage zone": "Eneo la malisho",
    "Forage Corridor": "Ukanda wa Malisho",
    "Apiary anchor": "Kituo cha shamba la nyuki",
    "Geographical Coordinates:": "Majira ya Kijiografia (GPS):",
    "Ask Ceba AI": "Uliza Ceba AI",
    "Apiary anchor telemetry": "Vipimo vya kituo cha shamba la nyuki",
    "Active bloom corridor": "Ukanda wa maua yanayochanua",
    "Live Microclimate & Weather": "Hali ya Hewa Ndogo na Hali ya Hewa Moja kwa Moja",
    "OPEN-METEO LIVE": "OPEN-METEO MOJA KWA MOJA",
    "ONLINE": "MTANDAONI",
    "OFFLINE": "NJE YA MTANDAO",
    "Live local weather feed is active.": "Mlisho wa hali ya hewa ya eneo lako unafanya kazi.",
    "Live view is anchored to your active apiary coordinates.":
      "Mwonekano wa moja kwa moja umeunganishwa na majira ya GPS ya shamba lako la nyuki.",
    "Use the land type dropdown to compare nearby forage zones.":
      "Tumia orodha ya aina ya ardhi kulinganisha maeneo ya malisho ya karibu.",
    "Foraging flight routing preview for your selected apiary.":
      "Muhtasari wa njia za kuruka za malisho kwa shamba lako la nyuki ulilochagua.",
    "Temp": "Halijoto",
    "Humidity / VPD": "Unyevunyevu / VPD",
    "Wind / Gusts": "Upepo / Vimbunga Vidogo",
    "Rain / Baro Δ3h": "Mvua / Shinikizo Δ3h",
    "Apiculture Radar Guidance": "Mwongozo wa Rada ya Ufugaji Nyuki",
    "Economic Route": "Njia ya Kiuchumi",
    "Economic Route Planner": "Mpangaji wa Njia ya Kiuchumi",
    "Planner": "Mpangaji",
    "Configure starting waypoint and inspect hives in optimal sequence.":
      "Weka mahali pa kuanzia na ukague mizinga kwa mpangilio bora zaidi.",
    "Dispatch / Start Waypoint": "Mahali pa Kuanzia Safari",
    "Select a start point": "Chagua mahali pa kuanzia",
    "Perimeter Flight Optimization": "Uboreshaji wa Njia za Ukaguzi",
    "Route calculations order colonies based on geodesic proximity and elevation contours to minimize walking distance during field inspections.":
      "Hesabu ya njia hupanga makundi ya nyuki kulingana na ukaribu wa kijiografia na mwinuko ili kupunguza umbali wa kutembea wakati wa ukaguzi shambani.",
    "Hives to Visit": "Mizinga ya Kutembelea",
    "All": "Zote",
    "Active": "Inafanya Kazi",
    "Healthy": "Yenye Afya",
    "Weak": "Dhaifu",
    "Critical": "Hatari Kubwa",
    "Warning": "Tahadhari",
    "Optimal": "Bora Zaidi",
    "Constrained": "Imepunguzwa",
    "Restricted": "Imezuiliwa Kiasi",
    "Grounded": "Hawaruki",
    "No hives match this status filter.": "Hakuna mizinga inayolingana na kichujio hiki cha hali.",
    "Calculate Path": "Kokotoa Njia",
    "Start Base": "Kituo cha Kuanzia",
    "Waypoint": "Kituo cha Njia",
    "All Apiaries": "Mashamba Yote ya Nyuki",
    "Overview": "Muhtasari",
    "All Apiaries Overview": "Muhtasari wa Mashamba Yote ya Nyuki",
    "Regional geospatial distribution for registered apiary installations.":
      "Usambazaji wa kijiografia wa mashamba ya nyuki yaliyosajiliwa katika eneo.",
    "Hide Regional Radii": "Ficha Mizingo ya Eneo",
    "Show Regional Radii": "Onyesha Mizingo ya Eneo",
    "Choose a start point first.": "Chagua mahali pa kuanzia kwanza.",
    "Select at least one hive to build a route.": "Chagua angalau mzinga mmoja ili kutengeneza njia.",
    "Flight route preview ready.": "Muhtasari wa njia ya kuruka uko tayari.",
    "No route could be generated for the selected hives.":
      "Hakuna njia iliyoweza kutengenezwa kwa mizinga iliyochaguliwa.",
    "Failed to calculate the route.": "Imeshindwa kukokotoa njia.",
    "Vicens & Bosch (2000) Flight Envelope × Bloom Phenology Sync":
      "Uwiano wa Uwezo wa Kuruka (Vicens & Bosch 2000) × Fenolojia ya Kuchanua Maua",
    "Flight Efficiency (η_T·η_W)": "Ufanisi wa Kuruka (η_T·η_W)",
    "Effective Decay λ_eff": "Umbali wa Ufanisi λ_eff",
    "Cunningham (2016) 63% reach": "Umbali wa 63% (Cunningham 2016)",
    "Overlapping BFH": "Saa za BFH Zinazolingana",
    "Effective Pollination (EPP)": "Kipindi Bora cha Uchavushaji (EPP)",

    // ── 2. FlightActivityToolsPanel.tsx ──────────────────────────────────────
    "Guided Entrance Observation & Activity Counter":
      "Uchunguzi Elekezi wa Mlango wa Mzinga na Kihesabu Shughuli",
    "How to log an accurate observation (Field SOP):":
      "Jinsi ya kurekodi uchunguzi sahihi (Utaratibu wa Shambani):",
    "1. Target Hive": "1. Mzinga Unaolengwa",
    "+ Enter Custom Hive Name...": "+ Andika Jina Lingine la Mzinga...",
    "e.g. Kibwezi KTBH-04": "k.m. Kibwezi KTBH-04",
    "Live Weather Context": "Hali ya Hewa ya Sasa",
    "Auto-Fill Live": "Jaza Moja kwa Moja",
    "Click Auto-Fill Live (temp, wind, RH, rain)":
      "Bonyeza Jaza Moja kwa Moja (halijoto, upepo, RH, mvua)",
    "Count Window": "Muda wa Kuhesabu",
    "Manual Entry (Per Min)": "Kuingiza kwa Mkono (Kwa Dakika)",
    "Returning / min": "Wanaorejea / dak",
    "+1 Returning Bee (No Pollen)": "+1 Nyuki Anayerejea (Bila Chavua)",
    "+1 Returning WITH Pollen Basket": "+1 Anayerejea AKIWA NA Chavua",
    "Pause": "Simamisha",
    "Timer": "Saa ya Muda",
    "Reset": "Weka Upya",
    "Manual ON": "Mkono UMEWASHWA",
    "Type #": "Andika #",
    "Returning Bees / min": "Nyuki Wanaorejea / dak",
    "Pollen Loads / min (≤ returning)": "Mizigo ya Chavua / dak (≤ wanaorejea)",
    "Observed Entrance Behavior": "Tabia Iliyoonekana Mlangoni",
    "Exiting / min (optional swarm check)":
      "Wanaotoka / dak (hiari kwa kukagua kuhama kwa kundi)",
    "Leave blank if not counted": "Acha wazi iwapo hujahesabu",
    "Flight Direction & Est. Distance": "Mwelekeo wa Kuruka na Makadirio ya Umbali",
    "Estimated forage distance in meters": "Makadirio ya umbali wa malisho kwa mita",
    "Target Flora / Bloom Source": "Mimea / Chanzo cha Maua Kinacholengwa",
    "e.g. Acacia, Mango, Sunflower": "k.m. Mgunga, Mwembe, Alizeti",
    "Field notes (e.g. pollen color, shade, nearby farm sprays, ants on stand)...":
      "Maelezo ya shambani (k.m. rangi ya chavua, kivuli, dawa mashambani jirani, siafu kwenye stendi)...",
    "Save Verified Observation": "Hifadhi Uchunguzi Uliothibitishwa",
    "Cannot save — fix unrealistic values first:":
      "Haiwezi kuhifadhi — rekebisha kwanza vipimo visivyo halisi:",
    "Observation passes all physical & biological plausibility checks.":
      "Uchunguzi umefaulu ukaguzi wote wa fizikia na biolojia ya nyuki.",
    "Delete observation": "Futa uchunguzi",
    "7-Day Anomaly-Aware Flight Forecaster (BFH)":
      "Utabiri wa Kuruka wa Siku 7 Unaozingatia Hitilafu (BFH)",
    "Refresh Forecast": "Sasisha Utabiri",
    "Anomaly-Adjusted Bees/Min": "Nyuki/Dakika (Waliorekebishwa na Hitilafu)",
    "Temp (°C)": "Halijoto (°C)",
    "Wind (km/h)": "Upepo (km/h)",
    "Fetching Open-Meteo 7-day hourly microclimate & anomaly forecast...":
      "Inapakia utabiri wa saa wa siku 7 wa Open-Meteo wa hali ya hewa na hitilafu...",
    "Click Refresh Forecast to load 7-day hourly predictions.":
      "Bonyeza Sasisha Utabiri kupakia utabiri wa saa wa siku 7.",
    "Upcoming 7-Day Weather Anomaly Windows Detected":
      "Vipindi vya Hitilafu za Hali ya Hewa vya Siku 7 Zijazo Vimegunduliwa",
    "Sync apiary GPS coordinates first to fetch live weather.":
      "Sawazisha kwanza majira ya GPS ya shamba la nyuki ili kupata hali ya hewa ya moja kwa moja.",
    "Could not fetch Open-Meteo weather right now.":
      "Imeshindwa kupata hali ya hewa ya Open-Meteo kwa sasa.",
    "Fix validation issues before saving.": "Rekebisha makosa ya uthibitishaji kabla ya kuhifadhi.",
    "Observation removed": "Uchunguzi umeondolewa",
    "Could not load Open-Meteo 7-day flight forecast":
      "Imeshindwa kupakia utabiri wa kuruka wa siku 7 kutoka Open-Meteo",
    "Normal Foraging": "Malisho ya Kawaida",
    "Orientation / Play Flight": "Kuruka kwa Kujifunza Mazingira",
    "Bearding / Heat Fanning": "Kujikusanya Mlangoni / Kupepea Joto",
    "Robbing / Fighting": "Wizi wa Asali / Mapigano",
    "Swarm / Absconding Outflow": "Kuhama au Kutoroka kwa Kundi",
    "Crawling / Trembling (Pesticide)": "Kutambaa / Kutetemeka (Sumu ya Dawa)",
    "Dead Bees at Entrance": "Nyuki Waliokufa Mlangoni",
    "Grounded / Inactive": "Wametulia Ndani / Hawaruki",

    // ── 3. lovable_ai/HivePlacementMap.tsx ───────────────────────────────────
    "Precision Hive Placement Map": "Ramani ya Uwekaji Sahihi wa Mizinga",
    "(read-only)": "(kusoma tu)",
    "Map, bloom phenology, bee-flight data, and coverage panels stay synced per saved run version.":
      "Ramani, fenolojia ya kuchanua maua, data ya kuruka kwa nyuki na paneli za ufunikaji husawazishwa kwa kila toleo lililohifadhiwa.",
    "Push exact GPS polygon and hive pads to Pollination Planning, Pollination Calcs, and Precision Builds":
      "Tuma mpaka sahihi wa GPS na vituo vya mizinga kwa Mipango ya Uchavushaji, Vikokotoo na Ujenzi Sahihi",
    "Sync to Planning, Calcs & Precision Build":
      "Sawazisha na Mipango, Vikokotoo na Ujenzi Sahihi",
    "Close": "Funga",
    "Add field corner": "Ongeza kona ya shamba",
    "Drop hive": "Weka mzinga",
    "Pin comment": "Bandika maoni",
    "Frames/hive": "Masega/mzinga",
    "Satellite": "Setilaiti",
    "Street": "Ramani ya Barabara",
    "Attach to harvest run...": "Unganisha na msimu wa mavuno...",
    "current layout": "mpangilio wa sasa",
    "Save layout": "Hifadhi mpangilio",
    "Save as new version": "Hifadhi kama toleo jipya",
    "Export Map PDF": "Hamisha Ramani kama PDF",
    "CEBA AI Forage-Pattern Hive Placement Optimizer":
      "Kiboreshaji cha Ceba AI cha Uwekaji Mizinga Kulingana na Mifumo ya Malisho",
    "Anisotropic wind/odor-plume kernel + submodular cold-spot elimination":
      "Uchambuzi wa mwelekeo wa upepo na harufu ya maua + kuondoa maeneo yasiyochavushwa",
    "Load Makueni Demo Orchard": "Pakia Shamba la Mfano la Makueni",
    "Run CEBA AI Placement": "Endesha Uwekaji wa Ceba AI",
    "Field corners": "Kona za shamba",
    "Field area": "Ukubwa wa shamba",
    "Hives placed": "Mizinga iliyowekwa",
    "Frames / acre": "Masega / ekari",
    "Coverage": "Ufunikaji",
    "Click the map to add field corners, drop hives, or pin comments.":
      "Bofya ramani kuongeza kona za shamba, kuweka mizinga au kubandika maoni.",
    "Copy GPS Plan": "Nakili Mpango wa GPS",
    "Pad": "Kituo",
    "GPS Coordinates": "Majira ya GPS",
    "Hives": "Mizinga",
    "Entrance": "Mlango wa Mzinga",
    "Forage-Pattern Rationale": "Sababu ya Mpangilio wa Malisho",
    "MOA filters": "Vichujio vya MOA",
    "Crop": "Zao",
    "Date from": "Tarehe kuanzia",
    "Date to": "Tarehe hadi",
    "Bloom": "Kuchanua Maua",
    "Flight": "Kuruka",
    "Comments": "Maoni",
    "Map focus": "Mtazamo wa ramani",
    "Coverage panel": "Paneli ya ufunikaji",
    "Radius": "Umbali (Radius)",
    "Bloom records": "Rekodi za kuchanua maua",
    "Flight records": "Rekodi za kuruka kwa nyuki",
    "Bloom panel": "Paneli ya kuchanua maua",
    "No bloom observations match the selected run version, date range, and map focus.":
      "Hakuna uchunguzi wa kuchanua maua unaolingana na toleo, tarehe na eneo la ramani lililochaguliwa.",
    "Bee-flight panel": "Paneli ya kuruka kwa nyuki",
    "No flight logs match the selected run version, date range, and map focus.":
      "Hakuna kumbukumbu za kuruka zinazolingana na toleo, tarehe na eneo la ramani lililochaguliwa.",
    "Your name (optional)": "Jina lako (hiari)",
    "Write your reply...": "Andika jibu lako...",
    "General comment, or click the map with Pin comment mode to anchor it":
      "Maoni ya jumla, au bofya ramani kwa hali ya Bandika maoni ili kuyaweka mahali maalum",
    "Post reply": "Tuma jibu",
    "Post comment": "Tuma maoni",
    "Clear anchor / reply": "Ondoa alama / jibu",
    "No comments yet — be the first to leave one.":
      "Hakuna maoni bado — kuwa wa kwanza kutoa maoni.",
    "Reply": "Jibu",
    "Pick a saved harvest run to attach this layout to":
      "Chagua msimu wa mavuno uliohifadhiwa ili kuunganisha mpangilio huu",
    "Failed to save version": "Imeshindwa kuhifadhi toleo",
    "Failed to save layout": "Imeshindwa kuhifadhi mpangilio",
    "Site layout saved to harvest run": "Mpangilio wa shamba umehifadhiwa kwenye msimu wa mavuno",
    "Map PDF exported": "PDF ya ramani imehamishwa",
    "Failed to export map PDF": "Imeshindwa kuhamisha PDF ya ramani",
    "Open a saved harvest run to comment": "Fungua msimu wa mavuno uliohifadhiwa ili kutoa maoni",
    "Write a comment first": "Andika maoni kwanza",
    "Failed to post comment": "Imeshindwa kutuma maoni",
    "Reply posted": "Jibu limetumwa",
    "Comment posted": "Maoni yametumwa",
    "Draw at least 3 field corners first (or click Load Makueni Demo Orchard).":
      "Chora angalau kona 3 za shamba kwanza (au bofya Pakia Shamba la Mfano la Makueni).",
    "Draw a field polygon (≥3 points) and place at least 1 hive pad first.":
      "Chora mpaka wa shamba (angalau alama 3) na weka angalau kituo 1 cha mzinga kwanza.",
    "Synced AI GPS placement to Pollination Planning, Calcs & Precision Builds.":
      "Mpangilio wa GPS wa AI umesawazishwa na Mipango ya Uchavushaji, Vikokotoo na Ujenzi Sahihi.",
    "Copied GPS pad coordinates & entrance bearings to clipboard":
      "Majira ya GPS ya vituo na mielekeo ya milango yamenakiliwa",
    "Manual GPS hive drop": "Uwekaji wa mzinga kwa mkono kupitia GPS",
    "Almonds": "Lozi (Almonds)",
    "Apples": "Tufaha (Apples)",
    "Blueberries": "Bluberi",
    "Avocado": "Parachichi",
    "Sunflower": "Alizeti",
    "Coffee": "Kahawa",
    "Macadamia": "Makadamia",
    "Mango": "Embe",
    "Sidr": "Mkunazi (Sidr)",

    // ── 4. lovable_ai/ForageZonesPage.tsx ────────────────────────────────────
    "Forage Zones & Floral Resources": "Maeneo ya Malisho na Rasilimali za Maua",
    "Map nectar corridors, floral phenology, and hive flight coverage":
      "Chora kanda za mbochi, fenolojia ya maua na ufunikaji wa kuruka kwa nyuki",
    "Refresh forage zones": "Sasisha maeneo ya malisho",
    "Add Forage Zone": "Ongeza Eneo la Malisho",
    "Record New Forage Zone": "Sajili Eneo Jipya la Malisho",
    "Log flora species, bloom density, and flight radii to predict nectar flow and carrying capacity":
      "Rekodi aina za mimea, wingi wa maua na umbali wa kuruka ili kutabiri mtiririko wa mbochi na uwezo wa malisho",
    "Total Zones": "Jumla ya Maeneo",
    "Active forage zones": "Maeneo ya malisho yanayofanya kazi",
    "Prime / Surplus Flow": "Mtiririko Bora / Ziada",
    "Bloom density ≥ 70%": "Wingi wa maua ≥ 70%",
    "Avg Flight Radius": "Wastani wa Umbali wa Kuruka",
    "Apiaries Covered": "Mashamba ya Nyuki Yaliyofunikwa",
    "Connected apiary yards": "Mashamba ya nyuki yaliyounganishwa",
    "Edit Forage Zone": "Hariri Eneo la Malisho",
    "Log New Forage Zone": "Sajili Eneo Jipya la Malisho",
    "BeeGPT Floral & Forage Intelligence": "Ufahamu wa BeeGPT wa Mimea na Malisho ya Nyuki",
    "Generating botanical advice...": "Inaandaa ushauri wa mimea ya nyuki...",
    "Calculate colony carrying capacity for this zone":
      "Kokotoa idadi ya makundi ya nyuki yanayoweza kulishwa katika eneo hili",
    "Acacia nectar secretion timings & brix index":
      "Nyakati za utoaji mbochi wa migunga na kiwango cha sukari (Brix)",
    "Bee-friendly floral buffer crops to prevent dearth":
      "Mazao ya maua rafiki kwa nyuki ya kuzuia uhaba wa malisho",
    "Assess pesticide drift hazards in surrounding fields":
      "Tathmini hatari ya upeperushaji wa dawa kutoka mashamba ya jirani",
    "Ask BeeGPT about nectar flow, sugar concentrations, or carrying capacity...":
      "Uliza BeeGPT kuhusu mtiririko wa mbochi, kiwango cha sukari au uwezo wa malisho...",
    "Ask AI": "Uliza AI",
    "Field Advice & Calculations": "Ushauri wa Shambani na Hesabu",
    "Insert into Notes": "Weka kwenye Maelezo",
    "Advice copied into notes": "Ushauri umenakiliwa kwenye maelezo",
    "Associated Apiary": "Shamba la Nyuki Husika",
    "-- Select Apiary --": "-- Chagua Shamba la Nyuki --",
    "Zone Identifier / Name *": "Jina / Kitambulisho cha Eneo *",
    "e.g. North Ridge Acacia Belt": "k.m. Ukanda wa Migunga Kaskazini",
    "Flowering Season": "Msimu wa Kuchanua Maua",
    "Current Bloom Peak": "Kilele cha Kuchanua Sasa",
    "Wet Season Flow (Apr - Jun)": "Mtiririko wa Masika (Apr - Jun)",
    "Short Rains Flow (Nov - Dec)": "Mtiririko wa Vuli (Nov - Des)",
    "Dry Season Dearth Forage": "Malisho ya Kiangazi / Uhaba",
    "Year-Round Staggered Bloom": "Kuchanua kwa Mpishano Mwaka Mzima",
    "Flora Species / Dominant Crop *": "Aina ya Mimea / Zao Kuu *",
    "Select preset or type custom": "Chagua mfano au andika yako",
    "e.g. Acacia tortilis (Umbrella Thorn)": "k.m. Mgunga (Acacia tortilis)",
    "Acacia tortilis (Umbrella Thorn)": "Mgunga Mwavuli (Acacia tortilis)",
    "Acacia mellifera (Wait-a-bit)": "Kikwata / Mgunga (Acacia mellifera)",
    "Citrus & Orange Orchards": "Mashamba ya Machungwa na Malimao",
    "Mango Trees (Apple/Kent)": "Miembe (Apple/Kent)",
    "Wild Clover & Meadow Flowers": "Maua ya Mwituni na Nyanda za Malisho",
    "Eucalyptus saligna": "Mkaratusi (Eucalyptus saligna)",
    "Sunflower Belts": "Kanda za Alizeti",
    "Macadamia Nut Trees": "Miti ya Makadamia",
    "Coffee Blossoms": "Maua ya Kahawa",
    "Avocado Groves": "Mashamba ya Miparachichi",
    "Flight Radius (km)": "Umbali wa Kuruka (km)",
    "0.5 km (Core)": "km 0.5 (Msingi)",
    "6.0 km (Max)": "km 6.0 (Juu Zaidi)",
    "Bloom Density Score": "Alama ya Wingi wa Maua",
    "High / Surplus": "Juu / Ziada",
    "Moderate / Active": "Wastani / Inachanua",
    "Low / Dearth Risk": "Chini / Hatari ya Uhaba",
    "Sparse (10%)": "Chache (10%)",
    "Moderate (50%)": "Wastani (50%)",
    "Surplus (100%)": "Ziada (100%)",
    "Center Coordinates (Latitude, Longitude)": "Majira ya Katikati (Latitudo, Longitudo)",
    "Use Device GPS": "Tumia GPS ya Kifaa",
    "Copy Apiary": "Nakili ya Shamba",
    "Latitude (e.g. -2.4251)": "Latitudo (k.m. -2.4251)",
    "Longitude (e.g. 37.9742)": "Longitudo (k.m. 37.9742)",
    "Field Notes & Phenological Observations": "Maelezo ya Shambani na Uchunguzi wa Kuchanua Maua",
    "Note blossom progression, nectar secretion, honey super additions, or nearby pesticide sprays...":
      "Andika maendeleo ya kuchanua maua, utoaji wa mbochi, uongezaji wa sanduku la asali au unyunyiziaji wa dawa jirani...",
    "Cancel": "Ghairi",
    "Update Forage Zone": "Sasisha Eneo la Malisho",
    "Save Forage Zone": "Hifadhi Eneo la Malisho",
    "Your Apiaries & Linked Flora": "Mashamba Yako ya Nyuki na Mimea Iliyounganishwa",
    "(Click an apiary to filter or add/control its forage zones)":
      "(Bofya shamba la nyuki kuchuja au kuongeza/kusimamia maeneo yake ya malisho)",
    "Show All Apiaries": "Onyesha Mashamba Yote ya Nyuki",
    "Search by zone name, flora species, or notes...":
      "Tafuta kwa jina la eneo, aina ya mimea au maelezo...",
    "Flora:": "Mimea:",
    "All Flora": "Mimea Yote",
    "Density:": "Wingi:",
    "High (≥70%)": "Juu (≥70%)",
    "Medium (40-69%)": "Wastani (40-69%)",
    "Low (<40%)": "Chini (<40%)",
    "Season:": "Msimu:",
    "All Seasons": "Misimu Yote",
    "No matching forage zones found": "Hakuna maeneo ya malisho yanayolingana yaliyopatikana",
    "No forage zones registered yet": "Hakuna maeneo ya malisho yaliyosajiliwa bado",
    "Map floral resources around your apiaries to calculate flight ranges, predict nectar influx, and schedule super placement.":
      "Chora rasilimali za maua karibu na mashamba yako ya nyuki ili kukokotoa umbali wa kuruka, kutabiri mtiririko wa mbochi na kupanga uwekaji wa sanduku la asali.",
    "Add First Forage Zone": "Ongeza Eneo la Kwanza la Malisho",
    "Download PDF report": "Pakua ripoti ya PDF",
    "Edit forage zone": "Hariri eneo la malisho",
    "Delete forage zone": "Futa eneo la malisho",
    "Floral Abundance Meter": "Kipimo cha Wingi wa Maua",
    "Copy": "Nakili",
    "Map": "Ramani",
    "Delete Forage Zone?": "Futa Eneo la Malisho?",
    "Confirm Delete": "Thibitisha Kufuta",
    "Please enter a question or select a prompt for BeeGPT":
      "Tafadhali andika swali au chagua pendekezo kwa BeeGPT",
    "AI service notice": "Taarifa ya huduma ya AI",
    "Check network connection": "Kagua muunganisho wa mtandao",
    "Please enter a zone name": "Tafadhali andika jina la eneo",
    "Please specify the flora species": "Tafadhali taja aina ya mimea",
    "Forage zone updated successfully": "Eneo la malisho limesasishwa vyema",
    "Forage zone created successfully": "Eneo la malisho limeongezwa vyema",
    "Forage zone deleted": "Eneo la malisho limefutwa",
    "Geolocation is not supported by your browser":
      "Kivinjari chako hakitumii huduma ya GPS",
    "Fetching GPS coordinates...": "Inatafuta majira ya GPS...",
    "GPS coordinates locked & synced to your apiary":
      "Majira ya GPS yamefungwa na kusawazishwa na shamba lako la nyuki",
    "Failed to acquire GPS position": "Imeshindwa kupata eneo la GPS",
    "Apiary coordinates copied to zone": "Majira ya shamba la nyuki yamenakiliwa kwenye eneo",
    "Selected apiary has no recorded coordinates":
      "Shamba la nyuki ulilochagua halina majira ya GPS yaliyohifadhiwa",
    "Coordinates copied": "Majira ya GPS yamenakiliwa",
    "Unnamed Apiary": "Shamba la Nyuki Lisilo na Jina",
    "Primary Apiary": "Shamba Kuu la Nyuki",

    // ── 5. lovable_ai/BloomPhenology.tsx ─────────────────────────────────────
    "Bloom Phenology & Pollination Synchrony":
      "Fenolojia ya Kuchanua Maua na Uwiano wa Uchavushaji",
    "BBCH · GDD · EPP · BFH": "BBCH · GDD · EPP · BFH",
    "Peer-reviewed thermal-time bloom models (Delaplane & Mayer 2000 · Klein et al. 2007 · Meier BBCH · Williams EPP)":
      "Mifumo ya kisayansi ya muda wa joto na kuchanua maua (Delaplane & Mayer 2000 · Klein et al. 2007 · Meier BBCH · Williams EPP)",
    "Sync GPS": "Sawazisha GPS",
    "Export Report (.md)": "Hamisha Ripoti (.md)",
    "Live Bloom Sync Active:": "Usawazishaji wa Kuchanua Maua Moja kwa Moja:",
    "Pollination Planner": "Mpangaji wa Uchavushaji",
    "Drill-Down Grid": "Jedwali la Kina",
    "Pollination Calcs": "Vikokotoo vya Uchavushaji",
    "Crop Species (12 Peer-Reviewed)": "Aina ya Zao (Mazao 12 ya Kisayansi)",
    "Orchard / Field Acreage": "Ukubwa wa Shamba / Bustani (Ekari)",
    "Colony Strength (Frames/Hive)": "Nguvu ya Kundi (Masega/Mzinga)",
    "8 Frames (Standard Min.)": "Masega 8 (Kiwango cha Chini)",
    "10 Frames (Strong Single)": "Masega 10 (Sanduku Moja Imara)",
    "16 Frames (BeeYield Double — +30% Force)":
      "Masega 16 (Sanduku Mbili za BeeYield — +30% Nguvu)",
    "Region & Coordinates": "Eneo na Majira ya GPS",
    "Lat": "Lat",
    "Lng": "Lng",
    "BBCH Universal Phenological Stage (Meier 2001)":
      "Hatua ya Kimataifa ya Fenolojia ya BBCH (Meier 2001)",
    "Select observed orchard stage to compute exact GDD countdown, EPP synchrony & spray lockout.":
      "Chagua hatua iliyoonekana shambani ili kukokotoa siku za GDD, uwiano wa EPP na marufuku ya kunyunyizia dawa.",
    "MOVE-IN": "INGIZA MIZINGA",
    "ACTIVE NOW": "INAENDELEA SASA",
    "EPP × Foraging Synchrony": "Uwiano wa EPP × Malisho ya Nyuki",
    "Weather-Adjusted Stocking": "Idadi ya Mizinga Kulingana na Hali ya Hewa",
    "Thermal Rate (GDD/Day)": "Kiwango cha Joto (GDD/Siku)",
    "7-Day Thermal Time (GDD) & Bee-Foraging Hours (BFH)":
      "Muda wa Joto wa Siku 7 (GDD) na Saa za Malisho ya Nyuki (BFH)",
    "Bee-Foraging Hours (h)": "Saa za Malisho ya Nyuki (saa)",
    "Daily GDD": "GDD ya Kila Siku",
    "Date": "Tarehe",
    "GDD": "GDD",
    "BFH / Status": "BFH / Hali",
    "Floral Biology & Pollination Mechanics":
      "Biolojia ya Maua na Utaratibu wa Uchavushaji",
    "Nectar & Pollen Profile:": "Wasifu wa Mbochi na Chavua:",
    "Visits Required:": "Ziara za Nyuki Zinazohitajika:",
    "Peak Foraging Window:": "Muda Bora wa Malisho:",
    "Pollenizer Layout (UC ANR / FAO):": "Mpangilio wa Miti ya Chavua (UC ANR / FAO):",
    "Pallet Spacing (Delaplane & Mayer):": "Umbali kati ya Vituo vya Mizinga (Delaplane & Mayer):",
    "East Africa / Seasonal Window:": "Msimu wa Afrika Mashariki:",
    "Synchronous Protogynous Dichogamy (Type A × Type B)":
      "Kuchanua kwa Mpishano wa Jinsia (Aina A × Aina B)",
    "Optimal Temp:": "Halijoto Bora:",
    "Peer-Reviewed Sources": "Vyanzo vya Kisayansi Vilivyohakikiwa",
    "Garibaldi (2013/2016) · Cunningham (2016) · Klein (2007)":
      "Garibaldi (2013/2016) · Cunningham (2016) · Klein (2007)",
    "Yield-Achievement, Spatial Decay & Competitive Bloom Simulator":
      "Kiigaji cha Mavuno, Umbali wa Uchavushaji na Ushindani wa Maua",
    "Competing Flora / Weeds": "Mimea / Magugu Yanayoshindana",
    "Low (Mowed / Weed-Free)": "Chini (Imefyekwa / Hakuna Magugu)",
    "Moderate (Border Flora)": "Wastani (Mimea ya Mpakani)",
    "High (Citrus / Wildflowers Nearby)": "Juu (Machungwa / Maua ya Mwituni Jirani)",
    "Pollination Saturation": "Kiwango cha Uchavushaji",
    "Predicted Yield Lift": "Ongezeko la Mavuno Linalotabiriwa",
    "Est. Revenue Lift": "Makadirio ya Ongezeko la Mapato",
    "Surplus Honey / Drops": "Ziada ya Asali / Vituo",
    "Spatial Coverage:": "Ufunikaji wa Eneo:",
    "Foraging Fidelity & Competition:": "Uaminifu wa Malisho na Ushindani:",
    "UC ANR · FAO · ICIPE Standards": "Viwango vya UC ANR · FAO · ICIPE",
    "Pollination Contract & Field Audit": "Mkataba wa Uchavushaji na Ukaguzi wa Shambani",
    "Log Field Bloom Observation & Run CEBA AI Phenology Briefing":
      "Rekodi Uchunguzi wa Kuchanua Maua na Endesha Muhtasari wa Ceba AI",
    "Records link directly to your saved pollination runs and export cleanly to CSV.":
      "Rekodi huunganishwa moja kwa moja na misimu yako ya uchavushaji na huhamishwa kwa CSV.",
    "Run CEBA AI Briefing": "Endesha Muhtasari wa Ceba AI",
    "Save Observation": "Hifadhi Uchunguzi",
    "Region / Apiary": "Eneo / Shamba la Nyuki",
    "Observed On": "Tarehe ya Uchunguzi",
    "Bloom Start": "Mwanzo wa Kuchanua",
    "Peak Bloom": "Kilele cha Kuchanua",
    "Bloom End": "Mwisho wa Kuchanua",
    "Linked Pollination Run (Optional)": "Msimu wa Uchavushaji Uliounganishwa (Hiari)",
    "Standalone observation": "Uchunguzi unaojitegemea",
    "Zone / Block Label": "Jina la Eneo / Kitalu",
    "e.g., Block B — Hass/Fuerte Row 4": "k.m., Kitalu B — Mstari wa 4 wa Hass/Fuerte",
    "Field Notes": "Maelezo ya Shambani",
    "Competing weeds, morning bee count, spray cutoff...":
      "Magugu yanayoshindana, hesabu ya nyuki asubuhi, mwisho wa kunyunyizia dawa...",
    "Run Version": "Toleo la Msimu",
    "Current version": "Toleo la sasa",
    "Live Open-Meteo 7-Day Forecast": "Utabiri wa Moja kwa Moja wa Siku 7 wa Open-Meteo",
    "Regional Baseline (Offline)": "Kiwango cha Kawaida cha Eneo (Nje ya Mtandao)",
    "Geolocation not supported by this browser": "Kivinjari hiki hakitumii GPS",
    "Syncing GPS coordinates for live GDD & foraging forecast...":
      "Inasawazisha GPS kwa utabiri wa GDD na malisho ya nyuki...",
    "GPS sync failed": "Usawazishaji wa GPS umeshindwa",
    "AI request failed. Please try again.": "Ombi la AI limeshindwa. Tafadhali jaribu tena.",
    "AI generation failed. Please try again.": "Uundaji wa AI umeshindwa. Tafadhali jaribu tena.",
    "Save failed": "Kuhifadhi kumeshindwa",
    "Scientific bloom observation saved & synced to Pollination + Ceba AI":
      "Uchunguzi wa kisayansi wa kuchanua maua umehifadhiwa na kusawazishwa na Uchavushaji + Ceba AI",
    "Scientific Phenology Report (.md) exported": "Ripoti ya Kisayansi ya Fenolojia (.md) imehamishwa",
    "Bloom CSV exported": "Faili ya CSV ya kuchanua maua imehamishwa",
    // BBCH stage names & contract checklist
    "Inflorescence / Bud Swell": "Kuvimba kwa Vichipukizi vya Maua",
    "Visible Flower Buds (Tight Cluster)": "Vichipukizi vya Maua Vinaonekana",
    "First Petals Visible (Popcorn / Pink)": "Petali za Kwanza Zinaonekana",
    "First Flowers Open (Initial Anthesis)": "Maua ya Kwanza Yamefunguka",
    "Beginning of Flowering (Move-In Trigger)": "Mwanzo wa Kuchanua (Muda wa Kuingiza Mizinga)",
    "Full Flowering (Peak Bloom)": "Kuchanua Kamili (Kilele cha Maua)",
    "Flowering Fading (Majority Petals Fallen)": "Maua Yanafifia (Petali Nyingi Zimeanguka)",
    "End of Flowering / Fruit Set": "Mwisho wa Kuchanua / Kutunga Matunda",
    "Beekeeper": "Mfugaji wa Nyuki",
    "Farmer / Grower": "Mkulima",
    "Joint": "Pamoja",
    "Apiarist": "Mtaalamu wa Nyuki",
    "Colony Strength Audit (UC ANR / Delaplane & Mayer)":
      "Ukaguzi wa Nguvu ya Kundi (UC ANR / Delaplane & Mayer)",
    "48–72h Pre-Placement Spray Cutoff & Active Bloom Lock":
      "Kusitisha Dawa Saa 48–72 Kabla ya Kuweka Mizinga na Wakati wa Maua",
    "Competitive Understory Weed Mowing Before Move-In":
      "Kufyeka Magugu Yanayoshindana Kabla ya Kuingiza Mizinga",
    "Interior Pallet Distribution (4–8 Hives / Drop)":
      "Usambazaji wa Vituo Ndani ya Shamba (Mizinga 4–8 kwa Kituo)",
    "Canopy Shade & Clean Water Troughs (East Africa Drylands)":
      "Kivuli cha Miti na Vyombo vya Maji Safi (Maeneo Makavu ya Afrika Mashariki)",
    "Mid-Bloom Pollen Trap & Visitation Verification":
      "Ukaguzi wa Mtego wa Chavua na Ziara za Nyuki Katikati ya Msimu",

    // ── 6. lovable_ai/BeeFlightTracker.tsx ───────────────────────────────────
    "Bee Flight & Activity Tracker": "Kifuatiliaji cha Kuruka na Shughuli za Nyuki",
    "Realistic entrance counter, Pollen Foraging Ratio & live anomaly checks (synced to Flight Map)":
      "Kihesabu halisi cha mlangoni, Uwiano wa Chavua na ukaguzi wa hitilafu moja kwa moja (imesawazishwa na Ramani ya Kuruka)",
    "Close Form": "Funga Fomu",
    "Add Observation": "Ongeza Uchunguzi",
    "Observations": "Uchunguzi",
    "Avg Returning": "Wastani wa Wanaorejea",
    "bees/min": "nyuki/dak",
    "Avg Pollen Ratio": "Wastani wa Uwiano wa Chavua",
    "Flagged Anomalies": "Hitilafu Zilizotambuliwa",
    "Log Scientifically Validated Entrance Observation":
      "Rekodi Uchunguzi wa Mlango wa Mzinga Uliothibitishwa Kisayansi",
    "Start Timer": "Anza Saa",
    "Using Manual Numbers": "Inatumia Namba za Mkono",
    "Enter Numbers Manually": "Ingiza Namba kwa Mkono",
    "Target Hive": "Mzinga Unaolengwa",
    "+ Custom hive name...": "+ Jina lingine la mzinga...",
    "Live Weather": "Hali ya Hewa Sasa",
    "Auto-Fill": "Jaza Kiotomatiki",
    "Click Auto-Fill for Open-Meteo": "Bonyeza Jaza Kiotomatiki kutoka Open-Meteo",
    "Exiting / min (optional)": "Wanaotoka / dak (hiari)",
    "For swarm outflow check": "Kwa kukagua kutoka kwa kundi linalohama",
    "Forage Bearing & Distance (m)": "Mwelekeo wa Malisho na Umbali (m)",
    "Primary Flora / Crop": "Mimea / Zao Kuu",
    "Hive Latitude": "Latitudo ya Mzinga",
    "Hive Longitude": "Longitudo ya Mzinga",
    "Use Device GPS + Weather": "Tumia GPS ya Kifaa + Hali ya Hewa",
    "Notes (pollen color, shade, ants, nearby spraying)...":
      "Maelezo (rangi ya chavua, kivuli, siafu, unyunyiziaji wa dawa jirani)...",
    "Fix unrealistic entries before saving:":
      "Rekebisha vipimo visivyo halisi kabla ya kuhifadhi:",
    "Plausible observation · No biosecurity or weather-mismatch anomalies detected.":
      "Uchunguzi ni sahihi · Hakuna hitilafu za usalama wa kibaolojia au hali ya hewa zilizogunduliwa.",
    "Saving...": "Inahifadhi...",
    "Flight Activity & Pollen Return Trend":
      "Mwenendo wa Shughuli za Kuruka na Urejeaji wa Chavua",
    "Returning Bees/Min": "Nyuki Wanaorejea/Dak",
    "Pollen Loads/Min": "Mizigo ya Chavua/Dak",
    "No flight observations logged yet": "Hakuna uchunguzi wa kuruka uliorekodiwa bado",
    "Enter or GPS-lock apiary coordinates first to load real weather.":
      "Ingiza au funga majira ya GPS ya shamba la nyuki kwanza ili kupata hali halisi ya hewa.",
    "Could not fetch Open-Meteo live weather.":
      "Imeshindwa kupata hali ya hewa ya moja kwa moja kutoka Open-Meteo.",
    "Browser geolocation is unavailable on this device.":
      "Huduma ya GPS ya kivinjari haipatikani kwenye kifaa hiki.",
    "Location permission denied — enter coordinates manually.":
      "Ruhusa ya eneo imekataliwa — ingiza majira ya GPS kwa mkono.",

    // ── 7. OrchardDashboardView.tsx ──────────────────────────────────────────
    "No Apiary Selected": "Hakuna Shamba la Nyuki Lililochaguliwa",
    "Select an apiary to view data.": "Chagua shamba la nyuki ili kuona data.",
    "Total Hives": "Jumla ya Mizinga",
    "Strength": "Nguvu ya Makundi",
    "Avg Weight": "Wastani wa Uzito",
    "Orchard Sector": "Sekta ya Bustani ya Matunda",
    "Fair": "Wastani",
    "Alert": "Tahadhari",
    "Live": "Moja kwa Moja",
    "Foraging Activity": "Shughuli za Malisho ya Nyuki",
    "Today": "Leo",
    "Waiting for live sensor stream...": "Inasubiri mtiririko wa data kutoka kwa vihisi...",
    "Activity": "Shughuli",
    "Foraging": "Malisho",
    "Schedule Inspection": "Panga Ukaguzi",
    "Check colony health": "Kagua afya ya kundi la nyuki",
    "Log Harvest": "Rekodi Mavuno",
    "Record production metrics": "Rekodi vipimo vya uzalishaji",
    "Filtering by apiary...": "Inachuja kulingana na shamba la nyuki...",

    // ── 8. BiologicalIntelligenceSection.tsx ─────────────────────────────────
    "Biological Intelligence": "Ufahamu wa Kibaolojia",
    "Biological signals": "Ishara za kibaolojia",
    "Sound, temperature and activity read straight from inside the colony.":
      "Sauti, halijoto na shughuli zinazosomwa moja kwa moja kutoka ndani ya kundi la nyuki.",
    "Environmental & satellite data": "Data ya mazingira na setilaiti",
    "Weather, bloom timing and land cover around every apiary and field.":
      "Hali ya hewa, muda wa kuchanua maua na uoto wa ardhi karibu na kila shamba la nyuki na shamba la mazao.",
    "AI": "AI",
    "Models that connect the signals and learn what normal looks like.":
      "Mifumo inayounganisha ishara na kujifunza jinsi hali ya kawaida inavyoonekana.",
    "Understand": "Elewa",
    "what is happening now": "kinachoendelea sasa",
    "Predict": "Tabiri",
    "what comes next": "kinachofuata",
    "Act earlier": "Chukua hatua mapema",
    "before losses show": "kabla hasara haijatokea",
    "Where we started": "Tulipoanzia",
    "Helping beekeepers understand their colonies before problems become visible.":
      "Kuwasaidia wafugaji wa nyuki kuelewa makundi yao kabla matatizo hayajaonekana kwa macho.",
    "Why it matters": "Kwa nini ni muhimu",
    "Strong colonies drive effective pollination, and pollination underpins agriculture and food production.":
      "Makundi imara ya nyuki huleta uchavushaji bora, na uchavushaji ndio msingi wa kilimo na uzalishaji wa chakula.",
    "What we do today": "Tunachofanya leo",
    "Monitoring bee health and measuring pollination performance in the crops we serve.":
      "Kufuatilia afya ya nyuki na kupima ufanisi wa uchavushaji katika mazao tunayohudumia.",
    "Understanding biology before the outcome is visible.":
      "Kuelewa biolojia kabla matokeo hayajaonekana.",
    "BeeYield combines biological signals from inside the hive with environmental and satellite data, then applies AI to understand what is happening across a pollination system, predict what comes next, and help farmers and beekeepers act earlier.":
      "BeeYield inaunganisha ishara za kibaolojia kutoka ndani ya mzinga na data ya mazingira na setilaiti, kisha kutumia AI kuelewa kinachoendelea katika mfumo wa uchavushaji, kutabiri kinachofuata, na kuwasaidia wakulima na wafugaji wa nyuki kuchukua hatua mapema.",
    "What it gives you": "Unachopata",
    "The future of resilient agriculture starts with":
      "Mustakabali wa kilimo himilivu unaanza na",
    "healthier bees.": "nyuki wenye afya bora.",
    "BeeYield grew out of the real challenges beekeepers face every day, from protecting colony health to knowing what is actually happening inside the hive.":
      "BeeYield ilizaliwa kutokana na changamoto halisi wanazokumbana nazo wafugaji wa nyuki kila siku — kuanzia kulinda afya ya makundi hadi kujua kinachoendelea ndani ya mzinga.",
    "We build smart, accessible technology that pairs biological signals, environmental data and AI with easy-to-use digital tools, turning complex data into clear, actionable insight. That means risks are spotted before they become visible, and decisions are better informed.":
      "Tunatengeneza teknolojia janja na rahisi kufikiwa inayounganisha ishara za kibaolojia, data ya mazingira na AI na zana rahisi za kidijitali, na kubadilisha data ngumu kuwa maarifa wazi ya kutekeleza. Hii inamaanisha hatari hugunduliwa mapema na maamuzi hufanywa kwa uhakika zaidi.",
    "In-hive sensing in partnership with": "Vihisi vya ndani ya mzinga kwa ushirikiano na",
    "This is BeeYield: starting with bees, advancing Biological Intelligence, and building a more resilient future for agriculture.":
      "Hii ndiyo BeeYield: tunaanza na nyuki, tunaendeleza Ufahamu wa Kibaolojia, na tunajenga mustakabali imara zaidi wa kilimo.",

    // ── 9. UserHourlyDataHub.tsx ─────────────────────────────────────────────
    "Good Flight": "Kuruka Kuzuri",
    "Fair Flight": "Kuruka kwa Wastani",
    "Bees Inside": "Nyuki Ndani ya Mzinga",
    "Night Rest": "Mapumziko ya Usiku",
    "Your Hourly Hive Data Points & Forage Map":
      "Data Yako ya Kila Saa ya Mizinga na Ramani ya Malisho",
    "No IoT sensor data faked": "Hakuna data bandia ya vihisi vya IoT",
    "Select hive for hourly data points": "Chagua mzinga kwa data ya kila saa",
    "Export CSV": "Hamisha CSV",
    "Best Bee Flight Window": "Muda Bora wa Kuruka kwa Nyuki",
    "No full optimal window today": "Hakuna muda kamili bora wa kuruka leo",
    "Bee-Safe Spray Window": "Muda Salama kwa Nyuki wa Kunyunyizia Dawa",
    "Check wind & rain before spraying": "Kagua upepo na mvua kabla ya kunyunyizia dawa",
    "Avoid spraying while bees are flying": "Epuka kunyunyizia dawa wakati nyuki wanaruka",
    "Weather Watch": "Uangalizi wa Hali ya Hewa",
    "No heavy rain expected": "Hakuna mvua kubwa inayotarajiwa",
    "Smooth daytime flying": "Kuruka kwa utulivu mchana",
    "Your Daily Data Points Total": "Jumla ya Vipimo Vyako vya Leo",
    "Hourly Data (24h)": "Data ya Kila Saa (Saa 24)",
    "GPS Crop, Forage & Heatmap": "Mazao ya GPS, Malisho na Ramani ya Joto",
    "24-Hour Bee Flight Heatmap": "Ramani ya Joto ya Kuruka kwa Nyuki ya Saa 24",
    "Good": "Nzuri",
    "Stay Inside": "Baki Ndani",
    "Night": "Usiku",
    "Per Data Point": "Kwa Kila Kipimo",
    "Cards": "Kadi",
    "Table": "Jedwali",
    "All Data Points (40)": "Vipimo Vyote (40)",
    "Flight, Weather & Sun": "Kuruka, Hali ya Hewa na Jua",
    "Wind, Pressure & Clouds": "Upepo, Shinikizo na Mawingu",
    "Soil (All 9 Depths)": "Udongo (Vina Vyote 9)",
    "Air Quality (7)": "Ubora wa Hewa (7)",
    "Satellite & GPS Forage": "Setilaiti na Malisho ya GPS",
    "Data Point (Every Hour)": "Kipimo (Kila Saa)",
    "Bee Flight Status": "Hali ya Kuruka kwa Nyuki",
    "live model": "mfumo hai",
    "Flight Efficiency": "Ufanisi wa Kuruka",
    "Effective Forage Radius": "Umbali Halisi wa Malisho",
    "Temperature (2m)": "Halijoto (m 2)",
    "Feels Like": "Inavyohisika",
    "Dew Point (2m)": "Kiwango cha Umande (m 2)",
    "Relative Humidity": "Unyevunyevu wa Hewa",
    "VPD (Nectar Drying)": "VPD (Kukauka kwa Mbochi)",
    "Total Precipitation": "Jumla ya Mvua",
    "Rain / Showers": "Mvua / Manyunyu",
    "Rain Probability": "Uwezekano wa Mvua",
    "Sunlight (Solar GHI)": "Mwanga wa Jua (Solar GHI)",
    "UV Index": "Kiwango cha UV",
    "ET₀ Evapotranspiration": "Mvukizo wa Mimea (ET₀)",
    "Wind Speed (10m)": "Kasi ya Upepo (m 10)",
    "Wind Gusts (10m)": "Dhoruba Ndogo za Upepo (m 10)",
    "Canopy Wind (80m)": "Upepo wa Juu ya Miti (m 80)",
    "Wind Direction": "Mwelekeo wa Upepo",
    "Sea-Level Pressure": "Shinikizo la Usawa wa Bahari",
    "Surface Pressure": "Shinikizo la Uso wa Ardhi",
    "Cloud Cover (Total)": "Mawingu (Jumla)",
    "Clouds (Low / Mid / High)": "Mawingu (Chini / Kati / Juu)",
    "Visibility": "Umbali wa Kuona",
    "Soil Temp (0 cm)": "Halijoto ya Udongo (sm 0)",
    "Soil Temp (6 cm)": "Halijoto ya Udongo (sm 6)",
    "Soil Temp (18 cm)": "Halijoto ya Udongo (sm 18)",
    "Soil Temp (54 cm)": "Halijoto ya Udongo (sm 54)",
    "Soil Moisture (0–1 cm)": "Unyevu wa Udongo (sm 0–1)",
    "Soil Moisture (1–3 cm)": "Unyevu wa Udongo (sm 1–3)",
    "Soil Moisture (3–9 cm)": "Unyevu wa Udongo (sm 3–9)",
    "Soil Moisture (9–27 cm)": "Unyevu wa Udongo (sm 9–27)",
    "Soil Moisture (27–81 cm)": "Unyevu wa Udongo (sm 27–81)",
    "Air Quality (US AQI)": "Ubora wa Hewa (US AQI)",
    "PM2.5 / PM10": "Chembechembe PM2.5 / PM10",
    "Ozone (O₃) / NO₂": "Ozoni (O₃) / NO₂",
    "CO / SO₂": "CO / SO₂",
    "Exact Hive GPS": "GPS Sahihi ya Mzinga",
    "Cropland / Woodland": "Mashamba / Misitu",
    "Mapped Forage Zones": "Maeneo ya Malisho Yaliyochorwa",
    "Sentinel-2 NDVI (250m)": "Sentinel-2 NDVI (m 250)",
    "Sentinel-2 NDVI (1.5km)": "Sentinel-2 NDVI (km 1.5)",
    "14-Day NDVI Trend": "Mwenendo wa NDVI wa Siku 14",
    "Canopy Moisture (NDMI)": "Unyevu wa Majani (NDMI)",
    "EVI / Surface Water NDWI": "EVI / Maji ya Juu NDWI",
    "Bloom Index / Cloud %": "Kielelezo cha Maua / Mawingu %",
    "Live Measurements / Hr": "Vipimo Hai / Saa",
    "Showing all live non-sensor hourly data points from MET Norway (Yr.no) + Open-Meteo (weather, sunlight, wind, pressure, 9 soil depths, and air quality). Hardware-only IoT sensor points (internal hive temp/humidity/light, weight, entrance traffic, acoustics, mechanical sprayer airflow) stay excluded until physical sensors are connected.":
      "Inaonyesha data zote hai za kila saa zisizo za vihisi kutoka MET Norway (Yr.no) + Open-Meteo (hali ya hewa, jua, upepo, shinikizo, vina 9 vya udongo na ubora wa hewa). Data za vihisi vya IoT (halijoto/unyevunyevu/mwanga ndani ya mzinga, uzito, harakati mlangoni, sauti) haziwekwi hadi vihisi halisi viunganishwe.",
    "Temp / Dew / Humidity": "Halijoto / Umande / Unyevunyevu",
    "Wind 10m / 80m / Gusts": "Upepo m10 / m80 / Dhoruba Ndogo",
    "Pressure / VPD / ET₀": "Shinikizo / VPD / ET₀",
    "Soil (6cm / Moisture) · AQI": "Udongo (sm 6 / Unyevu) · AQI",
    "No hours match this filter today.": "Hakuna saa zinazolingana na kichujio hiki leo.",
    "Hour": "Saa",
    "Bee Advice": "Ushauri wa Nyuki",
    "Temp / Dew": "Halijoto / Umande",
    "Wind / 80m": "Upepo / m 80",
    "Pressure": "Shinikizo",
    "Rain / ET₀": "Mvua / ET₀",
    "Soil (6cm / Moist)": "Udongo (sm 6 / Unyevu)",
    "Exact GPS Foraging Radius Map (250 m & 1.5 km)":
      "Ramani Sahihi ya GPS ya Umbali wa Malisho (m 250 & km 1.5)",
    "Copernicus Sentinel-2 (10 m Satellite)": "Setilaiti ya Copernicus Sentinel-2 (m 10)",
    "Live Pass": "Mlisho Hai",
    "Awaiting CDSE Key": "Inasubiri Ufunguo wa CDSE",
    "NDVI (250m)": "NDVI (m 250)",
    "NDVI (1.5km)": "NDVI (km 1.5)",
    "Moisture NDMI": "Unyevu NDMI",
    "EVI Canopy": "Uoto wa Majani EVI",
    "Water NDWI": "Maji NDWI",
    "14d ΔNDVI": "ΔNDVI Siku 14",
    "Zero fake NDVI numbers: add CDSE_CLIENT_ID & CDSE_CLIENT_SECRET in Vercel to activate live 10 m Sentinel-2 passes.":
      "Hakuna namba bandia za NDVI: weka CDSE_CLIENT_ID na CDSE_CLIENT_SECRET kwenye Vercel ili kuwasha picha hai za m 10 za Sentinel-2.",
    "Live 3×3 Spatial Microclimate Heatmap (~1.3 km grid)":
      "Ramani Hai ya Joto ya Hali ya Hewa Ndogo 3×3 (gridi ya ~km 1.3)",
    "Temp · Soil Moist · Elev": "Halijoto · Unyevu Udongo · Mwinuko",
    "Mapped Surrounding Crops, Trees & Water": "Mazao, Miti na Maji Yaliyochorwa Karibu",
    "No mapped OpenStreetMap crop/woodland polygons within 1.5 km of these coordinates yet. Exact GPS soil, solar, and weather telemetry remain active.":
      "Hakuna mipaka ya mazao au misitu ya OpenStreetMap ndani ya km 1.5 ya majira haya bado. Vipimo sahihi vya GPS vya udongo, jua na hali ya hewa vinaendelea kufanya kazi.",
    "CEBA AI Automatic Hourly Training Active":
      "Mafunzo ya Kiotomatiki ya Kila Saa ya Ceba AI Yanafanya Kazi",
    "Every hourly weather, soil, air-quality, and landscape data point for your hives is stored in your daily reports, sent to your Notification Center, and queued to train CEBA AI automatically.":
      "Kila kipimo cha kila saa cha hali ya hewa, udongo, ubora wa hewa na mazingira kwa mizinga yako huhifadhiwa kwenye ripoti zako za kila siku, kutumwa kwenye Kituo cha Arifa na kuwekwa kwenye foleni ya kufundisha Ceba AI kiotomatiki.",
    "Syncing...": "Inasawazisha...",
    "Copied": "Imenakiliwa",
    "Share Summary": "Shiriki Muhtasari",
    "Daily Bee Flight Window": "Muda wa Kila Siku wa Kuruka kwa Nyuki",
    "Temp & GDD": "Halijoto na GDD",
    "Rain & Wind": "Mvua na Upepo",
    "Soil & ET₀": "Udongo na ET₀",
    "Hives & Points": "Mizinga na Vipimo",
    "Your daily reports will appear here automatically as hourly data points sync.":
      "Ripoti zako za kila siku zitaonekana hapa kiotomatiki kadri data za kila saa zinavyosawazishwa.",

    // ── 10. CebaTrainingReportsPanel.tsx ─────────────────────────────────────
    "CEBA AI Training Proof & Audit Reports":
      "Uthibitisho wa Mafunzo na Ripoti za Ukaguzi za Ceba AI",
    "Trained & Active": "Imefundishwa na Inafanya Kazi",
    "Ready": "Tayari",
    "Authorized: Sole Admin": "Ruhusa: Msimamizi Mkuu Pekee",
    "Training CEBA AI...": "Inafundisha Ceba AI...",
    "Sync & Train Now": "Sawazisha na Fundisha Sasa",
    "Export Report": "Hamisha Ripoti",
    "Trained Data Points Today": "Vipimo Vilivyofundishwa Leo",
    "Users Trained": "Watumiaji Waliofundishwa",
    "Per-user isolated models": "Mifumo huru kwa kila mtumiaji",
    "Hives Trained": "Mizinga Iliyofundishwa",
    "Last Verified": "Ilithibitishwa Mwisho",
    "Auto-cron active": "Ratiba ya kiotomatiki inafanya kazi",
    "User / Account": "Mtumiaji / Akaunti",
    "Apiary": "Shamba la Nyuki",
    "Daily Points Trained": "Vipimo vya Kila Siku Vilivyofundishwa",
    "Model Version": "Toleo la Mfumo",
    "Status": "Hali",
    'No per-user training records synced yet today — click "Sync & Train Now".':
      'Hakuna rekodi za mafunzo za watumiaji zilizosawazishwa leo bado — bofya "Sawazisha na Fundisha Sasa".',
    "Could not load CEBA AI training report":
      "Imeshindwa kupakia ripoti ya mafunzo ya Ceba AI",
    "Training trigger failed": "Kuanzisha mafunzo kumeshindwa",
  },

  patterns: [
    // FlightMapView dynamic patterns
    {
      regex: /^Plan Route \((\d+)\)$/,
      replace: (m) => `Panga Njia (${m[1]})`,
    },
    {
      regex: /^(\d+) active flight\/field anomaly alert\(s\)$/,
      replace: (m) => `Tahadhari ${m[1]} za hitilafu ya kuruka au shambani`,
    },
    {
      regex: /^Forage potential ~(\d+)% · (.+)$/,
      replace: (m) => `Uwezo wa malisho ~${m[1]}% · ${m[2]}`,
    },
    {
      regex: /^Nominal baseline: (.+)$/,
      replace: (m) => `Kiwango cha msingi: ${m[1]}`,
    },
    {
      regex: /^Nominal ceiling: (.+)$/,
      replace: (m) => `Kiwango cha juu cha kawaida: ${m[1]}`,
    },
    {
      regex: /^Forage share (\d+)% · (\d+) field logs$/,
      replace: (m) => `Sehemu ya malisho ${m[1]}% · Rekodi ${m[2]} za shambani`,
    },
    {
      regex: /^No meteorological, topographic, or biosecurity anomalies active right now\. Colonies can safely operate across the full ([\d.]+) km effective radius\.$/,
      replace: (m) =>
        `Hakuna hitilafu za hali ya hewa, mwinuko au usalama wa kibaolojia hivi sasa. Makundi ya nyuki yanaweza kufanya kazi kwa usalama ndani ya umbali kamili wa km ${m[1]}.`,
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
      replace: (m) => `Msingi: m ${m[1]}`,
    },
    {
      regex: /^Field Obs: (.+)$/,
      replace: (m) => `Uchunguzi Shambani: ${m[1]}`,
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
      replace: (m) => `Kihisi cha IoT: ${m[1]}`,
    },
    {
      regex: /^Corridor Distance: (\d+) m$/,
      replace: (m) => `Umbali wa Ukanda: m ${m[1]}`,
    },
    {
      regex: /^Brood Temp: ([\d.]+)°C$/,
      replace: (m) => `Halijoto ya Kizazi: ${m[1]}°C`,
    },
    {
      regex: /^IoT Bee Crossings: (ON|OFF) \((\d+) IoT\)$/,
      replace: (m) =>
        `Njia za Nyuki za IoT: ${m[1] === "ON" ? "ZIMEWASHWA" : "ZIMEZIMWA"} (IoT ${m[2]})`,
    },
    {
      regex: /^IoT-Synced Bee Crossing Zones \((\d+) corridors\)$/,
      replace: (m) => `Kanda za Njia za Nyuki za IoT (kanda ${m[1]})`,
    },
    {
      regex: /^(\d+) live IoT sensor\(s\) synced$/,
      replace: (m) => `Vihisi ${m[1]} hai vya IoT vimesawazishwa`,
    },
    {
      regex: /^Live conditions: (.+)$/,
      replace: (m) => `Hali halisi sasa: ${m[1]}`,
    },
    {
      regex: /^Weather feed active for (.+)\.$/,
      replace: (m) => `Mlisho wa hali ya hewa unafanya kazi kwa ${m[1]}.`,
    },
    {
      regex: /^Core flight window is strongest inside (\d+) km\.$/,
      replace: (m) => `Eneo bora zaidi la kuruka liko ndani ya km ${m[1]}.`,
    },
    {
      regex: /^Selected: (\d+) of (\d+) hive\(s\)$/,
      replace: (m) => `Iliyochaguliwa: ${m[1]} kati ya mizinga ${m[2]}`,
    },
    {
      regex: /^(\d+) target colony waypoint\(s\) selected$/,
      replace: (m) => `Vituo ${m[1]} vya makundi ya nyuki vimechaguliwa`,
    },
    {
      regex: /^Calculated Route Itinerary \((\d+) IoT devices\)$/,
      replace: (m) => `Ratiba ya Njia Iliyokokotolewa (Vifaa ${m[1]} vya IoT)`,
    },
    {
      regex: /^Route plan ready with (\d+) stop\(s\)\.$/,
      replace: (m) => `Mpango wa njia uko tayari ukiwa na vituo ${m[1]}.`,
    },
    {
      regex: /^(\d+) hive\(s\)$/,
      replace: (m) => `mizinga ${m[1]}`,
    },
    {
      regex: /^Bloom × Flight Sync: (\d+)%$/,
      replace: (m) => `Uwiano wa Maua × Kuruka: ${m[1]}%`,
    },
    {
      regex: /^Temp (\d+)% · Wind (\d+)%$/,
      replace: (m) => `Halijoto ${m[1]}% · Upepo ${m[2]}%`,
    },
    {
      regex: /^([\d.]+) h\/day$/,
      replace: (m) => `saa ${m[1]}/siku`,
    },
    {
      regex: /^of ([\d.]+)h stigma receptivity$/,
      replace: (m) => `kati ya saa ${m[1]} za upokeaji chavua`,
    },
    {
      regex: /^([\d.]+) days$/,
      replace: (m) => `siku ${m[1]}`,
    },
    {
      regex: /^GDD \+([\d.]+) °C·d\/day$/,
      replace: (m) => `GDD +${m[1]} °C·s/siku`,
    },

    // FlightActivityToolsPanel & BeeFlightTracker dynamic patterns
    {
      regex: /^Scientifically validated field count for (.+) \((\d+) IoT devices\) · Plots directly onto Flight Map$/,
      replace: (m) =>
        `Hesabu ya shambani iliyothibitishwa kisayansi kwa ${m[1]} (vifaa ${m[2]} vya IoT) · Huchorwa moja kwa moja kwenye Ramani ya Kuruka`,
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
      replace: (m) => `Kiwango Kinachokadiriwa (muda wa sek ${m[1]})`,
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
      replace: (m) => `Mizigo ya Chavua / dak (≤ ${m[1]})`,
    },
    {
      regex: /^\+1 Returning Bee \((\d+)\)$/,
      replace: (m) => `+1 Nyuki Anayerejea (${m[1]})`,
    },
    {
      regex: /^\+1 Returning WITH Pollen \((\d+)\)$/,
      replace: (m) => `+1 Anayerejea AKIWA NA Chavua (${m[1]})`,
    },
    {
      regex: /^Detected Observation Anomalies \((\d+)\)$/,
      replace: (m) => `Hitilafu za Uchunguzi Zilizogunduliwa (${m[1]})`,
    },
    {
      regex: /^Anomalies Detected \((\d+)\)$/,
      replace: (m) => `Hitilafu Zilizogunduliwa (${m[1]})`,
    },
    {
      regex: /^Recent Entrance Observations \((\d+)\)$/,
      replace: (m) => `Uchunguzi wa Karibuni wa Mlangoni (${m[1]})`,
    },
    {
      regex: /^Today BFH: ([\d.]+) h\/day$/,
      replace: (m) => `BFH ya Leo: saa ${m[1]}/siku`,
    },
    {
      regex: /^Colony Baseline Activity: (\d+) bees\/min$/,
      replace: (m) => `Shughuli ya Msingi ya Kundi: nyuki ${m[1]}/dak`,
    },
    {
      regex: /^Forage Abundance Multiplier: ([\d.]+)×$/,
      replace: (m) => `Kizidisho cha Wingi wa Malisho: ${m[1]}×`,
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
      replace: (m) => `Hali ya hewa imesawazishwa: ${m[1]}`,
    },
    {
      regex: /^Live weather loaded: (.+)$/,
      replace: (m) => `Hali ya hewa imepakiwa: ${m[1]}`,
    },
    {
      regex: /^Loaded (\d+) anomaly-aware hourly flight forecasts & synced BFH$/,
      replace: (m) => `Utabiri ${m[1]} wa kuruka wa kila saa unaozingatia hitilafu umepakiwa na kusawazishwa na BFH`,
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
      replace: (m) => `Halijoto: ${m[1]}°C`,
    },
    {
      regex: /^Competing Weeds: (\d+)%$/,
      replace: (m) => `Magugu Yanayoshindana: ${m[1]}%`,
    },
    {
      regex: /^CEBA AI GPS Hive-Pad Deployment Plan \((\d+) pads · (\d+) hives\)$/,
      replace: (m) => `Mpango wa Ceba AI wa Vituo vya Mizinga kwa GPS (vituo ${m[1]} · mizinga ${m[2]})`,
    },
    {
      regex: /^Threaded comments \((\d+)\)$/,
      replace: (m) => `Mijadala ya maoni (${m[1]})`,
    },
    {
      regex: /^Comment pinned at ([\d.-]+), ([\d.-]+)$/,
      replace: (m) => `Maoni yamebandikwa kwenye ${m[1]}, ${m[2]}`,
    },
    {
      regex: /^Focus map on ([\d.-]+), ([\d.-]+)$/,
      replace: (m) => `Lenga ramani kwenye ${m[1]}, ${m[2]}`,
    },
    {
      regex: /^Saved layout-v(\d+) to harvest run$/,
      replace: (m) => `Toleo layout-v${m[1]} limehifadhiwa kwenye msimu wa mavuno`,
    },

    // ForageZonesPage dynamic patterns
    {
      regex: /^(\d+) zones?$/,
      replace: (m) => (m[1] === "1" ? "eneo 1" : `maeneo ${m[1]}`),
    },
    {
      regex: /^All Apiaries \((\d+)\)$/,
      replace: (m) => `Mashamba Yote ya Nyuki (${m[1]})`,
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
      replace: (m) => `GDD Iliyokusanywa (Msingi ${m[1]}°C)`,
    },
    {
      regex: /^Klein et al\. \(2007\): (.+) \((.+) loss w\/o bees\)$/,
      replace: (m) => `Klein et al. (2007): ${m[1]} (hasara ya ${m[2]} bila nyuki)`,
    },
    {
      regex: /^Hive Move-In \(BBCH (\d+)\)$/,
      replace: (m) => `Kuingiza Mizinga (BBCH ${m[1]})`,
    },
    {
      regex: /^(\d+) Days$/,
      replace: (m) => `Siku ${m[1]}`,
    },
    {
      regex: /^(\d+) Hives$/,
      replace: (m) => `Mizinga ${m[1]}`,
    },
    {
      regex: /^(\d+)\/100 \((.+) Risk\)$/,
      replace: (m) => `${m[1]}/100 (Hatari: ${m[2]})`,
    },
    {
      regex: /^Auto-Set Optimal \((\d+) Hives\)$/,
      replace: (m) => `Weka Idadi Bora (${m[1]} Mizinga)`,
    },
    {
      regex: /^Hives Deployed \((\d+) hives\)$/,
      replace: (m) => `Mizinga Iliyowekwa (mizinga ${m[1]})`,
    },
    {
      regex: /^Max Tree Distance \((\d+) m · λ=(\d+) m\)$/,
      replace: (m) => `Umbali wa Juu wa Mti (m ${m[1]} · λ=m ${m[2]})`,
    },
    {
      regex: /^Spatial: (\d+)%$/,
      replace: (m) => `Ufunikaji wa eneo: ${m[1]}%`,
    },
    {
      regex: /^\+([\d.]+)% vs\. no bees$/,
      replace: (m) => `+${m[1]}% ukilinganisha na bila nyuki`,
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
      replace: (m) => `Hamisha CSV (${m[1]})`,
    },
    {
      regex: /^Bloom Intensity \((\d+)%\)$/,
      replace: (m) => `Ukubwa wa Kuchanua Maua (${m[1]}%)`,
    },
    {
      regex: /^Saved Field Observations \((\d+)\)$/,
      replace: (m) => `Uchunguzi wa Shambani Uliohifadhiwa (${m[1]})`,
    },
    {
      regex: /^Recommended hive action: (.+)$/,
      replace: (m) => `Hatua inayopendekezwa kwa mizinga: ${m[1]}`,
    },

    // OrchardDashboardView dynamic patterns
    {
      regex: /^(.+) conditions$/,
      replace: (m) => `Hali ya hewa ya ${m[1]}`,
    },
    {
      regex: /^Live readings \| (.+)$/,
      replace: (m) => `Vipimo vya moja kwa moja | ${m[1]}`,
    },

    // UserHourlyDataHub & CebaTrainingReportsPanel dynamic patterns
    {
      regex: /^CEBA AI Auto-Training: (\d+) pts$/,
      replace: (m) => `Mafunzo ya Kiotomatiki ya Ceba AI: vipimo ${m[1]}`,
    },
    {
      regex: /^(\d+) hive\(s\) tracked hourly$/,
      replace: (m) => `Mizinga ${m[1]} inafuatiliwa kila saa`,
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
      replace: (m) => `Ripoti za Kila Siku Zilizohifadhiwa (${m[1]})`,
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
      replace: (m) => `+${m[1]} zaidi (tumia orodha juu)`,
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
      replace: (m) => `Picha safi ya mwisho ya Sentinel-2: ${m[1]} (siku ${m[2]} zilizopita).`,
    },
    {
      regex: /^(\d+)% soil$/,
      replace: (m) => `udongo ${m[1]}%`,
    },
    {
      regex: /^(\d+) hourly points queued$/,
      replace: (m) => `Vipimo ${m[1]} vya kila saa vipo kwenye foleni`,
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
      replace: (m) => `mizinga ${m[1]} · vipimo ${m[2]}`,
    },
    {
      regex: /^([\d,]+) hive-hrs\/day$/,
      replace: (m) => `saa-mzinga ${m[1]}/siku`,
    },
    {
      regex: /^Auto-trains daily via cron \((.+)\) · Zero manual upload · Zero fake sensor data$/,
      replace: (m) =>
        `Hujifunza kiotomatiki kila siku (${m[1]}) · Hakuna kupakia kwa mkono · Hakuna data bandia ya vihisi`,
    },
  ],
};
