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
    "Apiary Operations": "Shughuli za Mashamba ya Nyuki",
    "Dashboard Home": "Mwanzo — Ubao wa Udhibiti",
    "4-Modality Colony Command Center, weather & field alerts":
      "Kituo cha Udhibiti wa Makundi ya Nyuki cha Njia 4, hali ya hewa na tahadhari za shambani",
    "Ceba AI": "Msaidizi wa Ceba AI",
    "Apicultural copilot grounded in live telemetry & IPM":
      "Mshauri wa ufugaji nyuki anayetumia vipimo vya vihisi vya moja kwa moja na udhibiti shirikishi wa wadudu (IPM)",
    "Apiaries & Live Weather": "Mashamba ya Nyuki na Hali ya Hewa ya Moja kwa Moja",
    "Apiary stations, GPS sync & local weather windows":
      "Vituo vya mashamba ya nyuki, uunganishaji wa GPS na vipindi vya hali ya hewa ya eneo",
    "Weather & Agri-Forecast": "Hali ya Hewa na Utabiri wa Kilimo",
    "5-day forecast, 24h curve, UV, wind compass, AQI & crop spray windows":
      "Utabiri wa siku 5, mwenendo wa saa 24, miale ya UV, dira ya upepo, ubora wa hewa (AQI) na muda salama wa kunyunyizia mazao",
    "Hives & Colonies": "Mizinga na Makundi ya Nyuki",
    "Colony registry, strength grading & hive telemetry":
      "Sajili ya makundi ya nyuki, tathmini ya nguvu ya kundi na vipimo vya mzinga",
    "Inspections & Diagnostics": "Ukaguzi na Uchunguzi wa Mizinga",
    "Physical brood checks, FrameSense flags & audit logs":
      "Ukaguzi wa moja kwa moja wa kizazi, alama za FrameSense na kumbukumbu za ukaguzi",
    "Harvest Logs & Verification": "Kumbukumbu za Mavuno na Uthibitishaji",
    "Honey harvests, batches & HoneyTrace QR readiness":
      "Mavuno ya asali, shehena na utayari wa misimbo ya QR ya HoneyTrace",
    "My Tasks & Schedules": "Kazi Zangu na Ratiba",
    "Apiary work orders, seasonal schedules & reminders":
      "Ratiba za kazi za shamba la nyuki, mipango ya msimu na vikumbusho",

    "Diagnostics AI": "Uchunguzi wa Akili Bandia",
    "Image Analysis": "Uchambuzi wa Picha",
    "6-class bee & brood screening, Varroa detection & FrameSense":
      "Uchunguzi wa nyuki na kizazi katika makundi 6, utambuzi wa Kupe wa Varroa na FrameSense",
    "Sound Analysis": "Uchambuzi wa Sauti",
    "Edge sound queenless, swarming & colony stress analysis":
      "Uchambuzi wa sauti ya mzinga kubaini ukosefu wa Malkia, kuhama kwa kundi na msongo wa kundi la nyuki",
    "Varroa Tracker & Sim": "Ufuatiliaji na Kiigaji cha Kupe wa Varroa",
    "COLOSS 300-bee mite wash calculator & IPM growth model":
      "Kikokotoo cha kuosha nyuki 300 cha COLOSS na kielelezo cha ukuaji wa Kupe wa Varroa (IPM)",
    "Hive Health Scorecard": "Kadi ya Alama za Afya ya Mzinga",
    "Live sensor vitals, brood temperature & health index":
      "Vipimo muhimu vya vihisi vya moja kwa moja, halijoto ya kizazi na kiashiria cha afya",
    "Sensor Alerts": "Tahadhari za Vihisi",
    "Automated anomaly alerts & threshold triggers":
      "Tahadhari za kiotomatiki za hitilafu na viwango vilivyovukwa",

    "Yield & Pollination": "Mavuno na Uchavushaji",
    "Pollination Planner": "Mpangaji wa Uchavushaji",
    "Scientific stocking density, ROI & colony health gate":
      "Msongamano wa kisayansi wa mizinga, faida ya uwekezaji na kigezo cha afya ya kundi la nyuki",
    "Precision Pollination Grid": "Gridi ya Uchavushaji Sahihi",
    "Sub-block coverage drilldown & spatial saturation":
      "Uchambuzi wa kina wa usambazaji katika vitalu vidogo na ueneaji wa uchavushaji",
    "Pollination Calcs": "Vikokotoo vya Uchavushaji",
    "Scientific pollination stocking density, yield proof & ROI calculators":
      "Vikokotoo vya kisayansi vya msongamano wa mizinga, uthibitisho wa mavuno na faida ya uwekezaji",
    "Harvest & Yield Projection": "Makadirio ya Mavuno na Uzalishaji",
    "Unified realistic harvest calculator, mortality/anomaly adjustments & annual yield forecasting":
      "Kikokotoo halisi cha mavuno, marekebisho ya vifo au hitilafu na utabiri wa mavuno ya mwaka",
    "Pollination Data & Charts": "Takwimu na Michoro ya Uchavushaji",
    "Empirical crop pollination benchmarks, charts & stocking density (PSI)":
      "Viwango halisi vya uchavushaji wa mazao, michoro na msongamano wa mizinga (PSI)",
    "Performance Optimizer (HPA)": "Kiboreshaji cha Mizinga kwa Ekari (HPA)",
    "Tree-density & colony-grade hives-per-acre optimizer":
      "Kiboreshaji cha idadi ya mizinga kwa ekari kulingana na msongamano wa miti na daraja la kundi la nyuki",
    "Pollination Audit Reports": "Ripoti za Ukaguzi wa Uchavushaji",
    "Verification certificates, Bee-Hours SLA alerts & PDF/CSV export":
      "Vyeti vya uthibitisho, tahadhari za Saa za Nyuki (SLA) na upakuaji wa PDF/CSV",

    "Bloom & Flight": "Kuchanua kwa Maua na Kuruka kwa Nyuki",
    "Hive Placement Map": "Ramani ya Uwekaji wa Mizinga",
    "GPS hive drop placement & decay radius coverage":
      "Uwekaji wa mizinga kwa GPS na wigo wa eneo la uchavushaji",
    "Forage Zones & Floral Resources": "Maeneo ya Malisho ya Nyuki na Maua",
    "Customer-scoped forage radii & apiary floral zones":
      "Wigo wa malisho ya nyuki na maeneo ya maua ya shamba la nyuki",
    "Flight Map & Activity Hub": "Ramani ya Kuruka na Kituo cha Shughuli za Nyuki",
    "Live aerial range, IoT bee crossings, VPM entrance counter & 7-day BFH forecast":
      "Masafa ya kuruka angani, mwenendo wa nyuki wa vihisi, kihesabu cha lango (VPM) na utabiri wa siku 7 wa saa za kuruka",
    "Bloom Phenology": "Hatua za Kuchanua kwa Maua",
    "Crop anthesis synchrony & GDD bloom tracking":
      "Uwiano wa kuchanua kwa maua ya mazao na ufuatiliaji wa joto la ukuaji (GDD)",

    "Business & System": "Biashara na Mfumo",
    "Reports & Exports": "Ripoti na Upakuaji",
    "Export CSV, PDF & audit packs for apiaries and harvests":
      "Pakua faili za CSV, PDF na vifurushi vya ukaguzi wa mashamba ya nyuki na mavuno",
    "Labels & QR Codes": "Lebo na Misimbo ya QR",
    "HoneyTrace QR jar labels & batch provenance cards":
      "Lebo za chupa zenye QR ya HoneyTrace na kadi za asili ya shehena",
    "Integrations (Shopify, QuickBooks, eTIMS)":
      "Viunganishi (Shopify, QuickBooks, eTIMS)",
    "Connect commerce, accounting & tax compliance tools":
      "Unganisha mifumo ya biashara, uhasibu na ulipaji kodi",
    "Support & Tickets": "Msaada wa Kiufundi na Maombi",
    "Get technical or agronomic help from BeeYield":
      "Pata msaada wa kiufundi au ushauri wa kilimo kutoka BeeYield",
    "Settings — Control Center": "Mipangilio — Kituo cha Udhibiti",
    "Account, notifications, briefings & workspace config":
      "Akaunti, arifa, muhtasari wa kila siku na mipangilio ya eneo la kazi",

    // ── BeeYieldDashboard.tsx ──
    "Loading tool workspace...": "Inapakia eneo la kazi...",
    "Loading...": "Inapakia...",
    "BeeYield Dashboard": "Ubao wa Udhibiti wa BeeYield",
    "Dashboard": "Ubao wa Udhibiti",
    "Operational OS": "Mfumo wa Uendeshaji",
    "Sign in to continue": "Ingia ili kuendelea",
    "You need an account to access the BeeYield Dashboard.":
      "Unahitaji akaunti ili kufungua Ubao wa Udhibiti wa BeeYield.",
    "Sign in": "Ingia",
    "Back home": "Rudi Mwanzo",

    // ── DashboardHeader.tsx ──
    "Beekeeper": "Mfugaji Nyuki",
    "Open BeeYield Dashboard Menu": "Fungua Menyu ya Ubao wa Udhibiti wa BeeYield",
    "Ceba AI Tools & Views Directory": "Orodha ya Zana na Kurasa za Ceba AI",
    "Search tools & views...": "Tafuta zana na kurasa...",
    "Search tools & views": "Tafuta zana na kurasa",
    "Active workspace apiary": "Shamba la nyuki linalotumika sasa",
    "Active workspace hive": "Mzinga unaotumika sasa",
    "Open Hive Health & AI Telemetry": "Fungua Afya ya Mzinga na Vipimo vya Akili Bandia",
    "Offline": "Bila Mtandao",
    "AI ONNX Live": "Akili Bandia (ONNX) Hai",
    "AI Ready": "Akili Bandia Tayari",
    "Open Command Palette": "Fungua Dirisha la Utafutaji wa Haraka",
    "Jump to any tool, apiary, or hive (Ctrl+K)":
      "Nenda haraka kwenye zana, shamba la nyuki au mzinga wowote (Ctrl+K)",
    "Quick jump...": "Nenda haraka...",
    "Switch dashboard language": "Badilisha lugha ya ubao wa udhibiti",
    "Switch language (English / Kiswahili / Suomi)":
      "Badilisha lugha (English / Kiswahili / Suomi)",
    "Create new record": "Unda rekodi mpya",
    "Create new record (Add Hive Colony or Add Apiary Site)":
      "Unda rekodi mpya (Ongeza Kundi la Nyuki au Shamba la Nyuki)",
    "New Record": "Rekodi Mpya",
    "Switch language between English and Kiswahili":
      "Badilisha lugha kati ya Kiingereza na Kiswahili",
    "User profile and account settings": "Wasifu wa mtumiaji na mipangilio ya akaunti",
    "Click to change avatar or upload photo":
      "Bofya kubadilisha picha ya wasifu au kupakia picha mpya",
    "Owner": "Mmiliki",
    "Verified Apiary Owner": "Mmiliki Aliyethibitishwa wa Shamba la Nyuki",
    "Change Avatar / Photo": "Badilisha Picha ya Wasifu",
    "Choose avatar or upload portrait": "Chagua ishara au pakia picha yako",
    "Language & Units": "Lugha na Vipimo",
    "Settings & Profile": "Mipangilio na Wasifu",
    "Apiary controls & security": "Udhibiti wa shamba la nyuki na usalama",
    "Location microclimates & hives": "Hali ya hewa ya eneo na mizinga",
    "Documentation & help desk": "Miongozo na dawati la msaada",
    "Appearance": "Mwonekano",
    "🌙 Dark Mode": "🌙 Hali ya Giza",
    "☀️ Light Mode": "☀️ Hali ya Mwanga",
    "Sign Out": "Ondoka",
    "End active session securely": "Maliza kipindi cha sasa kwa usalama",
    "CEBA AI apiary & weather briefing added to notifications":
      "Muhtasari wa Ceba AI wa shamba la nyuki na hali ya hewa umeongezwa kwenye arifa",
    "Could not generate CEBA AI update": "Haikuweza kutengeneza taarifa ya Ceba AI",

    // ── DashboardLayout.tsx & DashboardSidebar.tsx & ToolSidebar.tsx ──
    "Operational Intelligence OS": "Mfumo wa Uendeshaji na Uchambuzi",
    "WORKSPACE": "ENEO LA KAZI",
    "Synchronized": "Imesawazishwa",
    "Preferences": "Mapendeleo",
    "© 2026 BeeYield Dashboard Platform": "© 2026 Jukwaa la Ubao wa Udhibiti wa BeeYield",
    "Logged in": "Umeingia",
    "Close tools": "Funga zana",
    "Close menu": "Funga menyu",
    "Search tools": "Tafuta zana",

    // ── DashboardCommandPalette.tsx ──
    "Switch Active Apiary": "Badilisha Shamba la Nyuki Linalotumika",
    "Set as active workspace apiary": "Weka kama shamba la nyuki linalotumika",
    "Focus Hive Colony": "Chagua Kundi la Nyuki la Mzinga",
    "Managed Apiary": "Shamba la Nyuki Linalosimamiwa",
    "BeeYield Command Palette": "Dirisha la Amri za Haraka za BeeYield",
    "Jump to any BeeYield tool, apiary, or hive...":
      "Nenda kwenye zana, shamba la nyuki au mzinga wowote wa BeeYield...",
    "Search tools, apiaries, and hives": "Tafuta zana, mashamba ya nyuki na mizinga",
    "Close command palette": "Funga dirisha la utafutaji wa haraka",
    "Active": "Inafanya kazi",
    "↑↓ Navigate · ↵ Open · Esc Close": "↑↓ Sogeza · ↵ Fungua · Esc Funga",
    "All Apiaries": "Mashamba Yote ya Nyuki",

    // ── DashboardHomeView.tsx ──
    "Apiary Owner": "Mmiliki wa Shamba la Nyuki",
    "Apiary Beekeeper": "Mfugaji Nyuki wa Shamba",
    "Beekeeper Workspace": "Eneo la Kazi la Mfugaji Nyuki",
    "Good Morning": "Habari za Asubuhi",
    "Good Afternoon": "Habari za Mchana",
    "Good Evening": "Habari za Jioni",
    "BeeYield AI Dashboard": "Ubao wa Udhibiti wa BeeYield AI",
    "Live Colony Data, Microclimate Weather & Precision Apiculture OS":
      "Takwimu za Moja kwa Moja za Makundi ya Nyuki, Hali ya Hewa ya Eneo na Mfumo wa Ufugaji Nyuki Sahihi",
    "Add Diagnostic": "Ongeza Ukaguzi",
    "Apiary Stations": "Vituo vya Mashamba ya Nyuki",
    "Pollination": "Uchavushaji",
    "Apiaries": "Mashamba ya Nyuki",
    "Active Station": "Kituo Kinachofanya Kazi",
    "Register your first apiary": "Sajili shamba lako la kwanza la nyuki",
    "Managed Hives": "Mizinga Inayosimamiwa",
    "Certified Yield": "Mavuno Yaliyothibitishwa",
    "My Batches": "Shehena Zangu",
    "No batches logged yet": "Hakuna shehena zilizorekodiwa bado",
    "Local Apiary": "Shamba la Nyuki la Eneo",
    "Apiary Station": "Kituo cha Shamba la Nyuki",
    "Add coordinates or click Sync GPS": "Weka majira ya GPS au bofya Sawazisha GPS",
    "Select apiary": "Chagua shamba la nyuki",
    "Apiary Location": "Eneo la Shamba la Nyuki",
    "Managed Colonies": "Makundi ya Nyuki Yanayosimamiwa",
    "Biosecurity": "Usalama wa Kibiolojia",
    "Verified Optimal": "Imethibitishwa — Hali Bora",
    "Awaiting Audit": "Inasubiri Ukaguzi",
    "Primary Flora": "Mimea Mikuu ya Malisho",
    "Inspect Hives": "Kagua Mizinga",
    "Stations": "Vituo",
    "Operational Workflows": "Mtiririko wa Kazi za Kila Siku",
    "Jump directly into inspections, AI diagnostics, traceability, or field telemetry":
      "Nenda moja kwa moja kwenye ukaguzi, uchunguzi wa Akili Bandia, ufuatiliaji wa asali au vipimo vya shambani",
    "Hive Inspections": "Ukaguzi wa Mizinga",
    "GPS & live weather": "GPS na hali ya hewa ya sasa",
    "Colony Inventory": "Orodha ya Makundi ya Nyuki",
    "Strength & frames": "Nguvu ya kundi na masega",
    "Harvest Batches": "Shehena za Mavuno",
    "HoneyTrace QR": "Misimbo ya QR ya HoneyTrace",
    "Batch verification": "Uthibitishaji wa shehena",
    "Ceba AI Copilot": "Msaidizi wa Ceba AI",
    "EN / Kiswahili advisor": "Mshauri kwa Kiingereza / Kiswahili",
    "Comb & mite scan": "Uchunguzi wa sega la asali na kupe",
    "Edge sound check": "Ukaguzi wa sauti ya mzinga",
    "Hive Inspections & Colony Diagnostics": "Ukaguzi wa Mizinga na Uchunguzi wa Makundi ya Nyuki",
    "Full Ledger": "Daftari Kamili",
    "Monitored Colonies": "Makundi Yanayofuatiliwa",
    "Colony Health": "Afya ya Kundi la Nyuki",
    "Awaiting physical inspection audit": "Inasubiri ukaguzi wa moja kwa moja wa mzinga",
    "Colonies with Issues": "Makundi Yenye Changamoto",
    "0 Flagged": "0 Zilizotiwa Alama",
    "No health issues reported": "Hakuna matatizo ya kiafya yaliyoripotiwa",
    "Requires beekeeper review": "Inahitaji ukaguzi wa mfugaji nyuki",
    "Zero brood diseases observed": "Hakuna magonjwa ya kizazi yaliyobainika",
    "Avg Varroa Load": "Wastani wa Kupe wa Varroa",
    "No mite diagnostics logged": "Hakuna vipimo vya kupe vilivyorekodiwa",
    "<1.0% safe biological threshold": "Chini ya kiwango salama cha <1.0%",
    "No tests logged": "Hakuna vipimo vilivyorekodiwa",
    "Recent Colony Health Diagnostics": "Uchunguzi wa Hivi Karibuni wa Afya ya Makundi",
    "Live inspection reports": "Ripoti za moja kwa moja za ukaguzi",
    "Colony": "Kundi la Nyuki",
    "Healthy": "Afya Njema",
    "Critical": "Hatari Kuu",
    "Flagged Issue": "Tatizo Limetiwa Alama",
    "Warning": "Tahadhari",
    "Recent": "Hivi karibuni",
    "Active Laying Queen": "Malkia Anayetaga Mayai",
    "Queen Not Sighted": "Malkia Hajaonekana",
    "Queen Cells Spotted": "Vijumba vya Malkia Vimeonekana",
    "FrameSense Scanned": "Imekaguliwa na FrameSense",
    "None Detected": "Hakuna Kilichogunduliwa",
    "Not Tested": "Haijapimwa",
    "Setup:": "Mpangilio:",
    "Queen:": "Malkia:",
    "Varroa / Pests:": "Kupe wa Varroa / Wadudu:",
    "Inspect →": "Kagua →",
    "No Colony Health Diagnostics Logged Yet":
      "Hakuna Uchunguzi wa Afya ya Kundi Uliorekodiwa Bado",
    "Physical hive inspections and FrameSense scans recorded for your colonies will appear here automatically.":
      "Ukaguzi wa moja kwa moja wa mizinga na uchambuzi wa FrameSense uliorekodiwa kwa makundi yako utaonekana hapa kiotomatiki.",
    "Log First Hive Inspection": "Rekodi Ukaguzi wa Kwanza wa Mzinga",
    "View": "Tazama",
    "Live GPS": "GPS Hai",
    "Location recorded": "Eneo limerekodiwa",
    "Colonies": "Makundi ya Nyuki",
    "Inspect all →": "Kagua yote →",
    "0 hives mapped": "Mizinga 0 imewekwa kwenye ramani",
    "+ Deploy Colony": "+ Weka Kundi la Nyuki",
    "No apiaries registered yet": "Hakuna mashamba ya nyuki yaliyosajiliwa bado",
    "+ Create First Apiary": "+ Sajili Shamba la Kwanza la Nyuki",
    "Hives": "Mizinga",
    "Open": "Fungua",
    "No colonies added yet": "Hakuna makundi ya nyuki yaliyoongezwa bado",
    "+ Register First Hive": "+ Sajili Mzinga wa Kwanza",
    "Traceability Batches": "Shehena za Ufuatiliaji",
    "Raw Honey": "Asali Mbichi",
    "No traceability batches logged yet": "Hakuna shehena za ufuatiliaji zilizorekodiwa bado",
    "+ Create Batch from Harvest": "+ Unda Shehena Kutoka Mavuno",
    "Geolocation is not supported by your browser.":
      "Kivinjari chako hakitumii huduma ya GPS.",
    "Live weather & agriculture forecast synced from WeatherAPI":
      "Hali ya hewa ya moja kwa moja na utabiri wa kilimo vimesawazishwa kutoka WeatherAPI",

    // ── ColonyCommandCenterSection.tsx ──
    "4-Modality Colony Command Center": "Kituo cha Udhibiti wa Kundi la Nyuki (Njia 4)",
    "Awaiting Modality Telemetry or Field Scans":
      "Inasubiri Vipimo vya Vihisi au Uchunguzi wa Shambani",
    "Image Analysis Active": "Uchambuzi wa Picha Unafanya Kazi",
    "Image Analysis No Scan": "Uchambuzi wa Picha: Hakuna Picha",
    "Sound Analysis Active": "Uchambuzi wa Sauti Unafanya Kazi",
    "Sound Analysis No Scan": "Uchambuzi wa Sauti: Hakuna Rekodi",
    "Hive-Air (No IoT)": "Hewa ya Mzinga (Hakuna Kihisi)",
    "Run an Image Analysis frame photo scan, a 10-second Sound Analysis check, or sync an ApiSense sensor to generate a corroborated cross-modal colony verdict.":
      "Fanya uchambuzi wa picha ya sega, rekodi sauti ya sekunde 10, au unganisha kihisi cha Apisense ili kupata tathmini kamili ya afya ya kundi la nyuki.",
    "Morning Brief (Ceba AI)": "Muhtasari wa Asubuhi (Ceba AI)",
    "Active Signals:": "Ishara Zinazoonekana:",
    "Log Physical Check": "Rekodi Ukaguzi wa Moja kwa Moja",
    "Open Pollination Planner": "Fungua Mpangaji wa Uchavushaji",

    // ── FirstStepsBanner.tsx ──
    "Dismiss getting started guide": "Funga mwongozo wa kuanza",
    "Getting Started": "Mwongozo wa Kuanza",
    "Welcome to BeeYield": "Karibu BeeYield",
    "Set up your apiaries, sync live GPS microclimate weather, and monitor your colonies in real time.":
      "Sajili mashamba yako ya nyuki, unganisha hali ya hewa ya GPS ya moja kwa moja, na fuatilia makundi yako ya nyuki muda wote.",
    "Apiaries & Weather": "Mashamba na Hali ya Hewa",
    "IoT & Health": "Vihisi na Afya",
    "Pollination Data": "Takwimu za Uchavushaji",
    "Support": "Msaada",
    "Settings": "Mipangilio",

    // ── NotificationsPopover.tsx ──
    "Daily Brief": "Muhtasari wa Kila Siku",
    "Weather & Flight": "Hali ya Hewa na Kuruka",
    "Bloom & Spray": "Maua na Unyunyiziaji",
    "Colony Signal": "Ishara ya Kundi la Nyuki",
    "Sensor Alert": "Tahadhari ya Kihisi",
    "Update": "Taarifa Mpya",
    "Attention": "Umakini Unahitajika",
    "Critical Sensor Alert": "Tahadhari Kuu ya Kihisi",
    "Hive Sensor Alert": "Tahadhari ya Kihisi cha Mzinga",
    "Open Hive Health to verify the affected colony's sensor readings.":
      "Fungua Afya ya Mzinga ili kuthibitisha vipimo vya vihisi vya kundi lililoathiriwa.",
    "Check brood temperature, humidity, and weight trend before opening the hive.":
      "Kagua halijoto ya kizazi, unyevunyevu na mwenendo wa uzito kabla ya kufungua mzinga.",
    "Notifications": "Arifa",
    "All notifications": "Arifa zote",
    "Flight": "Kuruka kwa Nyuki",
    "Weather": "Hali ya Hewa",
    "Needs GPS": "Inahitaji GPS",
    "Temp": "Halijoto",
    "Wind": "Upepo",
    "Humidity": "Unyevunyevu",
    "Recommended today": "Inayopendekezwa leo",
    "Open a short question in Ceba AI": "Fungua swali fupi katika Ceba AI",
    "Ask Ceba": "Uliza Ceba",
    "Mark all as read": "Weka zote kuwa zimesomwa",
    "Read all": "Soma zote",
    "Configure daily brief schedule": "Panga ratiba ya muhtasari wa kila siku",
    "All": "Zote",
    "Unread": "Zisizosomwa",
    "Sensors": "Vihisi",
    "Daily brief": "Muhtasari wa siku",
    "Updating": "Inasasisha",
    "Refresh": "Onyesha Upya",
    "Details": "Maelezo",
    "Dismiss notification": "Ondoa arifa",
    "Dismiss": "Ondoa",
    "You're all caught up": "Umesoma arifa zote",
    "All systems optimal": "Mifumo yote iko katika hali bora",
    "No unread colony alerts or daily briefings right now.":
      "Hakuna tahadhari za makundi au muhtasari wa siku ambao haujasomwa kwa sasa.",
    "Refresh your daily brief anytime for live weather and colony checks.":
      "Sasisha muhtasari wako wa kila siku wakati wowote upate hali ya hewa ya moja kwa moja na tathmini ya makundi.",
    "Refreshing...": "Inasasisha...",
    "Refresh daily brief": "Sasisha muhtasari wa siku",
    "Alert rules & history": "Kanuni za tahadhari na historia",
    "Refresh brief": "Sasisha muhtasari",

    // ── BeeYieldOnboardingWizard.tsx ──
    "United States": "Marekani",
    "United Kingdom": "Uingereza",
    "South Africa": "Afrika Kusini",
    "Germany": "Ujerumani",
    "Other": "Nyingine",
    "Farmer": "Mkulima",
    "Grow mango, citrus, sunflower, beans, orchards, or mixed crops":
      "Lima maembe, machungwa, alizeti, maharagwe, bustani za matunda au mazao mchanganyiko",
    "Apiarist": "Mfugaji Nyuki",
    "Manage beehives, colony health, inspections, and honey production":
      "Simamia mizinga, afya ya makundi ya nyuki, ukaguzi na uzalishaji wa asali",
    "Provide or book precision pollination services and bloom hive placements":
      "Toa au weka huduma za uchavushaji sahihi na uwekaji wa mizinga wakati wa kuchanua kwa maua",
    "Google Search": "Utafutaji wa Google",
    "Social Media (LinkedIn / X / Instagram / Facebook)":
      "Mitandao ya Kijamii (LinkedIn / X / Instagram / Facebook)",
    "Fellow Farmer or Beekeeper": "Mkulima au Mfugaji Nyuki Mwenzangu",
    "Agricultural Event / Field Day / Co-op":
      "Maonesho ya Kilimo / Siku ya Shamba / Ushirika",
    "ApiSense / Intelligent Hives Partner": "Mshirika wa Apisense / Intelligent Hives",
    "Blog, Press, or News Article": "Blogu, Vyombo vya Habari au Makala",
    "Your Details": "Taarifa Zako",
    "Occupation": "Kazi Yako",
    "Add Apiary": "Ongeza Shamba la Nyuki",
    "Apiary": "Shamba la Nyuki",
    "Add Hive": "Ongeza Mzinga",
    "Hive": "Mzinga",
    "Harvests & Batches": "Mavuno na Shehena",
    "Harvests": "Mavuno",
    "IoT Device": "Kifaa cha Vihisi (IoT)",
    "Device": "Kifaa",
    "Scan IoT Device QR / Barcode": "Skani Msimbo wa QR / Mstari wa Kifaa cha Vihisi",
    "Point your camera at the label on your device":
      "Elekeza kamera yako kwenye lebo iliyo kwenye kifaa chako",
    "Set up your profile, tell us how you work with bees or crops, and add your apiary, hives, harvest batches, and IoT devices.":
      "Kamilisha wasifu wako, tueleze unavyofanya kazi na nyuki au mazao, kisha ongeza shamba lako la nyuki, mizinga, shehena za mavuno na vifaa vya vihisi.",
    "1. Tell us about yourself": "1. Tueleze kukuhusu",
    "Confirm your name, phone number, and location so your workspace and Ceba AI are tailored to your area.":
      "Thibitisha jina lako, namba ya simu na eneo lako ili eneo lako la kazi na Ceba AI viendane na mazingira yako.",
    "Full Name *": "Jina Kamili *",
    "Your full name": "Jina lako kamili",
    "Phone Number *": "Namba ya Simu *",
    "e.g. +254 712 345 678": "k.m. +254 712 345 678",
    "Country *": "Nchi *",
    "County / City / Region *": "Kaunti / Jiji / Mkoa *",
    "e.g. Your county or region": "k.m. Kaunti au mkoa wako",
    "Farm, Apiary, or Organization Name (optional)":
      "Jina la Shamba, Shamba la Nyuki au Taasisi (si lazima)",
    "Farm, apiary, or organization name": "Jina la shamba, shamba la nyuki au taasisi",
    "Brief Details / Goals with BeeYield (optional)":
      "Maelezo Mafupi / Malengo Yako na BeeYield (si lazima)",
    "e.g. Tracking 15 hives, mango orchard pollination, or batch-traceable honey...":
      "k.m. Kufuatilia mizinga 15, uchavushaji wa bustani ya maembe, au ufuatiliaji wa shehena za asali...",
    "Saving...": "Inahifadhi...",
    "Continue to Occupation": "Endelea kwenye Kazi Yako",
    "2. Your occupation & where you heard about BeeYield":
      "2. Kazi yako na uliposikia kuhusu BeeYield",
    "Select your primary occupation — Farmer, Apiarist, or Pollination — so your dashboard and BeeYield team can support your work.":
      "Chagua shughuli yako kuu — Mkulima, Mfugaji Nyuki, au Uchavushaji — ili ubao wako wa udhibiti na timu ya BeeYield wakuhudumie vyema.",
    "User Occupation *": "Kazi ya Mtumiaji *",
    "Where did you hear about BeeYield? *": "Ulisikia wapi kuhusu BeeYield? *",
    "Tell us how you found BeeYield...": "Tueleze ulivyopata kujua BeeYield...",
    "Back": "Rudi Nyuma",
    "Continue to Add Apiary": "Endelea Kuongeza Shamba la Nyuki",
    "3. Register your first apiary": "3. Sajili shamba lako la kwanza la nyuki",
    "Add your farm or apiary site so BeeYield can track local weather, foraging windows, and hives.":
      "Ongeza shamba lako au eneo la mizinga ili BeeYield ifuatilie hali ya hewa ya eneo, vipindi vya malisho ya nyuki na mizinga.",
    "Auto GPS": "Pata GPS Kiotomatiki",
    "Apiary Name *": "Jina la Shamba la Nyuki *",
    "e.g. North Orchard Apiary": "k.m. Shamba la Nyuki la Bustani ya Kaskazini",
    "Location / Town *": "Mahali / Mji *",
    "e.g. Town, County or Region": "k.m. Mji, Kaunti au Mkoa",
    "Latitude": "Latitudo",
    "Longitude": "Longitudo",
    "Farm / Site Size (Acres)": "Ukubwa wa Shamba / Eneo (Ekari)",
    "Primary Forage / Crops": "Malisho Makuu ya Nyuki / Mazao",
    "e.g. Acacia, Mango, Citrus, Sunflower": "k.m. Mgunga, Embe, Mchungwa, Alizeti",
    "Skip for now": "Ruka kwa sasa",
    "Saving Apiary...": "Inahifadhi Shamba la Nyuki...",
    "Save Apiary & Add Hive": "Hifadhi Shamba na Ongeza Mzinga",
    "4. Add your first hive": "4. Ongeza mzinga wako wa kwanza",
    "Register a hive stand. You can add more hives anytime.":
      "Sajili mzinga wako. Unaweza kuongeza mizinga mingine wakati wowote.",
    "Hive Code *": "Msimbo wa Mzinga *",
    "e.g. HIVE-001": "k.m. HIVE-001",
    "Hive Type": "Aina ya Mzinga",
    "Langstroth 10-Frame": "Langstroth (Masega 10)",
    "Langstroth 8-Frame": "Langstroth (Masega 8)",
    "Kenyan Top-Bar (KTBH)": "Mzinga wa Paa la Juu wa Kenya (KTBH)",
    "Traditional Log Hive": "Mzinga wa Jadi wa Gogo",
    "Warré Hive": "Mzinga wa Warré",
    "Flow Hive": "Mzinga wa Flow Hive",
    "Brood Frames": "Masega ya Kizazi",
    "Honey Frames": "Masega ya Asali",
    "Bee Subspecies": "Aina ya Nyuki",
    "African Honey Bee (A. m. scutellata)": "Nyuki wa Asali wa Afrika (A. m. scutellata)",
    "Italian Honey Bee (A. m. ligustica)": "Nyuki wa Asali wa Italia (A. m. ligustica)",
    "Carniolan Honey Bee (A. m. carnica)": "Nyuki wa Asali wa Carniola (A. m. carnica)",
    "Buckfast Hybrid": "Nyuki Chotara wa Buckfast",
    "Stingless Bee (Meliponini)": "Nyuki Wasiouma (Meliponini)",
    "Active laying queen present": "Kuna Malkia anayetaga mayai",
    "Save & Add Another": "Hifadhi na Ongeza Mwingine",
    "Saving Hive...": "Inahifadhi Mzinga...",
    "Save Hive & Log Harvests": "Hifadhi Mzinga na Rekodi Mavuno",
    "5. Log your harvests & honey batches": "5. Rekodi mavuno na shehena zako za asali",
    "Record your latest honey harvest batch to enable QR traceability and yield tracking—or skip if you haven't harvested yet.":
      "Rekodi shehena yako ya hivi karibuni ya mavuno ya asali ili kuwezesha ufuatiliaji wa QR na mavuno—au ruka ikiwa bado hujavuna.",
    "Batch Code *": "Msimbo wa Shehena *",
    "e.g. BATCH-2026-01": "k.m. BATCH-2026-01",
    "Harvest Date *": "Tarehe ya Mavuno *",
    "Net Honey Harvested (kg) *": "Uzito Halisi wa Asali Iliyovunwa (kg) *",
    "Moisture Content (%)": "Kiwango cha Unyevunyevu (%)",
    "Honey Type / Floral Source": "Aina ya Asali / Chanzo cha Maua",
    "e.g. Raw Acacia, Mango Blossom, Citrus": "k.m. Asali Mbichi ya Mgunga, Maua ya Embe, Machungwa",
    "Skip (No harvest yet)": "Ruka (Bado sijavuna)",
    "Save & Add Batch": "Hifadhi na Ongeza Shehena",
    "Saving Batch...": "Inahifadhi Shehena...",
    "Save Batch & Continue to Device": "Hifadhi Shehena na Endelea kwenye Kifaa",
    "6. Connect an IoT device": "6. Unganisha kifaa cha vihisi (IoT)",
    "Pair an ApiSense in-hive IoT device, Intelligent Hives scale, or PLIP in-land station—or start manually and pair hardware later.":
      "Unganisha kihisi cha ndani ya mzinga cha Apisense, mzani wa Intelligent Hives, au kituo cha PLIP—au anza kwa kurekodi mwenyewe kisha uunganishe vifaa baadaye.",
    "Pair a Physical IoT Device": "Unganisha Kifaa Halisi cha Vihisi (IoT)",
    "Enter or QR-scan your ApiSense, Intelligent Hives scale, or PLIP serial code.":
      "Weka au skani msimbo wa QR wa Apisense, mzani wa Intelligent Hives au PLIP.",
    "Start Without Devices": "Anza Bila Vifaa vya Vihisi",
    "Use manual hive records, browser sound screening, weather forecasts, and Ceba AI.":
      "Tumia kumbukumbu za mikono za mizinga, uchunguzi wa sauti kwenye kivinjari, utabiri wa hali ya hewa na Ceba AI.",
    "Device Serial / Hardware ID *": "Namba Tambulishi ya Kifaa (Serial ID) *",
    "e.g. VS-KBZ-001 or IH-SCALE-104": "k.m. VS-KBZ-001 au IH-SCALE-104",
    "Scan QR": "Skani QR",
    "Device Category": "Aina ya Kifaa",
    "ApiSense In-Hive IoT Device (Colony Health)":
      "Kihisi cha Ndani ya Mzinga cha Apisense (Afya ya Kundi)",
    "Intelligent Hives Under-Hive Weight Scale":
      "Mzani wa Chini ya Mzinga wa Intelligent Hives",
    "PLIP In-Land Weather & Bloom Station":
      "Kituo cha Nchi Kavu cha Hali ya Hewa na Maua cha PLIP",
    "Device Label": "Jina la Kifaa",
    "e.g. Hive 001 VitalSensor": "k.m. Mzinga 001 VitalSensor",
    "Finishing Setup...": "Inakamilisha Usanidi...",
    "Pair Device & Enter Dashboard": "Unganisha Kifaa na Ingia Ubaoni",
    "Complete Setup & Enter Dashboard": "Kamilisha Usanidi na Ingia Ubaoni",
    "Please enter your full name": "Tafadhali weka jina lako kamili",
    "Please enter your phone number": "Tafadhali weka namba yako ya simu",
    "Profile details saved!": "Taarifa za wasifu zimehifadhiwa!",
    "Could not save details": "Haikuweza kuhifadhi taarifa",
    "Please choose your occupation": "Tafadhali chagua kazi yako",
    "Please let us know where you heard about BeeYield":
      "Tafadhali tueleze uliposikia kuhusu BeeYield",
    "Please specify where you heard about BeeYield":
      "Tafadhali bainisha uliposikia kuhusu BeeYield",
    "Occupation saved! Next, set up your first apiary.":
      "Kazi yako imehifadhiwa! Sasa sajili shamba lako la kwanza la nyuki.",
    "Could not save your preferences": "Haikuweza kuhifadhi mapendeleo yako",
    "Geolocation is not supported by your browser":
      "Kivinjari chako hakitumii huduma ya GPS",
    "Please enter an apiary name": "Tafadhali weka jina la shamba la nyuki",
    "Please enter a hive code (e.g. HIVE-001)":
      "Tafadhali weka msimbo wa mzinga (k.m. HIVE-001)",
    "Enter a harvest quantity in kg, or click Skip if you have not harvested yet":
      "Weka kiasi cha mavuno kwa kg, au bofya Ruka ikiwa bado hujavuna",
    "Setup complete! You can pair IoT devices anytime from the Devices tab.":
      "Usanidi umekamilika! Unaweza kuunganisha vifaa vya vihisi wakati wowote kwenye sehemu ya Vifaa.",
    "Please enter or scan your IoT device serial code":
      "Tafadhali weka au skani namba tambulishi ya kifaa chako cha vihisi",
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
      replace: (m) => `Hakuna ukurasa unaolingana na “${m[1]}”.`,
    },
    {
      regex: /^No tool matches [“"](.+)[”"]\.$/,
      replace: (m) => `Hakuna zana inayolingana na “${m[1]}”.`,
    },
    {
      regex: /^No tool, apiary, or hive matches [“"](.+)[”"]\.$/,
      replace: (m) => `Hakuna zana, shamba la nyuki au mzinga unaolingana na “${m[1]}”.`,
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
      replace: (m) => `Shamba la Nyuki: ${m[1]} · Mzinga: ${m[2]}`,
    },
    {
      regex: /^Apiary:\s*(.+)$/,
      replace: (m) => `Shamba la Nyuki: ${m[1]}`,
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
          Queenless: "Haina Malkia",
          Warning: "Tahadhari",
          Critical: "Hatari Kuu",
        };
        return `${m[1]} · ${statusMap[m[2]] || m[2]}`;
      },
    },

    // DashboardHomeView KPIs & Counts
    {
      regex: /^(\d+)\s+IoT sensors? linked$/,
      replace: (m) =>
        m[1] === "1" ? "Kihisi 1 cha IoT kimeunganishwa" : `Vihisi ${m[1]} vya IoT vimeunganishwa`,
    },
    {
      regex: /^(\d+)\s+harvest logs? recorded$/,
      replace: (m) =>
        m[1] === "1"
          ? "Kumbukumbu 1 ya mavuno imerekodiwa"
          : `Kumbukumbu ${m[1]} za mavuno zimerekodiwa`,
    },
    {
      regex: /^(\d+)\s+verified on ledger$/,
      replace: (m) => `${m[1]} zimethibitishwa kwenye daftari`,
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
      replace: (m) => `${m[1]} Zilizotiwa Alama`,
    },
    {
      regex: /^(\d+)\s+Verified Colonies$/,
      replace: (m) => `Makundi ${m[1]} Yaliyothibitishwa`,
    },
    {
      regex: /^Diagnostic inspection ledger for\s+(.+)$/,
      replace: (m) => `Daftari la ukaguzi na uchunguzi kwa ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+colonies in registry$/,
      replace: (m) => `Makundi ${m[1]} ya nyuki kwenye sajili`,
    },
    {
      regex: /^(\d+)\s+inspection reports logged$/,
      replace: (m) => `Ripoti ${m[1]} za ukaguzi zimerekodiwa`,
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
      replace: (m) => `${m[1]}% ILE (Kupe ${m[2]})`,
    },
    {
      regex: /^(\d+)\s+Mites?\s+Flagged$/,
      replace: (m) => `Kupe ${m[1]} Wametiwa Alama`,
    },
    {
      regex: /^(\d+)\s+Frames\s*\((\d+)\s+Brood\s*\/\s*(\d+)\s+Honey\)$/,
      replace: (m) => `Masega ${m[1]} (${m[2]} Kizazi / ${m[3]} Asali)`,
    },
    {
      regex: /^(\d+)\s+Frames\s*\((\d+)\s+Brood\)$/,
      replace: (m) => `Masega ${m[1]} (${m[2]} Kizazi)`,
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
      replace: (m) => (m[1] === "1" ? "Kituo 1 kinachofanya kazi" : `Vituo ${m[1]} vinavyofanya kazi`),
    },
    {
      regex: /^(.+?)\s*·\s*Click to inspect colony$/,
      replace: (m) => `${m[1]} · Bofya kukagua kundi la nyuki`,
    },
    {
      regex: /^\+(\d+)\s+more$/,
      replace: (m) => `+${m[1]} zaidi`,
    },
    {
      regex: /^(\d+)\s+managed\s+(?:colony|colonies)$/,
      replace: (m) =>
        m[1] === "1"
          ? "Kundi 1 linalosimamiwa"
          : `Makundi ${m[1]} yanayosimamiwa`,
    },
    {
      regex: /^(\d+)\s+personal\s+(?:batch|batches)$/,
      replace: (m) => (m[1] === "1" ? "Shehena 1 binafsi" : `Shehena ${m[1]} binafsi`),
    },

    // ColonyCommandCenterSection
    {
      regex: /^(Healthy|Warning|Attention|Critical|Moderate|Stressed)\s*—\s*(\d+)\/100 Fused Colony Score$/,
      replace: (m) => {
        const statusMap: Record<string, string> = {
          Healthy: "Afya Njema",
          Warning: "Tahadhari",
          Attention: "Umakini Unahitajika",
          Critical: "Hatari Kuu",
          Moderate: "Wastani",
          Stressed: "Msongo wa Kundi",
        };
        return `${statusMap[m[1]] || m[1]} — Alama Jumuishi ya Kundi ${m[2]}/100`;
      },
    },
    {
      regex: /^Cross-modal agreement:\s*(\d+)%$/,
      replace: (m) => `Uwiano wa vyanzo vya uchunguzi: ${m[1]}%`,
    },
    {
      regex: /^Hive-Air \((\d+)d\)$/,
      replace: (m) => `Hewa ya Mzinga (Siku ${m[1]})`,
    },
    {
      regex: /^Chalkbrood\s+(\d+)%\s*·\s*Nosema\s+(\d+)%$/,
      replace: (m) => `Ugonjwa wa Chaki (Chalkbrood) ${m[1]}% · Nosema ${m[2]}%`,
    },
    {
      regex: /^Verify Scans \((\d+)\)$/,
      replace: (m) => `Thibitisha Uchunguzi (${m[1]})`,
    },
    {
      regex: /^Optimal flight\s+([\d.]+)[–-]([\d.]+)°C\s*·\s*Absconding risk$/,
      replace: (m) => `Halijoto bora ya kuruka ${m[1]}–${m[2]}°C · Hatari ya kutoroka kwa kundi`,
    },

    // NotificationsPopover
    {
      regex: /^(\d+)\s+new$/,
      replace: (m) => `${m[1]} mpya`,
    },
    {
      regex: /^Daily brief schedule \(([^)]+)\)$/,
      replace: (m) => `Ratiba ya muhtasari wa kila siku (${m[1]})`,
    },
    {
      regex: /^Daily brief scheduled for\s+(.+)$/,
      replace: (m) => `Muhtasari wa kila siku umepangwa saa ${m[1]}`,
    },
    {
      regex: /^Inspect\s+(.+?)\s+vitals and recent readings in Hive Health\.$/,
      replace: (m) => `Kagua vipimo muhimu vya ${m[1]} na data ya hivi karibuni katika Afya ya Mzinga.`,
    },
    {
      regex: /^CEBA AI Daily Update:\s*(.+)$/,
      replace: (m) => `Taarifa ya Kila Siku ya Ceba AI: ${m[1]}`,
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
      replace: () => "takriban saa 1 iliyopita",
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
      replace: (m) => `Usanidi wa Akaunti Mpya • Hatua ${m[1]} kati ya ${m[2]}`,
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
        m[1] === "1" ? "Shehena 1 imerekodiwa" : `Shehena ${m[1]} zimerekodiwa`,
    },
    {
      regex: /^50\/50 Bee Reserve \(([\d.]+)\s*kg left for bees\)$/,
      replace: (m) => `Hifadhi ya 50/50 kwa Nyuki (kg ${m[1]} zimeachiwa nyuki)`,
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
      replace: (m) => `Shehena ${m[1]} (kg ${m[2]}) imerekodiwa!`,
    },
    {
      regex: /^Scanned serial:\s*(.+)$/,
      replace: (m) => `Namba iliyoskaniwa: ${m[1]}`,
    },
    {
      regex: /^IoT device\s+(.+?)\s+paired\s*—\s*your BeeYield workspace is ready!$/,
      replace: (m) =>
        `Kifaa cha vihisi ${m[1]} kimeunganishwa — eneo lako la kazi la BeeYield liko tayari!`,
    },
    {
      regex: /^GPS synced to live location:\s*(.+)$/,
      replace: (m) => `GPS imesawazishwa na eneo la sasa: ${m[1]}`,
    },
    {
      regex: /^Apiary synced to live GPS:\s*(.+)$/,
      replace: (m) => `Shamba la nyuki limesawazishwa na GPS hai: ${m[1]}`,
    },
  ],
};
