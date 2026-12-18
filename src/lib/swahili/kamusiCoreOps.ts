import type { SwahiliKamusiModule } from "./types";

/**
 * Kamusi ya Kiswahili Sanifu — Core Operations, Navigation, Header,
 * Command Palette, Home Dashboard, Colony Command Center, Notifications & Onboarding.
 *
 * Covers:
 * - src/config/beeyieldNavigation.ts
 * - src/pages/BeeYieldDashboard.tsx
 * - src/components/beeyield/DashboardHeader.tsx
 * - src/components/beeyield/DashboardLayout.tsx
 * - src/components/beeyield/DashboardSidebar.tsx
 * - src/components/beeyield/DashboardCommandPalette.tsx
 * - src/components/beeyield/DashboardHomeView.tsx
 * - src/components/beeyield/ColonyCommandCenterSection.tsx
 * - src/components/beeyield/FirstStepsBanner.tsx
 * - src/components/beeyield/NotificationsPopover.tsx
 * - src/components/beeyield/NewRecordModal.tsx
 * - src/components/beeyield/QuickActionModal.tsx
 * - src/components/beeyield/BeeYieldOnboardingWizard.tsx
 * - src/components/beeyield/lovable_ai/ToolSidebar.tsx
 */
export const KAMUSI_CORE_OPS: SwahiliKamusiModule = {
  phrases: {
    // ── Navigation Groups & Canonical Tool Labels (beeyieldNavigation.ts) ──
    "Apiary Operations": "Shughuli za Nyuki",
    "Dashboard Home": "Mwanzo",
    "4-Modality Colony Command Center, weather & field alerts":
      "Muhtasari wa afya ya nyuki (vihisi 4), hali ya hewa na tahadhari za shambani",
    "Ceba AI": "Ceba AI",
    "Apicultural copilot grounded in live telemetry & IPM":
      "Mshauri wako wa ufugaji nyuki kwa kutumia taarifa za sasa za mizinga na mbinu bora za kudhibiti wadudu",
    "Apiaries & Live Weather": "Mashamba na Hali ya Hewa",
    "Apiary stations, GPS sync & local weather windows":
      "Maeneo ya mizinga yako, ramani ya GPS na hali ya hewa ya eneo lako",
    "Weather & Agri-Forecast": "Hali ya Hewa na Kilimo",
    "5-day forecast, 24h curve, UV, wind compass, AQI & crop spray windows":
      "Utabiri wa siku 5 na saa 24, nguvu ya jua, mwelekeo wa upepo, usafi wa hewa na muda salama wa kupiga dawa mazao",
    "Hives & Colonies": "Mizinga na Nyuki",
    "Colony registry, strength grading & hive telemetry":
      "Orodha ya mizinga yako, nguvu ya makundi ya nyuki na vipimo vya mzinga",
    "Inspections & Diagnostics": "Ukaguzi wa Mizinga",
    "Physical brood checks, FrameSense flags & audit logs":
      "Ukaguzi wa mabuu, alama za FrameSense na kumbukumbu za mizinga",
    "Harvest Logs & Verification": "Mavuno na Uthibitisho",
    "Honey harvests, batches & HoneyTrace QR readiness":
      "Rekodi za mavuno ya asali, mizigo ya mauzo na lebo za QR za HoneyTrace",
    "My Tasks & Schedules": "Kazi Zangu na Ratiba",
    "Apiary work orders, seasonal schedules & reminders":
      "Kazi za shambani, ratiba za msimu na vikumbusho vyako",

    "Diagnostics AI": "Uchunguzi wa Afya",
    "Image Analysis": "Uchambuzi wa Picha",
    "6-class bee & brood screening, Varroa detection & FrameSense":
      "Kagua picha za nyuki na mabuu, gundua kupe wa Varroa na uchambuzi wa FrameSense",
    "Sound Analysis": "Uchambuzi wa Sauti",
    "Edge sound queenless, swarming & colony stress analysis":
      "Sikiliza sauti ya mzinga kujua kama Malkia hayupo, nyuki wanataka kuhama au wana shida",
    "Varroa Tracker & Sim": "Utabiri wa Kupe (Varroa)",
    "COLOSS 300-bee mite wash calculator & IPM growth model":
      "Kipimo cha kuosha nyuki 300 na utabiri wa kuongezeka kwa kupe wa Varroa",
    "Hive Health Scorecard": "Afya ya Mzinga",
    "Live sensor vitals, brood temperature & health index":
      "Vipimo vya sasa vya vihisi, joto la mabuu na hali ya afya ya mzinga",
    "Sensor Alerts": "Tahadhari za Vihisi",
    "Automated anomaly alerts & threshold triggers":
      "Arifa za papo hapo mzinga ukipata hitilafu au kuvuka kiwango salama",

    "Yield & Pollination": "Mavuno na Uchavushaji",
    "Pollination Planner": "Mpango wa Uchavushaji",
    "Scientific stocking density, ROI & colony health gate":
      "Idadi bora ya mizinga shambani, makadirio ya faida na ukaguzi wa afya ya nyuki",
    "Precision Pollination Grid": "Kagua Sehemu za Shamba",
    "Sub-block coverage drilldown & spatial saturation":
      "Angalia jinsi nyuki wanavyochavusha kila sehemu ya shamba lako",
    "Pollination Calcs": "Hesabu za Uchavushaji",
    "Scientific pollination stocking density, yield proof & ROI calculators":
      "Piga hesabu ya idadi ya mizinga kwa ekari, ongezeko la mavuno na faida ya mkulima",
    "Harvest & Yield Projection": "Makadirio ya Mavuno",
    "Unified realistic harvest calculator, mortality/anomaly adjustments & annual yield forecasting":
      "Kadiria mavuno yako halisi ya asali kwa mwaka ukizingatia hali na afya ya mizinga",
    "Pollination Data & Charts": "Takwimu za Uchavushaji",
    "Empirical crop pollination benchmarks, charts & stocking density (PSI)":
      "Viwango vya uchavushaji wa mazao, chati na idadi ya mizinga kwa ekari",
    "Performance Optimizer (HPA)": "Idadi Bora ya Mizinga kwa Ekari",
    "Tree-density & colony-grade hives-per-acre optimizer":
      "Pata idadi bora ya mizinga kwa ekari kulingana na idadi ya miti na nguvu ya nyuki",
    "Pollination Audit Reports": "Ripoti za Uchavushaji",
    "Verification certificates, Bee-Hours SLA alerts & PDF/CSV export":
      "Vyeti vya uthibitisho, tahadhari za saa za nyuki shambani na upakuaji wa PDF/CSV",

    "Bloom & Flight": "Maua na Kuruka",
    "Hive Placement Map": "Ramani ya Mizinga",
    "GPS hive drop placement & decay radius coverage":
      "Panga pa kuweka mizinga kwa GPS na uone umbali nyuki wanapofika",
    "Forage Zones & Floral Resources": "Malisho ya Nyuki",
    "Customer-scoped forage radii & apiary floral zones":
      "Maeneo yenye maua na umbali wa malisho kuzunguka shamba lako",
    "Flight Map & Activity Hub": "Shughuli za Kuruka",
    "Live aerial range, IoT bee crossings, VPM entrance counter & 7-day BFH forecast":
      "Umbali wa kuruka, idadi ya nyuki wanaoingia na kutoka langoni, na utabiri wa siku 7 wa saa za kuruka",
    "Bloom Phenology": "Msimu wa Maua",
    "Crop anthesis synchrony & GDD bloom tracking":
      "Kulingana kwa kuchanua kwa maua na ufuatiliaji wa joto la kukua kwa maua",

    "Business & System": "Biashara na Mfumo",
    "Reports & Exports": "Ripoti na Upakuaji",
    "Export CSV, PDF & audit packs for apiaries and harvests":
      "Pakua ripoti za PDF na CSV za mizinga na mavuno yako",
    "Labels & QR Codes": "Lebo na QR",
    "HoneyTrace QR jar labels & batch provenance cards":
      "Lebo za chupa za asali zenye QR ya HoneyTrace na uthibitisho wa asili ya asali",
    "Integrations (Shopify, QuickBooks, eTIMS)":
      "Viunganishi (Shopify, QuickBooks, eTIMS)",
    "Connect commerce, accounting & tax compliance tools":
      "Unganisha maduka ya mtandaoni, uhasibu na risiti za kodi",
    "Support & Tickets": "Msaada na Maombi",
    "Get technical or agronomic help from BeeYield":
      "Pata ushauri wa ufugaji nyuki, kilimo au msaada wa kiufundi kutoka BeeYield",
    "Settings — Control Center": "Mipangilio",
    "Account, notifications, briefings & workspace config":
      "Akaunti yako, arifa, muhtasari wa kila siku na mipangilio",

    // ── BeeYieldDashboard.tsx ──
    "Loading tool workspace...": "Inapakia ukurasa...",
    "Loading...": "Inapakia...",
    "BeeYield Dashboard": "Dashibodi ya BeeYield",
    "Dashboard": "Dashibodi",
    "Operational OS": "Mfumo wa Shamba",
    "Sign in to continue": "Ingia ili kuendelea",
    "You need an account to access the BeeYield Dashboard.":
      "Unahitaji akaunti ili kufungua Dashibodi ya BeeYield.",
    "Sign in": "Ingia",
    "Back home": "Rudi Mwanzo",

    // ── DashboardHeader.tsx ──
    "Beekeeper": "Mfugaji Nyuki",
    "Open BeeYield Dashboard Menu": "Fungua Menyu ya BeeYield",
    "Ceba AI Tools & Views Directory": "Orodha ya Huduma za Ceba AI",
    "Search tools & views...": "Tafuta huduma au ukurasa...",
    "Search tools & views": "Tafuta huduma au ukurasa",
    "Active workspace apiary": "Shamba la nyuki ulilochagua",
    "Active workspace hive": "Mzinga uliochagua",
    "Open Hive Health & AI Telemetry": "Fungua Afya ya Mzinga na Vipimo vya Vihisi",
    "Offline": "Bila Mtandao",
    "AI ONNX Live": "Uchunguzi Hai",
    "AI Ready": "Ceba AI Tayari",
    "Open Command Palette": "Tafuta Haraka",
    "Jump to any tool, apiary, or hive (Ctrl+K)":
      "Nenda haraka kwenye huduma, shamba au mzinga wowote (Ctrl+K)",
    "Quick jump...": "Tafuta haraka...",
    "Switch dashboard language": "Badilisha lugha",
    "Switch language (English / Kiswahili / Suomi)":
      "Badilisha lugha (English / Kiswahili / Suomi)",
    "Create new record": "Ongeza rekodi mpya",
    "Create new record (Add Hive Colony or Add Apiary Site)":
      "Ongeza rekodi mpya (Mzinga au Shamba la Nyuki)",
    "New Record": "Rekodi Mpya",
    "Switch language between English and Kiswahili":
      "Badilisha lugha kati ya Kiingereza na Kiswahili",
    "User profile and account settings": "Wasifu wako na mipangilio ya akaunti",
    "Click to change avatar or upload photo":
      "Bofya kubadilisha au kuweka picha yako",
    "Owner": "Mmiliki",
    "Verified Apiary Owner": "Mmiliki Aliyethibitishwa",
    "Change Avatar / Photo": "Badilisha Picha Yako",
    "Choose avatar or upload portrait": "Chagua picha au pakia picha yako",
    "Language & Units": "Lugha na Vipimo",
    "Settings & Profile": "Mipangilio na Wasifu",
    "Apiary controls & security": "Mipangilio ya shamba na usalama",
    "Location microclimates & hives": "Hali ya hewa ya eneo na mizinga",
    "Documentation & help desk": "Miongozo na msaada",
    "Appearance": "Mwonekano",
    "🌙 Dark Mode": "🌙 Hali ya Giza",
    "☀️ Light Mode": "☀️ Hali ya Mwanga",
    "Sign Out": "Ondoka",
    "End active session securely": "Toka kwenye akaunti yako kwa usalama",
    "CEBA AI apiary & weather briefing added to notifications":
      "Taarifa ya Ceba AI kuhusu shamba na hali ya hewa imewekwa kwenye arifa",
    "Could not generate CEBA AI update": "Imeshindwa kuandaa taarifa ya Ceba AI",

    // ── DashboardLayout.tsx & DashboardSidebar.tsx & ToolSidebar.tsx ──
    "Operational Intelligence OS": "Mfumo wa Ufugaji Nyuki",
    "WORKSPACE": "SHAMBA LANGU",
    "Synchronized": "Imeunganishwa",
    "Preferences": "Mipangilio",
    "© 2026 BeeYield Dashboard Platform": "© 2026 Dashibodi ya BeeYield",
    "Logged in": "Umeingia",
    "Close tools": "Funga orodha",
    "Close menu": "Funga menyu",
    "Search tools": "Tafuta huduma",

    // ── DashboardCommandPalette.tsx ──
    "Switch Active Apiary": "Badilisha Shamba la Nyuki",
    "Set as active workspace apiary": "Chagua shamba hili la nyuki",
    "Focus Hive Colony": "Chagua Mzinga Huu",
    "Managed Apiary": "Shamba la Nyuki",
    "BeeYield Command Palette": "Utafutaji wa Haraka — BeeYield",
    "Jump to any BeeYield tool, apiary, or hive...":
      "Tafuta huduma, shamba la nyuki au mzinga wowote...",
    "Search tools, apiaries, and hives": "Tafuta huduma, mashamba na mizinga",
    "Close command palette": "Funga utafutaji",
    "Active": "Inatumika",
    "↑↓ Navigate · ↵ Open · Esc Close": "↑↓ Sogeza · ↵ Fungua · Esc Funga",
    "All Apiaries": "Mashamba Yote",

    // ── DashboardHomeView.tsx ──
    "Apiary Owner": "Mmiliki wa Shamba la Nyuki",
    "Apiary Beekeeper": "Mfugaji Nyuki",
    "Beekeeper Workspace": "Shamba la Mfugaji Nyuki",
    "Good Morning": "Habari za Asubuhi",
    "Good Afternoon": "Habari za Mchana",
    "Good Evening": "Habari za Jioni",
    "BeeYield AI Dashboard": "Dashibodi ya BeeYield",
    "Live Colony Data, Microclimate Weather & Precision Apiculture OS":
      "Taarifa za sasa za mizinga yako, hali ya hewa ya shambani na mwongozo bora wa ufugaji nyuki",
    "Add Diagnostic": "Ongeza Ukaguzi",
    "Apiary Stations": "Mashamba ya Nyuki",
    "Pollination": "Uchavushaji",
    "Apiaries": "Mashamba ya Nyuki",
    "Active Station": "Shamba Lililochaguliwa",
    "Register your first apiary": "Sajili shamba lako la kwanza la nyuki",
    "Managed Hives": "Mizinga Yako",
    "Certified Yield": "Mavuno Yaliyothibitishwa",
    "My Batches": "Mizigo ya Asali",
    "No batches logged yet": "Hakuna mzigo wa asali uliorekodiwa bado",
    "Local Apiary": "Shamba la Nyuki",
    "Apiary Station": "Kituo cha Nyuki",
    "Add coordinates or click Sync GPS": "Weka eneo la GPS au bofya Unganisha GPS",
    "Select apiary": "Chagua shamba la nyuki",
    "Apiary Location": "Mahali pa Shamba",
    "Managed Colonies": "Makundi ya Nyuki",
    "Biosecurity": "Usalama wa Mizinga",
    "Verified Optimal": "Hali Bora Kabisa",
    "Awaiting Audit": "Inasubiri Ukaguzi",
    "Primary Flora": "Maua Makuu ya Malisho",
    "Inspect Hives": "Kagua Mizinga",
    "Stations": "Vituo",
    "Operational Workflows": "Kazi za Kila Siku",
    "Jump directly into inspections, AI diagnostics, traceability, or field telemetry":
      "Nenda moja kwa moja kwenye ukaguzi wa mizinga, uchunguzi wa picha na sauti, ufuatiliaji wa asali au vipimo vya shambani",
    "Hive Inspections": "Ukaguzi wa Mizinga",
    "GPS & live weather": "GPS na hali ya hewa ya sasa",
    "Colony Inventory": "Orodha ya Mizinga",
    "Strength & frames": "Nguvu ya nyuki na masega",
    "Harvest Batches": "Mizigo ya Mavuno",
    "HoneyTrace QR": "QR ya HoneyTrace",
    "Batch verification": "Uthibitisho wa mzigo",
    "Ceba AI Copilot": "Mshauri Ceba AI",
    "EN / Kiswahili advisor": "Kiingereza / Kiswahili",
    "Comb & mite scan": "Kagua sega na kupe",
    "Edge sound check": "Kagua sauti ya mzinga",
    "Hive Inspections & Colony Diagnostics": "Ukaguzi na Afya ya Mizinga",
    "Full Ledger": "Daftari Kamili",
    "Monitored Colonies": "Makundi Yanayofuatiliwa",
    "Colony Health": "Afya ya Nyuki",
    "Awaiting physical inspection audit": "Inasubiri ukaguzi wako wa mzinga",
    "Colonies with Issues": "Makundi Yenye Shida",
    "0 Flagged": "0 Zenye Shida",
    "No health issues reported": "Hakuna tatizo la afya lililoripotiwa",
    "Requires beekeeper review": "Kagua mzinga huu mapema",
    "Zero brood diseases observed": "Hakuna ugonjwa wa mabuu uliogunduliwa",
    "Avg Varroa Load": "Wastani wa Kupe",
    "No mite diagnostics logged": "Hakuna vipimo vya kupe vilivyorekodiwa",
    "<1.0% safe biological threshold": "Salama (chini ya 1.0%)",
    "No tests logged": "Bado hakuna kipimo",
    "Recent Colony Health Diagnostics": "Ukaguzi wa Hivi Karibuni",
    "Live inspection reports": "Ripoti za sasa za ukaguzi",
    "Colony": "Kundi la Nyuki",
    "Healthy": "Afya Njema",
    "Critical": "Hatari Kubwa",
    "Flagged Issue": "Ina Tatizo",
    "Warning": "Tahadhari",
    "Recent": "Hivi karibuni",
    "Active Laying Queen": "Malkia Anayetaga Mayai",
    "Queen Not Sighted": "Malkia Hajaonekana",
    "Queen Cells Spotted": "Nyumba za Malkia Zimeonekana",
    "FrameSense Scanned": "Imekaguliwa na FrameSense",
    "None Detected": "Hakuna Kilichoonekana",
    "Not Tested": "Haijapimwa",
    "Setup:": "Mpangilio:",
    "Queen:": "Malkia:",
    "Varroa / Pests:": "Kupe / Wadudu:",
    "Inspect →": "Kagua →",
    "No Colony Health Diagnostics Logged Yet":
      "Bado Hujarekodi Ukaguzi wa Mzinga",
    "Physical hive inspections and FrameSense scans recorded for your colonies will appear here automatically.":
      "Ukaguzi wa mizinga yako na picha za FrameSense utaonekana hapa mara moja baada ya kurekodi.",
    "Log First Hive Inspection": "Rekodi Ukaguzi wa Kwanza",
    "View": "Tazama",
    "Live GPS": "GPS Hai",
    "Location recorded": "Eneo limerekodiwa",
    "Colonies": "Makundi ya Nyuki",
    "Inspect all →": "Kagua yote →",
    "0 hives mapped": "Hakuna mzinga kwenye ramani",
    "+ Deploy Colony": "+ Ongeza Mzinga",
    "No apiaries registered yet": "Bado hujasajili shamba la nyuki",
    "+ Create First Apiary": "+ Sajili Shamba la Kwanza",
    "Hives": "Mizinga",
    "Open": "Fungua",
    "No colonies added yet": "Bado hujaongeza mzinga",
    "+ Register First Hive": "+ Sajili Mzinga wa Kwanza",
    "Traceability Batches": "Mizigo ya Ufuatiliaji",
    "Raw Honey": "Asali Mbichi",
    "No traceability batches logged yet": "Bado hujarekodi mzigo wa asali",
    "+ Create Batch from Harvest": "+ Tengeneza Mzigo Kutoka Mavuno",
    "Geolocation is not supported by your browser.":
      "Simu au kivinjari chako hakiwezi kupata GPS.",
    "Live weather & agriculture forecast synced from WeatherAPI":
      "Hali ya hewa ya sasa na utabiri wa kilimo vimesasishwa",

    // ── ColonyCommandCenterSection.tsx ──
    "4-Modality Colony Command Center": "Muhtasari wa Afya ya Nyuki (Vihisi 4)",
    "Awaiting Modality Telemetry or Field Scans":
      "Inasubiri Vipimo vya Vihisi au Ukaguzi",
    "Image Analysis Active": "Picha: Imekaguliwa",
    "Image Analysis No Scan": "Picha: Hakuna",
    "Sound Analysis Active": "Sauti: Imekaguliwa",
    "Sound Analysis No Scan": "Sauti: Hakuna",
    "Hive-Air (No IoT)": "Hewa ya Mzinga (Hakuna Kihisi)",
    "Run an Image Analysis frame photo scan, a 10-second Sound Analysis check, or sync an ApiSense sensor to generate a corroborated cross-modal colony verdict.":
      "Piga picha ya sega, rekodi sauti ya mzinga kwa sekunde 10, au unganisha kihisi cha Apisense ili upate ripoti kamili ya afya ya nyuki wako.",
    "Morning Brief (Ceba AI)": "Muhtasari wa Asubuhi (Ceba AI)",
    "Active Signals:": "Dalili za Sasa:",
    "Log Physical Check": "Rekodi Ukaguzi",
    "Open Pollination Planner": "Fungua Mpango wa Uchavushaji",

    // ── FirstStepsBanner.tsx ──
    "Dismiss getting started guide": "Funga mwongozo wa kuanza",
    "Getting Started": "Hatua za Kuanza",
    "Welcome to BeeYield": "Karibu BeeYield",
    "Set up your apiaries, sync live GPS microclimate weather, and monitor your colonies in real time.":
      "Sajili mashamba yako ya nyuki, pata hali ya hewa ya eneo lako kwa GPS, na ufuatilie afya ya mizinga yako kila siku.",
    "Apiaries & Weather": "Mashamba na Hali ya Hewa",
    "IoT & Health": "Vihisi na Afya",
    "Pollination Data": "Takwimu za Uchavushaji",
    "Support": "Msaada",
    "Settings": "Mipangilio",

    // ── NotificationsPopover.tsx ──
    "Daily Brief": "Taarifa ya Leo",
    "Weather & Flight": "Hali ya Hewa na Kuruka",
    "Bloom & Spray": "Maua na Dawa",
    "Colony Signal": "Taarifa ya Nyuki",
    "Sensor Alert": "Tahadhari ya Kihisi",
    "Update": "Taarifa Mpya",
    "Attention": "Kagua Mapema",
    "Critical Sensor Alert": "Tahadhari Kubwa ya Kihisi",
    "Hive Sensor Alert": "Tahadhari ya Mzinga",
    "Open Hive Health to verify the affected colony's sensor readings.":
      "Fungua Afya ya Mzinga sasa ili uangalie vipimo vya kundi lenye shida.",
    "Check brood temperature, humidity, and weight trend before opening the hive.":
      "Angalia joto la mabuu, unyevu na mabadiliko ya uzito wa asali kabla ya kufungua mzinga.",
    "Notifications": "Arifa",
    "All notifications": "Arifa zote",
    "Flight": "Kuruka",
    "Weather": "Hali ya Hewa",
    "Needs GPS": "Inahitaji GPS",
    "Temp": "Joto",
    "Wind": "Upepo",
    "Humidity": "Unyevu",
    "Recommended today": "Ushauri wa leo",
    "Open a short question in Ceba AI": "Muulize Ceba AI swali fupi",
    "Ask Ceba": "Uliza Ceba",
    "Mark all as read": "Zote zimesomwa",
    "Read all": "Soma zote",
    "Configure daily brief schedule": "Panga muda wa taarifa ya kila siku",
    "All": "Zote",
    "Unread": "Hazijasomwa",
    "Sensors": "Vihisi",
    "Daily brief": "Taarifa ya leo",
    "Updating": "Inasasisha",
    "Refresh": "Sasisha",
    "Details": "Maelezo",
    "Dismiss notification": "Ondoa arifa",
    "Dismiss": "Ondoa",
    "You're all caught up": "Umesoma arifa zote",
    "All systems optimal": "Kila kitu kiko sawa",
    "No unread colony alerts or daily briefings right now.":
      "Hakuna tahadhari mpya za mizinga au taarifa ambazo hujasoma kwa sasa.",
    "Refresh your daily brief anytime for live weather and colony checks.":
      "Sasisha taarifa yako ya leo wakati wowote upate hali ya hewa ya sasa na afya ya nyuki wako.",
    "Refreshing...": "Inasasisha...",
    "Refresh daily brief": "Sasisha taarifa ya leo",
    "Alert rules & history": "Mipangilio ya tahadhari",
    "Refresh brief": "Sasisha taarifa",

    // ── BeeYieldOnboardingWizard.tsx ──
    "United States": "Marekani",
    "United Kingdom": "Uingereza",
    "South Africa": "Afrika Kusini",
    "Germany": "Ujerumani",
    "Other": "Nyingine",
    "Farmer": "Mkulima",
    "Grow mango, citrus, sunflower, beans, orchards, or mixed crops":
      "Ninalima maembe, machungwa, alizeti, maharagwe, matunda au mazao mengine",
    "Apiarist": "Mfugaji Nyuki",
    "Manage beehives, colony health, inspections, and honey production":
      "Ninasimamia mizinga, afya ya nyuki, ukaguzi na uvunaji wa asali",
    "Provide or book precision pollination services and bloom hive placements":
      "Ninatoa au ninakodisha mizinga kwa ajili ya uchavushaji wakati maua yanapochanua",
    "Google Search": "Mtandaoni (Google)",
    "Social Media (LinkedIn / X / Instagram / Facebook)":
      "Mitandao ya Kijamii (LinkedIn / X / Instagram / Facebook)",
    "Fellow Farmer or Beekeeper": "Mkulima au Mfugaji Nyuki Mwenzangu",
    "Agricultural Event / Field Day / Co-op":
      "Maonyesho ya Kilimo / Siku ya Shamba / Chama cha Ushirika",
    "ApiSense / Intelligent Hives Partner": "Mshirika wa Apisense / Intelligent Hives",
    "Blog, Press, or News Article": "Blogu, Magazeti au Habari",
    "Your Details": "Taarifa Zako",
    "Occupation": "Kazi Yako",
    "Add Apiary": "Ongeza Shamba",
    "Apiary": "Shamba la Nyuki",
    "Add Hive": "Ongeza Mzinga",
    "Hive": "Mzinga",
    "Harvests & Batches": "Mavuno na Mizigo",
    "Harvests": "Mavuno",
    "IoT Device": "Kihisi cha Mzinga",
    "Device": "Kihisi",
    "Scan IoT Device QR / Barcode": "Skani QR ya Kihisi",
    "Point your camera at the label on your device":
      "Elekeza kamera kwenye lebo ya kifaa chako",
    "Set up your profile, tell us how you work with bees or crops, and add your apiary, hives, harvest batches, and IoT devices.":
      "Jaza taarifa zako, tueleze unavyofanya kazi na nyuki au mazao, kisha ongeza shamba lako, mizinga, mavuno ya asali na vihisi.",
    "1. Tell us about yourself": "1. Taarifa zako",
    "Confirm your name, phone number, and location so your workspace and Ceba AI are tailored to your area.":
      "Weka jina lako, namba ya simu na mahali unapoishi ili BeeYield na Ceba AI zikuhudumie kulingana na eneo lako.",
    "Full Name *": "Jina Kamili *",
    "Your full name": "Jina lako kamili",
    "Phone Number *": "Namba ya Simu *",
    "e.g. +254 712 345 678": "k.m. +254 712 345 678",
    "Country *": "Nchi *",
    "County / City / Region *": "Kaunti / Jiji / Mkoa *",
    "e.g. Your county or region": "k.m. Kaunti au mkoa wako",
    "Farm, Apiary, or Organization Name (optional)":
      "Jina la Shamba au Chama (si lazima)",
    "Farm, apiary, or organization name": "Jina la shamba au chama chako",
    "Brief Details / Goals with BeeYield (optional)":
      "Malengo Yako na BeeYield (si lazima)",
    "e.g. Tracking 15 hives, mango orchard pollination, or batch-traceable honey...":
      "k.m. Kufuatilia mizinga 15, uchavushaji wa maembe, au kuuza asali yenye QR...",
    "Saving...": "Inahifadhi...",
    "Continue to Occupation": "Endelea kwenye Kazi Yako",
    "2. Your occupation & where you heard about BeeYield":
      "2. Kazi yako na uliposikia kuhusu BeeYield",
    "Select your primary occupation — Farmer, Apiarist, or Pollination — so your dashboard and BeeYield team can support your work.":
      "Chagua kazi yako kuu — Mkulima, Mfugaji Nyuki, au Uchavushaji — ili Dashibodi yako na timu ya BeeYield zikuhudumie vyema.",
    "User Occupation *": "Kazi Yako *",
    "Where did you hear about BeeYield? *": "Ulisikia wapi kuhusu BeeYield? *",
    "Tell us how you found BeeYield...": "Tueleze ulivyopata kujua BeeYield...",
    "Back": "Rudi",
    "Continue to Add Apiary": "Endelea: Ongeza Shamba",
    "3. Register your first apiary": "3. Sajili shamba lako la kwanza la nyuki",
    "Add your farm or apiary site so BeeYield can track local weather, foraging windows, and hives.":
      "Ongeza shamba lako au mahali mizinga ilipo ili BeeYield ifuatilie hali ya hewa, muda mzuri wa nyuki kuruka na afya ya mizinga.",
    "Auto GPS": "Pata GPS Sasa",
    "Apiary Name *": "Jina la Shamba la Nyuki *",
    "e.g. North Orchard Apiary": "k.m. Shamba la Bustani ya Kaskazini",
    "Location / Town *": "Mahali / Mji *",
    "e.g. Town, County or Region": "k.m. Mji, Kaunti au Mkoa",
    "Latitude": "Latitudo",
    "Longitude": "Longitudo",
    "Farm / Site Size (Acres)": "Ukubwa wa Shamba (Ekari)",
    "Primary Forage / Crops": "Maua na Mazao Makuu",
    "e.g. Acacia, Mango, Citrus, Sunflower": "k.m. Mgunga, Embe, Mchungwa, Alizeti",
    "Skip for now": "Ruka kwa sasa",
    "Saving Apiary...": "Inahifadhi Shamba...",
    "Save Apiary & Add Hive": "Hifadhi Shamba na Ongeza Mzinga",
    "4. Add your first hive": "4. Ongeza mzinga wako wa kwanza",
    "Register a hive stand. You can add more hives anytime.":
      "Sajili mzinga wako. Unaweza kuongeza mizinga mingine wakati wowote.",
    "Hive Code *": "Namba ya Mzinga *",
    "e.g. HIVE-001": "k.m. HIVE-001",
    "Hive Type": "Aina ya Mzinga",
    "Langstroth 10-Frame": "Langstroth (Masega 10)",
    "Langstroth 8-Frame": "Langstroth (Masega 8)",
    "Kenyan Top-Bar (KTBH)": "Mzinga wa Kenya (KTBH)",
    "Traditional Log Hive": "Mzinga wa Gogo (wa Jadi)",
    "Warré Hive": "Mzinga wa Warré",
    "Flow Hive": "Mzinga wa Flow",
    "Brood Frames": "Masega ya Mabuu",
    "Honey Frames": "Masega ya Asali",
    "Bee Subspecies": "Aina ya Nyuki",
    "African Honey Bee (A. m. scutellata)": "Nyuki wa Afrika (Wa Asili)",
    "Italian Honey Bee (A. m. ligustica)": "Nyuki wa Italia",
    "Carniolan Honey Bee (A. m. carnica)": "Nyuki wa Carniola",
    "Buckfast Hybrid": "Nyuki Chotara wa Buckfast",
    "Stingless Bee (Meliponini)": "Nyuki Wasiouma",
    "Active laying queen present": "Kuna Malkia anayetaga mayai",
    "Save & Add Another": "Hifadhi na Ongeza Mwingine",
    "Saving Hive...": "Inahifadhi Mzinga...",
    "Save Hive & Log Harvests": "Hifadhi Mzinga na Rekodi Mavuno",
    "5. Log your harvests & honey batches": "5. Rekodi mavuno yako ya asali",
    "Record your latest honey harvest batch to enable QR traceability and yield tracking—or skip if you haven't harvested yet.":
      "Rekodi mavuno yako ya hivi karibuni ili upate lebo ya QR na kufuatilia kiasi cha asali—au ruka ikiwa bado hujavuna.",
    "Batch Code *": "Namba ya Mzigo *",
    "e.g. BATCH-2026-01": "k.m. BATCH-2026-01",
    "Harvest Date *": "Tarehe ya Mavuno *",
    "Net Honey Harvested (kg) *": "Kiasi cha Asali Iliyovunwa (kg) *",
    "Moisture Content (%)": "Unyevu wa Asali (%)",
    "Honey Type / Floral Source": "Aina ya Asali / Maua",
    "e.g. Raw Acacia, Mango Blossom, Citrus": "k.m. Asali Mbichi ya Mgunga, Maua ya Embe, Machungwa",
    "Skip (No harvest yet)": "Ruka (Bado sijavuna)",
    "Save & Add Batch": "Hifadhi na Ongeza Mzigo",
    "Saving Batch...": "Inahifadhi Mzigo...",
    "Save Batch & Continue to Device": "Hifadhi na Endelea kwenye Kihisi",
    "6. Connect an IoT device": "6. Unganisha kihisi cha mzinga",
    "Pair an ApiSense in-hive IoT device, Intelligent Hives scale, or PLIP in-land station—or start manually and pair hardware later.":
      "Unganisha kihisi cha mzinga cha Apisense, mzani wa Intelligent Hives, au kituo cha hali ya hewa cha PLIP—au anza bila kifaa kisha uunganishe baadaye.",
    "Pair a Physical IoT Device": "Unganisha Kihisi",
    "Enter or QR-scan your ApiSense, Intelligent Hives scale, or PLIP serial code.":
      "Andika namba au skani QR ya Apisense, mzani wa Intelligent Hives au PLIP.",
    "Start Without Devices": "Anza Bila Kihisi",
    "Use manual hive records, browser sound screening, weather forecasts, and Ceba AI.":
      "Rekodi mizinga mwenyewe, kagua sauti ya mzinga kwenye simu, pata hali ya hewa na ushauri wa Ceba AI.",
    "Device Serial / Hardware ID *": "Namba ya Kifaa *",
    "e.g. VS-KBZ-001 or IH-SCALE-104": "k.m. VS-KBZ-001 au IH-SCALE-104",
    "Scan QR": "Skani QR",
    "Device Category": "Aina ya Kifaa",
    "ApiSense In-Hive IoT Device (Colony Health)":
      "Kihisi cha Apisense (Ndani ya Mzinga)",
    "Intelligent Hives Under-Hive Weight Scale":
      "Mzani wa Chini ya Mzinga (Intelligent Hives)",
    "PLIP In-Land Weather & Bloom Station":
      "Kituo cha Hali ya Hewa na Maua (PLIP)",
    "Device Label": "Jina la Kifaa",
    "e.g. Hive 001 VitalSensor": "k.m. Kihisi cha Mzinga 001",
    "Finishing Setup...": "Inakamilisha...",
    "Pair Device & Enter Dashboard": "Unganisha na Fungua Dashibodi",
    "Complete Setup & Enter Dashboard": "Kamilisha na Fungua Dashibodi",
    "Please enter your full name": "Tafadhali weka jina lako kamili",
    "Please enter your phone number": "Tafadhali weka namba yako ya simu",
    "Profile details saved!": "Taarifa zako zimehifadhiwa!",
    "Could not save details": "Imeshindwa kuhifadhi taarifa",
    "Please choose your occupation": "Tafadhali chagua kazi yako",
    "Please let us know where you heard about BeeYield":
      "Tafadhali tueleze uliposikia kuhusu BeeYield",
    "Please specify where you heard about BeeYield":
      "Tafadhali andika uliposikia kuhusu BeeYield",
    "Occupation saved! Next, set up your first apiary.":
      "Kazi yako imehifadhiwa! Sasa sajili shamba lako la kwanza la nyuki.",
    "Could not save your preferences": "Imeshindwa kuhifadhi chaguo lako",
    "Geolocation is not supported by your browser":
      "Simu au kivinjari chako hakiwezi kupata GPS",
    "Please enter an apiary name": "Tafadhali weka jina la shamba la nyuki",
    "Please enter a hive code (e.g. HIVE-001)":
      "Tafadhali weka namba ya mzinga (k.m. HIVE-001)",
    "Enter a harvest quantity in kg, or click Skip if you have not harvested yet":
      "Weka kiasi cha mavuno kwa kg, au bofya Ruka ikiwa bado hujavuna",
    "Setup complete! You can pair IoT devices anytime from the Devices tab.":
      "Umekamilisha! Unaweza kuunganisha vihisi wakati wowote kwenye ukurasa wa Vihisi.",
    "Please enter or scan your IoT device serial code":
      "Tafadhali andika au skani namba ya kihisi chako",
  },
  patterns: [
    // Greetings with farmer name (DashboardHomeView)
    {
      regex: /^Good Morning,\s*(.+)$/,
      replace: (m) => `Habari za Asubuhi, ${m[1]}`,
    },
    {
      regex: /^Good Afternoon,\s*(.+)$/,
      replace: (m) => `Habari za Mchana, ${m[1]}`,
    },
    {
      regex: /^Good Evening,\s*(.+)$/,
      replace: (m) => `Habari za Jioni, ${m[1]}`,
    },
    {
      regex: /^Welcome to BeeYield,\s*(.+)$/,
      replace: (m) => `Karibu BeeYield, ${m[1]}`,
    },

    // Search empty states (Header, ToolSidebar, CommandPalette)
    {
      regex: /^No view matches [“"](.+)[”"]\.$/,
      replace: (m) => `Hakuna ukurasa wenye jina “${m[1]}”.`,
    },
    {
      regex: /^No tool matches [“"](.+)[”"]\.$/,
      replace: (m) => `Hakuna huduma yenye jina “${m[1]}”.`,
    },
    {
      regex: /^No tool, apiary, or hive matches [“"](.+)[”"]\.$/,
      replace: (m) => `Hakuna huduma, shamba au mzinga wenye jina “${m[1]}”.`,
    },

    // Header / Workspace switchers
    {
      regex: /^(?:Log out|Logout|Sign Out)\s*\((.+)\)$/,
      replace: (m) => `Ondoka (${m[1]})`,
    },
    {
      regex: /^All Hives \((\d+)\)$/,
      replace: (m) => `Mizinga Yote (${m[1]})`,
    },
    {
      regex: /^Apiary:\s*(.+?)\s*·\s*Hive:\s*(.+)$/,
      replace: (m) => `Shamba: ${m[1]} · Mzinga: ${m[2]}`,
    },
    {
      regex: /^Apiary:\s*(.+)$/,
      replace: (m) => `Shamba: ${m[1]}`,
    },
    {
      regex: /^·\s*Hive:\s*(.+)$/,
      replace: (m) => `· Mzinga: ${m[1]}`,
    },
    {
      regex: /^(.+?)\s*·\s*(Active|Healthy|Queenless|Warning|Critical)$/,
      replace: (m) => {
        const statusMap: Record<string, string> = {
          Active: "Inafanya kazi",
          Healthy: "Afya Njema",
          Queenless: "Hakuna Malkia",
          Warning: "Tahadhari",
          Critical: "Hatari Kubwa",
        };
        return `${m[1]} · ${statusMap[m[2]] || m[2]}`;
      },
    },

    // DashboardHomeView KPIs & Counts
    {
      regex: /^(\d+)\s+IoT sensors? linked$/,
      replace: (m) =>
        m[1] === "1" ? "Kihisi 1 kimeunganishwa" : `Vihisi ${m[1]} vimeunganishwa`,
    },
    {
      regex: /^(\d+)\s+harvest logs? recorded$/,
      replace: (m) =>
        m[1] === "1"
          ? "Rekodi 1 ya mavuno"
          : `Rekodi ${m[1]} za mavuno`,
    },
    {
      regex: /^(\d+)\s+verified on ledger$/,
      replace: (m) => `${m[1]} zimethibitishwa`,
    },
    {
      regex: /^(\d+)\s+hives? monitored$/,
      replace: (m) =>
        m[1] === "1" ? "Mzinga 1 unafuatiliwa" : `Mizinga ${m[1]} inafuatiliwa`,
    },
    {
      regex: /^([\d.,]+)\s*kg recorded$/,
      replace: (m) => `kg ${m[1]} zimerekodiwa`,
    },
    {
      regex: /^Station\s*·\s*(.+)$/,
      replace: (m) => `Kituo · ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+Hives?$/,
      replace: (m) => (m[1] === "1" ? "Mzinga 1" : `Mizinga ${m[1]}`),
    },
    {
      regex: /^(\d+)\s+Flagged$/,
      replace: (m) => `${m[1]} Zenye Shida`,
    },
    {
      regex: /^(\d+)\s+Verified Colonies$/,
      replace: (m) => `Makundi ${m[1]} Yaliyothibitishwa`,
    },
    {
      regex: /^Diagnostic inspection ledger for\s+(.+)$/,
      replace: (m) => `Rekodi za ukaguzi wa ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+colonies in registry$/,
      replace: (m) => `Makundi ${m[1]} yaliyosajiliwa`,
    },
    {
      regex: /^(\d+)\s+inspection reports logged$/,
      replace: (m) => `Ripoti ${m[1]} za ukaguzi`,
    },
    {
      regex: /^(\d+)%\s+Optimal$/,
      replace: (m) => `${m[1]}% Hali Bora`,
    },
    {
      regex: /^(\d+)\s+of\s+(\d+)\s+inspections healthy$/,
      replace: (m) => `Ukaguzi ${m[1]} kati ya ${m[2]} una afya njema`,
    },
    {
      regex: /^([\d.]+)\s+Mites?$/,
      replace: (m) => `Kupe ${m[1]}`,
    },
    {
      regex: /^([\d.]+)%\s+ILE\s*\((\d+)\s+mites?\)$/,
      replace: (m) => `Kiwango cha kupe ${m[1]}% (Kupe ${m[2]})`,
    },
    {
      regex: /^(\d+)\s+Mites?\s+Flagged$/,
      replace: (m) => `Kupe ${m[1]} Wameonekana`,
    },
    {
      regex: /^(\d+)\s+Frames\s*\((\d+)\s+Brood\s*\/\s*(\d+)\s+Honey\)$/,
      replace: (m) => `Masega ${m[1]} (${m[2]} Mabuu / ${m[3]} Asali)`,
    },
    {
      regex: /^(\d+)\s+Frames\s*\((\d+)\s+Brood\)$/,
      replace: (m) => `Masega ${m[1]} (${m[2]} Mabuu)`,
    },
    {
      regex: /^(\d+)\s+Frames$/,
      replace: (m) => `Masega ${m[1]}`,
    },
    {
      regex: /^Issue:\s*(.+)$/,
      replace: (m) => `Tatizo: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+active sites?$/,
      replace: (m) => (m[1] === "1" ? "Shamba 1 linafanya kazi" : `Mashamba ${m[1]} yanafanya kazi`),
    },
    {
      regex: /^(.+?)\s*·\s*Click to inspect colony$/,
      replace: (m) => `${m[1]} · Bofya kukagua mzinga`,
    },
    {
      regex: /^\+(\d+)\s+more$/,
      replace: (m) => `+${m[1]} zaidi`,
    },
    {
      regex: /^(\d+)\s+managed\s+(?:colony|colonies)$/,
      replace: (m) =>
        m[1] === "1"
          ? "Kundi 1 la nyuki"
          : `Makundi ${m[1]} ya nyuki`,
    },
    {
      regex: /^(\d+)\s+personal\s+(?:batch|batches)$/,
      replace: (m) => (m[1] === "1" ? "Mzigo 1 wako" : `Mizigo ${m[1]} yako`),
    },

    // ColonyCommandCenterSection
    {
      regex: /^(Healthy|Warning|Attention|Critical|Moderate|Stressed)\s*—\s*(\d+)\/100 Fused Colony Score$/,
      replace: (m) => {
        const statusMap: Record<string, string> = {
          Healthy: "Afya Njema",
          Warning: "Tahadhari",
          Attention: "Kagua Mapema",
          Critical: "Hatari Kubwa",
          Moderate: "Hali ya Wastani",
          Stressed: "Nyuki Wana Shida",
        };
        return `${statusMap[m[1]] || m[1]} — Afya ya Kundi ${m[2]}/100`;
      },
    },
    {
      regex: /^Cross-modal agreement:\s*(\d+)%$/,
      replace: (m) => `Uhakika wa vipimo vyote: ${m[1]}%`,
    },
    {
      regex: /^Hive-Air \((\d+)d\)$/,
      replace: (m) => `Hewa ya Mzinga (Siku ${m[1]})`,
    },
    {
      regex: /^Chalkbrood\s+(\d+)%\s*·\s*Nosema\s+(\d+)%$/,
      replace: (m) => `Ugonjwa wa Chaki ${m[1]}% · Nosema ${m[2]}%`,
    },
    {
      regex: /^Verify Scans \((\d+)\)$/,
      replace: (m) => `Thibitisha Ukaguzi (${m[1]})`,
    },
    {
      regex: /^Optimal flight\s+([\d.]+)[–-]([\d.]+)°C\s*·\s*Absconding risk$/,
      replace: (m) => `Joto bora la kuruka ${m[1]}–${m[2]}°C · Hatari ya nyuki kuhama`,
    },

    // NotificationsPopover
    {
      regex: /^(\d+)\s+new$/,
      replace: (m) => `${m[1]} mpya`,
    },
    {
      regex: /^Daily brief schedule \(([^)]+)\)$/,
      replace: (m) => `Ratiba ya taarifa ya leo (${m[1]})`,
    },
    {
      regex: /^Daily brief scheduled for\s+(.+)$/,
      replace: (m) => `Taarifa ya kila siku itatumwa saa ${m[1]}`,
    },
    {
      regex: /^Inspect\s+(.+?)\s+vitals and recent readings in Hive Health\.$/,
      replace: (m) => `Kagua vipimo vya ${m[1]} na taarifa za hivi karibuni kwenye Afya ya Mzinga.`,
    },
    {
      regex: /^CEBA AI Daily Update:\s*(.+)$/,
      replace: (m) => `Taarifa ya Leo ya Ceba AI: ${m[1]}`,
    },

    // Relative timestamps from date-fns formatDistanceToNow
    {
      regex: /^less than a minute ago$/i,
      replace: () => "chini ya dakika moja iliyopita",
    },
    {
      regex: /^1 minute ago$/i,
      replace: () => "dakika 1 iliyopita",
    },
    {
      regex: /^(\d+)\s+minutes ago$/i,
      replace: (m) => `dakika ${m[1]} zilizopita`,
    },
    {
      regex: /^(?:about\s+)?1 hour ago$/i,
      replace: () => "saa 1 iliyopita",
    },
    {
      regex: /^(?:about\s+)?(\d+)\s+hours ago$/i,
      replace: (m) => `saa ${m[1]} zilizopita`,
    },
    {
      regex: /^1 day ago$/i,
      replace: () => "siku 1 iliyopita",
    },
    {
      regex: /^(\d+)\s+days ago$/i,
      replace: (m) => `siku ${m[1]} zilizopita`,
    },
    {
      regex: /^(?:about\s+)?1 month ago$/i,
      replace: () => "mwezi 1 uliopita",
    },
    {
      regex: /^(?:about\s+)?(\d+)\s+months ago$/i,
      replace: (m) => `miezi ${m[1]} iliyopita`,
    },

    // BeeYieldOnboardingWizard dynamic strings
    {
      regex: /^New Account Setup\s*•\s*Step\s+(\d+)\s+of\s+(\d+)$/,
      replace: (m) => `Kuanza Akaunti Mpya • Hatua ${m[1]} ya ${m[2]}`,
    },
    {
      regex: /^Register a hive stand inside\s+(.+?)\.\s*You can add more hives anytime\.$/,
      replace: (m) =>
        `Sajili mzinga ndani ya ${m[1]}. Unaweza kuongeza mizinga mingine wakati wowote.`,
    },
    {
      regex: /^(\d+)\s+hive\(s\)\s+added$/,
      replace: (m) =>
        m[1] === "1" ? "Mzinga 1 umeongezwa" : `Mizinga ${m[1]} imeongezwa`,
    },
    {
      regex: /^(\d+)\s+batch\(es\)\s+logged$/,
      replace: (m) =>
        m[1] === "1" ? "Mzigo 1 umehifadhiwa" : `Mizigo ${m[1]} imehifadhiwa`,
    },
    {
      regex: /^50\/50 Bee Reserve \(([\d.]+)\s*kg left for bees\)$/,
      replace: (m) => `Akiba ya 50/50 kwa Nyuki (kg ${m[1]} zimeachiwa nyuki)`,
    },
    {
      regex: /^Apiary "(.+)" added!$/,
      replace: (m) => `Shamba la nyuki "${m[1]}" limeongezwa!`,
    },
    {
      regex: /^Hive\s+(.+)\s+added!$/,
      replace: (m) => `Mzinga ${m[1]} umeongezwa!`,
    },
    {
      regex: /^Batch\s+(.+?)\s*\(([\d.]+)\s*kg\)\s+logged!$/,
      replace: (m) => `Mzigo wa asali ${m[1]} (kg ${m[2]}) umehifadhiwa!`,
    },
    {
      regex: /^Scanned serial:\s*(.+)$/,
      replace: (m) => `Namba iliyoskaniwa: ${m[1]}`,
    },
    {
      regex: /^IoT device\s+(.+?)\s+paired\s*—\s*your BeeYield workspace is ready!$/,
      replace: (m) =>
        `Kihisi ${m[1]} kimeunganishwa — Dashibodi yako ya BeeYield iko tayari!`,
    },
    {
      regex: /^GPS synced to live location:\s*(.+)$/,
      replace: (m) => `GPS imeunganishwa na eneo lako: ${m[1]}`,
    },
    {
      regex: /^Apiary synced to live GPS:\s*(.+)$/,
      replace: (m) => `Shamba la nyuki limeunganishwa na GPS: ${m[1]}`,
    },
  ],
};
