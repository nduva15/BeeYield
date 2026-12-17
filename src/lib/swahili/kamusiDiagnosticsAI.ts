import type { SwahiliKamusiModule } from "./types";

/**
 * Kamusi ya Kiswahili Sanifu (BAKITA / TUKI) — Diagnostics, AI Vision, Bioacoustics,
 * Varroa IPM Simulator, Hive Health Scorecard, Sensor Alerts, Bee Diseases & Sync Timeline.
 *
 * Covers:
 * 1. BeeVisionCVLab.tsx
 * 2. BeeVisionDotCanvas.tsx (+ comb-cell-dot-overlay.ts)
 * 3. PhotoTriageView.tsx (+ beevision-offline-db.ts clinical disclosure)
 * 4. FrameSensePanel.tsx (+ framesense-engine.ts cell metadata)
 * 5. FrameSenseDotOverlay.tsx
 * 6. SoundAnalysis.tsx (+ bee-sound-model.ts MODEL_META)
 * 7. AcousticV3Extensions.tsx (+ bee-sound-ceba.ts triage questions)
 * 8. VarroaSimulator.tsx (+ varroaBiophysics.ts treatments, subspecies & strategies)
 * 9. HiveHealthDashboard.tsx
 * 10. AlertsPage.tsx (+ cebaNotificationPrompt.ts direct actions)
 * 11. BeeDiseasesPage.tsx
 * 12. SyncTimeline.tsx
 */
export const KAMUSI_DIAGNOSTICS_AI: SwahiliKamusiModule = {
  phrases: {
    // ── Shared & Common Actions / Badges ──────────────────────────────────
    "Hive": "Mzinga",
    "Unlinked Hive": "Mzinga Usiounganishwa",
    "Active Hive": "Mzinga Hai",
    "Primary Hive": "Mzinga Mkuu",
    "Unlabelled hive": "Mzinga usio na lebo",
    "Refresh": "Onyesha Upya",
    "Close": "Funga",
    "Cancel": "Ghairi",
    "Add": "Ongeza",
    "Edit": "Hariri",
    "Delete": "Futa",
    "Hide": "Ficha",
    "All": "Zote",
    "Yes": "Ndiyo",
    "No": "Hapana",
    "Unsure": "Sina Uhakika",
    "Confirmed": "Imethibitishwa",
    "False Alarm": "Tahadhari ya Uongo",
    "confirmed": "imethibitishwa",
    "false alarm": "tahadhari ya uongo",
    "unsure": "sina uhakika",
    "Synced": "Imesawazishwa",
    "Verified (Local)": "Imethibitishwa (Kifaa)",
    "Pending": "Inasubiri",
    "Sync Now": "Sawazisha Sasa",
    "Online": "Mtandaoni",
    "Offline Mode": "Hali Bila Mtandao",
    "Just now": "Hivi punde",
    "N/A": "Haipatikani",
    "None": "Hakuna",
    "Detected": "Imegunduliwa",
    "Healthy": "Mwenye Afya",
    "Queenless": "Hana Malkia",
    "Swarming": "Kuhama kwa Kundi",
    "Stressed": "Mwenye Msongo",
    "Inconclusive": "Haijathibitika",
    "Critical": "Hatari Kuu",
    "High": "Juu",
    "Moderate": "Wastani",
    "Medium": "Wastani",
    "Low": "Chini",
    "Attention": "Uangalifu",
    "Advisory": "Ushauri",
    "Status": "Hali",
    "Notes": "Maelezo",
    "Other": "Nyingine",
    "Ask Ceba": "Uliza Ceba",

    // ── 1. BeeVisionCVLab.tsx ─────────────────────────────────────────────
    "Image Analysis": "Uchambuzi wa Picha",
    "Varroa mites, Deformed Wing Virus (DWV), pollen foragers, wasps, brood health & hive-entrance tracking":
      "Kupe wa Varroa, Virusi vya Mabawa Yaliyopinda (DWV), nyuki wabeba chavua, nyigu, afya ya kizazi na ufuatiliaji wa mlango wa mzinga",
    "ML API Offline / Local Fallback": "Huduma ya ML Haipo Mtandaoni / Mfumo wa Ndani Unatumika",
    "Frame & Hive Scanner": "Kichanganuzi cha Sega na Mzinga",
    "BeeImage Crop Classifier": "Kipanga Aina cha Picha ya Nyuki Mmoja",
    "Entrance Video Tracker": "Kifuatiliaji cha Video ya Mlango wa Mzinga",
    "Upload Bee or Brood Frame Photo": "Pakia Picha ya Nyuki au Sega la Kizazi",
    "Dots + Boxes": "Nukta + Visanduku",
    "Dots Only": "Nukta Pekee",
    "Click to choose a bee, entrance, or brood frame photo":
      "Bonyeza kuchagua picha ya nyuki, mlango wa mzinga, au sega la kizazi",
    "Supports JPG, PNG, WebP up to 15 MB": "Inakubali JPG, PNG, WebP hadi MB 15",
    "Capture & Analyze Photo with Camera": "Piga na Uchambue Picha kwa Kamera",
    "All Apiaries (Optional)": "Mashamba Yote ya Nyuki (Hiari)",
    "Link to Hive (Optional)": "Unganisha na Mzinga (Hiari)",
    "Confidence Threshold": "Kiwango cha Chini cha Uhakika",
    "IoU Overlap": "Mwingiliano wa IoU",
    "Full Pipeline (YOLO + Health Classifier)": "Mchakato Kamili (YOLO + Kipanga Afya)",
    "Detection Only (YOLO)": "Utambuzi Pekee (YOLO)",
    "Whole-Image Health Only": "Afya ya Picha Nzima Pekee",
    "4-View TTA (Higher Accuracy)": "TTA ya Mionekano 4 (Usahihi wa Juu)",
    "Running CV Pipeline...": "Inaendesha uchambuzi wa picha...",
    "Analyze Hive Photo": "Chambua Picha ya Mzinga",
    "Failed to analyze image. You can queue this photo offline and retry later.":
      "Imeshindwa kuchambua picha. Unaweza kuihifadhi kwenye foleni bila mtandao na ujaribu tena baadaye.",
    "Save Photo to Offline Queue": "Hifadhi Picha kwenye Foleni Bila Mtandao",
    "Export Phase 2 JSONL": "Hamisha Faili ya JSONL (Awamu ya 2)",
    "Optional COLOSS 300-bee wash mites": "Hiari: Idadi ya kupe wa Varroa (kipimo cha COLOSS cha nyuki 300)",
    "Recent Hive Scan History": "Historia ya Hivi Karibuni ya Uchambuzi wa Mzinga",
    "Actionable Beekeeping Recommendations": "Mapendekezo ya Vitendo kwa Mfugaji wa Nyuki",
    "Color-coded dot markers for bees, hive & diseases will appear here":
      "Alama za nukta za rangi kwa nyuki, mzinga na magonjwa zitaonekana hapa",
    "Ceba AI Vision Copilot": "Msaidizi wa Picha wa Ceba AI",
    "Open Full Ceba AI Chat →": "Fungua Mazungumzo Kamili ya Ceba AI →",
    "Ask Ceba AI about these colored dots, Varroa treatment, or colony state...":
      "Uliza Ceba AI kuhusu nukta hizi za rangi, tiba ya Varroa, au hali ya kundi la nyuki...",
    "Health Score": "Alama ya Afya",
    "Detections": "Vilivyotambuliwa",
    "Latency": "Muda wa Uchakataji",
    "Disease & Pest Indicators": "Viashiria vya Magonjwa na Wadudu",
    "No Varroa, DWV, wasp, or brood disease indicators triggered above threshold.":
      "Hakuna viashiria vya Kupe wa Varroa, DWV, nyigu, au magonjwa ya kizazi vilivyovuka kiwango cha tahadhari.",
    "Single-Bee Health Classifier (BeeImage)": "Kipanga Afya ya Nyuki Mmoja (BeeImage)",
    "Best for close-up single-bee photos. Uses EfficientNetV2 / Swin / MobileNetV3 trained with class weighting and 4-view Test-Time Augmentation.":
      "Bora zaidi kwa picha za karibu za nyuki mmoja. Hutumia EfficientNetV2 / Swin / MobileNetV3 pamoja na TTA ya mionekano 4.",
    "Upload single-bee crop": "Pakia picha ya karibu ya nyuki mmoja",
    "Bee crop preview": "Mwonekano wa picha ya nyuki",
    "Enable 4-View Test-Time Augmentation (TTA)": "Washa TTA ya Mionekano 4 kwa Usahihi Zaidi",
    "Generate Grad-CAM Visual Explanation Heatmap": "Tengeneza Ramani ya Joto ya Maelezo ya Grad-CAM",
    "Classifying...": "Inapanga aina...",
    "Classify Bee Health": "Chunguza Afya ya Nyuki",
    "Crop classification failed. Check that services/ml-api is reachable.":
      "Uchambuzi wa picha ya nyuki umeshindwa. Hakikisha huduma ya ML API inapatikana.",
    "Class Confidence Breakdown": "Mgawanyo wa Uhakika kwa Kila Kundi",
    "Top Prediction": "Utabiri Mkuu",
    "Grad-CAM Attention Overlay": "Mwonekano wa Umakini wa Grad-CAM",
    "Grad-CAM explanation heatmap": "Ramani ya joto ya maelezo ya Grad-CAM",
    "Upload a bee image and run classification to inspect per-class probabilities.":
      "Pakia picha ya nyuki kisha endesha uchambuzi ili kuona uwezekano wa kila hali ya afya.",
    "BeeTrack v2.0 Scientific Entrance Tracker": "Kifuatiliaji cha Kisayansi cha Mlango wa Mzinga (BeeTrack v2.0)",
    "Extracts a contiguous Nyquist-rate burst (12–20 FPS) and runs ByteTrack + 8-state Kalman tracking with a hysteresis Virtual Entrance Gate to measure IN/OUT flux, Pollen Foraging Ratio (PFR), tortuosity, and k-of-n pest alerts.":
      "Huchukua mfululizo wa fremu (12–20 FPS) na kuendesha ByteTrack + Kalman pamoja na Lango la Kidijitali kupima mtiririko wa nyuki WANAINGIA/WANATOKA, Uwiano wa Ukusanyaji Chavua (PFR), mzinguko wa mwendo, na tahadhari za wadudu.",
    "Upload hive-entrance clip (.mp4 / .webm)": "Pakia video fupi ya mlango wa mzinga (.mp4 / .webm)",
    "Burst FPS": "Kasi ya Fremu (FPS)",
    "Burst Window": "Muda wa Mfululizo",
    "Virtual Entrance Gate": "Lango la Kidijitali la Mlango wa Mzinga",
    "IN = Top (↑)": "NDANI = Juu (↑)",
    "IN = Bottom (↓)": "NDANI = Chini (↓)",
    "IN = Left (←)": "NDANI = Kushoto (←)",
    "IN = Right (→)": "NDANI = Kulia (→)",
    "Gate Position": "Nafasi ya Lango",
    "Entrance gate alignment preview": "Mwonekano wa mpangilio wa lango la mlango wa mzinga",
    "IN: TOP": "NDANI: JUU",
    "IN: BOTTOM": "NDANI: CHINI",
    "IN: LEFT": "NDANI: KUSHOTO",
    "IN: RIGHT": "NDANI: KULIA",
    "Track Video Clip": "Fuatilia Video Fupi",
    "Stop Cam": "Zima Kamera",
    "Live Cam": "Kamera Mubashara",
    "Capture & Track Live Entrance Burst": "Rekodi na Ufuatilie Mlango wa Mzinga Mubashara",
    "Could not decode video file.": "Imeshindwa kusoma faili ya video.",
    "Canvas 2D context unavailable.": "Mfumo wa michoro wa Canvas 2D haupatikani.",
    "Could not decode video preview.": "Imeshindwa kuonyesha mwonekano wa awali wa video.",
    "Video is shorter than 1.0s — record at least 3-5 seconds at >=15 FPS for valid IN/OUT flux.":
      "Video ni fupi kuliko sekunde 1.0 — rekodi angalau sekunde 3–5 kwa kasi ya ≥15 FPS ili kupata kipimo sahihi cha nyuki wanaoingia na kutoka.",
    "No frames could be extracted from video.": "Hakuna fremu zilizoweza kutolewa kwenye video.",
    "Entrance tracking failed.": "Ufuatiliaji wa mlango wa mzinga umeshindwa.",
    "Camera permission denied or no camera available.": "Ruhusa ya kamera imekataliwa au hakuna kamera kwenye kifaa.",
    "Canvas unavailable.": "Mfumo wa picha wa Canvas haupatikani.",
    "Live burst tracking failed.": "Ufuatiliaji mubashara wa mlango wa mzinga umeshindwa.",
    "Entrance Tracking Telemetry": "Takwimu za Ufuatiliaji wa Mlango wa Mzinga",
    "IN Flux": "Wanaoingia",
    "OUT Flux": "Wanaotoka",
    "Pollen Ratio (PFR)": "Uwiano wa Chavua (PFR)",
    "Confirmed Tracks": "Njia Zilizothibitishwa",
    "Varroa (k-of-n)": "Kupe wa Varroa (k-kati-ya-n)",
    "DWV (k-of-n)": "DWV (k-kati-ya-n)",
    "Wasp Invaders": "Nyigu Wavamizi",
    "Avg Health Score": "Wastani wa Alama ya Afya",
    "Frame": "Fremu",
    "Upload a hive-entrance video or capture a live camera burst to track bee activity and pest alerts.":
      "Pakia video ya mlango wa mzinga au rekodi mubashara kwa kamera ili kufuatilia shughuli za nyuki na tahadhari za wadudu.",
    "healthy": "mwenye afya",
    "healthy (pollen)": "mwenye afya (chavua)",
    "varroa": "kupe wa varroa",
    "varroa mite": "kupe wa varroa",
    "varroa / shb": "kupe wa varroa / mdudu mdogo wa mzinga (SHB)",
    "varroa / shb (early)": "kupe wa varroa / SHB (hatua ya awali)",
    "deformed wing (dwv)": "mabawa yaliyopinda (DWV)",
    "wasp / hornet invader": "uvamizi wa nyigu / dondora",
    "ant intrusion": "uvamizi wa siafu",
    "robbing behavior": "tabia ya wizi wa asali",
    "missing queen indicator": "kiashiria cha ukosefu wa malkia",

    // ── 2. BeeVisionDotCanvas.tsx & comb-cell-dot-overlay.ts ──────────────
    "Healthy / Pollen Bee": "Nyuki Mwenye Afya / Mwenye Chavua",
    "Varroa / Foulbrood / Robbing": "Kupe wa Varroa / Kuoza Kizazi / Wizi wa Asali",
    "Deformed Wing (DWV) / SHB": "Mabawa Yaliyopinda (DWV) / SHB",
    "Ants / Colony Stress": "Siafu / Msongo wa Kundi la Nyuki",
    "Queenless / Brood Issue": "Ukosefu wa Malkia / Tatizo la Kizazi",
    "Detected Bee / Target": "Nyuki / Lengo Lililotambuliwa",
    "Uncertain (<75% conf)": "Uhakika Mdogo (<75%)",
    "Capped Honey / Nectar": "Asali Iliyofunikwa / Mbochi",
    "Honey": "Asali",
    "Capped Worker Brood": "Kizazi cha Wafanyakazi Kilichofunikwa kwa Nta",
    "Capped Brood": "Kizazi Kilichofunikwa",
    "Open Larvae": "Mabuu Wazi",
    "Larvae": "Mabuu",
    "Eggs / Young Brood": "Mayai / Kizazi Kichanga",
    "Eggs": "Mayai",
    "Pollen / Bee Bread": "Chavua / Mkate wa Nyuki",
    "Pollen": "Chavua",
    "Empty Cell": "Seli Tupu",
    "Empty": "Tupu",
    "Uncapped / Suspect Cell": "Seli Iliyofunuliwa / Yenye Shaka",
    "Suspect": "Yenye Shaka",
    "No localized object boxes returned (custom YOLO detector weights not mounted or no targets above threshold) — zero simulated dots drawn.":
      "Hakuna visanduku vya utambuzi vilivyorudishwa (uzito wa YOLO haujapakiwa au hakuna lengo lililovuka kiwango) — hakuna nukta za kuigiza zilizochorwa.",
    "Scientific Abstention: epistemic uncertainty exceeded selective-prediction threshold. Diagnosis withheld.":
      "Kujizuia Kisayansi: kutokuwa na uhakika kumepita kiwango cha usahihi. Uamuzi wa uchunguzi umeahirishwa.",
    "Optical Gate: PASS": "Kipimo cha Ubora wa Picha: IMEFAULU",
    "Optical Gate: WARN": "Kipimo cha Ubora wa Picha: TAHADHARI",
    "Optical Gate: N/A": "Kipimo cha Ubora wa Picha: HAIPATIKANI",
    "COLOSS Tier:": "Daraja la COLOSS:",

    // ── 3. PhotoTriageView.tsx & beevision-offline-db.ts ──────────────────
    "Image Analysis (v3.0)": "Uchambuzi wa Picha (v3.0)",
    "PRD-01 Optical Gate, SAHI Mite Cropper & Brood Solidity Framing":
      "Kipimo cha Ubora wa Picha (PRD-01), Kikata Picha za Kupe (SAHI) na Upimaji wa Uthabiti wa Kizazi",
    "Capture or Upload Comb / Crop Photo": "Piga au Pakia Picha ya Sega la Asali / Shamba",
    "Upload from Device": "Pakia Kutoka Kwenye Kifaa",
    "Take Photo": "Piga Picha",
    "Upload Photo": "Pakia Picha",
    "Run SAHI Comb & Brood Analysis": "Endesha Uchambuzi wa SAHI wa Sega na Kizazi",
    "Running SAHI tiled inference...": "Inachambua picha kwa vipande vya SAHI...",
    "Optical Quality & OOD Gate": "Kipimo cha Ubora wa Picha na Uhakiki wa OOD",
    "Tenengrad Sharpness": "Ukali wa Picha (Tenengrad)",
    "Glare / Shadow Clip": "Mwanga Mkali / Kivuli",
    "Bee/Comb OOD": "Uhakika wa Nyuki/Sega",
    "Optimal — Alert Eligible": "Bora Kabisa — Inafaa kwa Tahadhari",
    "Fair — Advisory Only": "Wastani — Kwa Ushauri Pekee",
    "Rejected — Re-Shoot Required": "Imekataliwa — Piga Picha Tena",
    "POLLINATORS ACTIVE — DO NOT SPRAY": "WACHAVUSHAJI WAPO KAZINI — USINYUNYIZE DAWA",
    "Beneficial honeybees or stingless bees detected above the 0.45 safety interlock floor. Delay pesticide application until foraging ceases at dusk.":
      "Nyuki wa asali au nyuki wasiouma wamegunduliwa juu ya kiwango cha usalama cha 0.45. Ahirisha unyunyiziaji wa viuatilifu hadi jioni malisho ya nyuki yatakapokoma.",
    "SAHI Boxes": "Visanduku vya SAHI",
    "128×128 px Native Mite Crop Verification": "Uthibitishaji wa Picha Halisi Zilizokuzwa (128×128 px) za Kupe",
    "Inspect full-resolution bee crops to separate real phoretic Varroa mites from dark propolis specks.":
      "Kagua picha zilizokuzwa za nyuki ili kutofautisha Kupe halisi wa Varroa na madoa meusi ya gundi ya nyuki.",
    "Capped-Brood Solidity Biometrics": "Vipimo vya Uthabiti wa Kizazi Kilichofunikwa kwa Nta",
    "Scientific Guardrail: Do NOT requeen from a single comb photo. East African A. m. scutellata hygienically uncaps stressed brood at high rates — confirm with Edge Sound v5.0 & ApiSense TI.":
      "Tahadhari ya Kisayansi: USIBADILISHE malkia kwa kutegemea picha moja tu ya sega. Nyuki wa Afrika Mashariki (A. m. scutellata) hufunua seli za kizazi zenye msongo kwa kiwango cha juu kama usafi — thibitisha kwa Edge Sound v5.0 na Apisense TI.",
    "1-Tap Farmer Ground-Truth Verification (Offline Ready)":
      "Uthibitisho wa Mfugaji wa Kubonyeza Mara Moja (Hufanya Kazi Bila Mtandao)",
    "Optional: COLOSS 300-bee alcohol/soap wash count":
      "Hiari: Idadi ya kupe wa Varroa kwa kipimo cha COLOSS (nyuki 300 kwa pombe/sabuni)",
    "e.g. 6": "mfano: 6",
    "Queen or fresh single eggs seen during inspection":
      "Malkia au mayai mapya ya moja moja yameonekana wakati wa ukaguzi",
    "Saved to offline IndexedDB — will auto-sync when 3G returns.":
      "Imehifadhiwa kwenye kifaa (IndexedDB) — itasawazishwa kiotomatiki mtandao utakaporudi.",
    "Ground-truth verification synced for Kenyan hive fine-tuning.":
      "Uthibitisho wa shambani umesawazishwa kuboresha usahihi wa AI kwa mizinga ya Afrika Mashariki.",
    "pending offline sync": "zinasubiri kusawazishwa",
    "No hive entrance, bees, or brood comb detected — frame the comb directly at 15–25 cm.":
      "Hakuna mlango wa mzinga, nyuki, au sega la kizazi kilichoonekana — elekeza kamera moja kwa moja kwenye sega umbali wa sm 15–25.",
    "Too much glare on wet nectar — angle the frame 30° away from direct noon sun.":
      "Mwanga mkali umezidi kwenye mbochi mbichi — geuza sega nyuzi 30 mbali na jua la moja kwa moja la adhuhuri.",
    "Frame too dark in deep comb shadow — move to indirect daylight without using harsh flash.":
      "Sega lina giza mno kwenye kivuli — sogeza kwenye mwanga wa asili wa mchana bila kutumia mwanga mkali wa tochi.",
    "Image is blurry — hold phone steady at 15–25 cm perpendicular to the comb and tap to focus.":
      "Picha ina ukungu — shika simu imara umbali wa sm 15–25 sambamba na sega kisha gusa skrini ili kulenga.",
    "Optimal focus and indirect lighting — ready for full SAHI Varroa and brood analysis.":
      "Ulengaji na mwanga wa wastani ni bora — tayari kwa uchambuzi kamili wa SAHI wa Kupe wa Varroa na kizazi.",
    "Fair optical quality — advisory output enabled; automated alerts require multi-frame or audio confirmation.":
      "Ubora wa picha ni wa wastani — ushauri pekee umewashwa; tahadhari za kiotomatiki zinahitaji uthibitisho wa picha zaidi au uchambuzi wa sauti.",
    "Egg dots disabled at full-frame distance (cell-wall parallax hides eggs). Take a macro close-up at 8-14 cm straight above uncapped cells to detect eggs.":
      "Nukta za mayai zimezimwa kwa umbali wa sega zima (kuta za seli huficha mayai). Piga picha ya karibu sana (sm 8–14) moja kwa moja juu ya seli wazi ili kuona mayai.",
    "15–25 cm · Indirect daylight · Zero-upload Optical Gate runs locally":
      "sm 15–25 · Mwanga wa mchana usio wa moja kwa moja · Kipimo cha Ubora wa Picha hufanya kazi kwenye kifaa chako",
    "Queen Spotter & Queen Cells": "Utambuzi wa Malkia na Seli za Malkia",
    "Not Visible in Frame": "Haonekani Kwenye Sega Hili",
    "Queen Cells": "Seli za Malkia",
    "Frame Bee Count & Density": "Idadi na Msongamano wa Nyuki Kwenye Sega",
    "visible bees": "nyuki wanaoonekana",
    "Workers": "Nyuki Wafanyakazi",
    "Drones": "Nyuki Madume",
    "Comb Coverage": "Ufunikaji wa Sega",
    "Varroa": "Kupe wa Varroa",
    "Worker Bee": "Nyuki Mfanyakazi",
    "Drone Bee": "Nyuki Dume",
    "Queen Bee": "Malkia",
    "Queen Cell": "Seli ya Malkia",
    "Hive Pest (SHB/Ant/Wasp)": "Mdudu Mharibifu wa Mzinga (SHB/Siafu/Nyigu)",
    "Varroa Mite (Verify Crop)": "Kupe wa Varroa (Thibitisha Picha)",
    "Could not decode image.": "Imeshindwa kufungua picha.",
    "2D canvas context unavailable.": "Mfumo wa picha wa 2D haupatikani.",
    "Network error — optical gate passed locally, retry SAHI upload when 3G returns.":
      "Hitilafu ya mtandao — kipimo cha picha kimefaulu kwenye kifaa; jaribu tena kupakia SAHI mtandao utakaporudi.",
    "Screening aid only: BeeVision and Edge Sound do not replace confirmatory physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or refractometer <18.5% honey moisture testing).":
      "Msaada wa uchunguzi wa awali pekee: BeeVision na Edge Sound hazichukui nafasi ya vipimo halisi vya shambani (kipimo cha COLOSS cha nyuki 300 kwa pombe/sabuni kubaini kiwango cha tiba ya Varroa, kipimo cha kijiti/hadubini kwa AFB/EFB, au kipima unyevu cha asali <18.5%).",
    "Hive comb capture": "Picha ya sega la mzinga",

    // ── 4. FrameSensePanel.tsx & framesense-engine.ts ─────────────────────
    "BeeYield FrameSense — 4-Layer Comb, Cell-Dot & Bee Census":
      "BeeYield FrameSense — Uchambuzi wa Tabaka 4 za Sega, Seli na Sensa ya Nyuki",
    "AI Fused": "Imeunganishwa na AI",
    "Surface-area proportions summing to 100% (including striped Unread area) — Liebefeld & COLOSS BEEBOOK standard.":
      "Uwiano wa eneo la sega unaojumlisha 100% (ikijumuisha eneo lisilosomeka) — kwa viwango vya Liebefeld na COLOSS BEEBOOK.",
    "Running AI...": "Inachambua kwa AI...",
    "Enhance with AI": "Boresha kwa AI",
    "4-Layer Grid": "Mwonekano wa Tabaka 4",
    "Retake Frame": "Piga Picha Tena",
    "Eggs present (<3d)": "Mayai yapo (<siku 3)",
    "Brood present": "Kizazi kipo",
    "Drone brood": "Kizazi cha nyuki madume",
    "Reserves present": "Hifadhi ipo (Asali/Chavua)",
    "Queen cells (swarm risk)": "Seli za malkia (hatari ya kuhama)",
    "1 Comb found": "1 Sega la asali limeonekana",
    "1 No comb": "1 Hakuna sega lililoonekana",
    "3 Queen cells: none": "3 Seli za malkia: hakuna",
    "comb": "sega",
    "cells": "seli",
    "queen": "malkia",
    "bees": "nyuki",
    "queen cell": "seli ya malkia",
    "queen cup": "kikombe cha malkia",
    "worker": "mfanyakazi",
    "drone": "dume",
    "Comb Surface Area Breakdown (100%)": "Mgawanyo wa Eneo la Sega la Asali (100%)",
    "Eggs (<3 days)": "Mayai Mapya (<siku 3)",
    "Drone Brood": "Kizazi cha Nyuki Madume",
    "Capped Honey": "Asali Iliyofunikwa kwa Nta",
    "Open Nectar": "Mbochi Wazi",
    "Bee Bread / Pollen": "Mkate wa Nyuki / Chavua",
    "Empty Comb": "Seli Tupu za Sega",
    "Queen": "Malkia",
    "FrameSense AI:": "FrameSense AI:",
    "Quick Inspection (1 Central Frame)": "Ukaguzi wa Haraka (Sega 1 la Kati)",
    "Complete Inspection (3 Frames)": "Ukaguzi Kamili (Masega 3)",
    "Add Side to Inspection": "Ongeza Upande kwenye Ukaguzi",
    "Save to Hive Timeline": "Hifadhi kwenye Historia ya Mzinga",
    "Pollination Certificate (PDF)": "Cheti cha Uchavushaji (PDF)",
    "Saved to Supabase": "Imehifadhiwa kwenye wingu (Supabase)",
    "Saved offline": "Imehifadhiwa bila mtandao",

    // ── 5. FrameSenseDotOverlay.tsx ───────────────────────────────────────
    "Threats": "Hatari",
    "Bees": "Nyuki",
    "Brood & Eggs": "Kizazi na Mayai",
    "Stores": "Hifadhi",
    "Overlay": "Tabaka la Alama",
    "Clean Dots": "Nukta Safi",
    "Cell Boxes": "Visanduku vya Seli",
    "Min Conf": "Uhakika wa Chini",
    "Parallax-safe egg cone (central 60%)": "Eneo salama la kuona mayai (katikati 60%)",
    "Scale uncalibrated": "Kipimo hakijarekebishwa",
    "Visible Bees": "Nyuki Wanaoonekana",
    "Spotted": "Ameonekana",
    "Not in frame": "Hayupo pichani",
    "Move closer (10 cm)": "Sogea karibu (sm 10)",
    "None in cone": "Hayakuonekana eneo la kati",
    "Healthy Brood": "Kizazi Chenye Afya",
    "Varroa Dots": "Nukta za Kupe wa Varroa",
    "Tap any marker to inspect its native 128×128 px crop and verify.":
      "Gusa alama yoyote ili kukagua picha halisi iliyokuzwa (128×128 px) na kuthibitisha.",
    "128×128 px Native Verification Crop": "Picha Halisi ya Uthibitishaji (128×128 px)",
    "Calibrated Confidence": "Uhakika Uliorekebishwa",
    "Correct": "Sahihi",
    "Wrong (False Positive)": "Si Sahihi (Kosa la Utambuzi)",
    "Marked Correct — queued for Kenyan hive dataset":
      "Imewekwa Sahihi — imehifadhiwa kuboresha data ya mizinga ya Kenya",
    "Marked Wrong — queued as hard negative":
      "Imewekwa Si Sahihi — imehifadhiwa kusaidia kuondoa makosa",
    "Requires physical field confirmation": "Inahitaji uthibitisho halisi shambani",
    "Resolution-gated off at current distance:": "Zimezimwa kwa sababu ya umbali wa kamera:",
    "Overlay view mode": "Aina ya mwonekano wa alama",
    "Close dot inspector": "Funga mkaguzi wa nukta",
    "FrameSense analyzed comb": "Sega lililochambuliwa na FrameSense",
    "FrameSense spatial dot overlay": "Tabaka la nukta la FrameSense",

    // ── 6. SoundAnalysis.tsx & bee-sound-model.ts ─────────────────────────
    "Sound Analysis": "Uchambuzi wa Sauti",
    "On-device bee-sound health & disease detection":
      "Utambuzi wa afya na magonjwa ya nyuki kwa sauti moja kwa moja kwenye kifaa chako",
    "Hive binding": "Uunganishaji wa Mzinga",
    "Select from hives": "Chagua kutoka kwenye mizinga",
    "Custom code": "Msimbo maalum",
    "Select user hive": "Chagua mzinga wa mfugaji",
    "BY-H001 (Default)": "BY-H001 (Chaguo-msingi)",
    "+ Enter custom hive code...": "+ Weka msimbo maalum wa mzinga...",
    "Enter hive code (e.g. BY-H001)": "Weka msimbo wa mzinga (mfano: BY-H001)",
    "Analysing off-thread…": "Inachambua sauti kwa kina…",
    "Scan complete": "Uchambuzi umekamilika",
    "Scanner standby": "Kichanganuzi kiko tayari",
    "Syncing…": "Inasawazisha…",
    "Record sample": "Rekodi sampuli ya sauti",
    "Stop & analyse": "Simamisha na uchambue",
    "Upload audio": "Pakia faili ya sauti",
    "Upload hive audio": "Pakia sauti ya mzinga",
    "Running DSP chain…": "Inachakata mawimbi ya sauti (DSP)…",
    "Record 10–30 s at the hive entrance with the phone 10 cm from the flight board. Zero-phase 100 Hz–8 kHz bandpass, STFT (1024/256) Welch PSD, YIN harmonic pitch & HNR, and harmonic overtone-verified queen piping (tooting vs. quacking).":
      "Rekodi kwa sekunde 10–30 kwenye mlango wa mzinga simu ikiwa umbali wa sm 10 kutoka ubao wa kutua. Huchuja mawimbi ya 100 Hz–8 kHz, STFT (1024/256) Welch PSD, YIN pitch na HNR, pamoja na utambuzi wa mlio wa malkia.",
    "Inconclusive scan — classification abstained": "Uchambuzi haujathibitika — uamuzi umeahirishwa",
    "Recording quality advisory": "Ushauri wa ubora wa rekodi ya sauti",
    "Low signal-to-noise ratio or clipping detected. Re-record 10 cm from the flight board.":
      "Kiwango cha kelele ni kikubwa au sauti imekatika. Rekodi tena ukiwa umbali wa sm 10 kutoka ubao wa kutua wa mzinga.",
    "Health state": "Hali ya afya",
    "Queen piping": "Mlio wa malkia",
    "YIN Pitch (f0)": "Kiwango cha Sauti YIN (f0)",
    "Signal quality": "Ubora wa mawimbi",
    "good": "nzuri",
    "fair": "wastani",
    "poor": "dhaifu",
    "GOOD": "NZURI",
    "FAIR": "WASTANI",
    "POOR": "DHAIFU",
    "Diurnal ±3h matched": "Imelinganishwa na saa za siku (±saa 3)",
    "Welch PSD spectral signature (100 Hz – 8 kHz)": "Saini ya wigo wa sauti ya Welch PSD (100 Hz – 8 kHz)",
    "Spectral centroid": "Kituo cha wigo wa sauti",
    "Spectral rolloff (85%)": "Kikomo cha wigo wa sauti (85%)",
    "Spectral flatness / entropy": "Usawa wa wigo / entropia",
    "YIN harmonicity / HNR": "Uwiano wa sauti za YIN / HNR",
    "OSBH 500/250 Hz ratio": "Uwiano wa OSBH 500/250 Hz",
    "Clipping / Defensive hissing": "Kukatika kwa sauti / Mzomeo wa kujilinda",
    "Bioacoustic findings & inspection advisories": "Matokeo ya sauti za nyuki na ushauri wa ukaguzi",
    "Peer-reviewed acoustic markers separated from physical-inspection advisories":
      "Viashiria vya sauti vilivyothibitishwa kisayansi vimetenganishwa na ushauri unaohitaji ukaguzi wa moja kwa moja",
    "Validated acoustic": "Imethibitishwa kwa sauti",
    "Correlative — physical check required": "Kiashiria cha awali — ukaguzi halisi unahitajika",
    "Scan notes": "Maelezo ya uchambuzi",
    "Recorded 08:40, hive was inspected 3 days ago…": "Imerekodiwa saa 2:40 asubuhi, mzinga ulikaguliwa siku 3 zilizopita…",
    "AI pathology report": "Ripoti ya AI ya afya na magonjwa",
    "Archive scan": "Hifadhi uchambuzi",
    "Download PDF report": "Pakua ripoti ya PDF",
    "Scan archive": "Kumbukumbu ya uchambuzi wa sauti",
    "No archived scans yet.": "Hakuna kumbukumbu za uchambuzi wa sauti bado.",
    "piping": "mlio wa malkia",
    "Delete scan": "Futa uchambuzi",
    "Model card & how the confidence score is computed": "Kadi ya modeli na jinsi alama ya uhakika inavyokokotolewa",
    "Model": "Modeli",
    "Version": "Toleo",
    "Runs on": "Inaendeshwa kwenye",
    "Feature dimensions": "Vipimo vya sifa za sauti",
    "States": "Hali zinazotambuliwa",
    "Noise gate": "Kichujio cha kelele",
    "Signal pipeline:": "Mchakato wa mawimbi:",
    "Training corpora": "Mikusanyiko ya data ya mafunzo",
    "Confidence": "Uhakika",
    "Recording inconclusive — see quality guidance": "Rekodi haijathibitika — tazama mwongozo wa ubora wa sauti",
    "Could not decode this audio": "Imeshindwa kusoma faili hii ya sauti",
    "Microphone permission denied": "Ruhusa ya kipaza sauti imekataliwa",
    "No microphone detected on this device": "Hakuna kipaza sauti kilichotambuliwa kwenye kifaa hiki",
    "Could not start audio recorder on this browser": "Imeshindwa kuanzisha kinasa sauti kwenye kivinjari hiki",
    "Offline: scan saved locally and queued for automatic cloud sync":
      "Bila mtandao: uchambuzi umehifadhiwa kwenye kifaa na utasawazishwa kiotomatiki mtandao ukirudi",
    "Network unavailable — scan queued offline and will auto-sync":
      "Mtandao haupatikani — uchambuzi umewekwa kwenye foleni na utasawazishwa kiotomatiki",
    "Scan archived": "Uchambuzi umehifadhiwa",
    "Still offline — queued items will sync automatically":
      "Bado uko nje ya mtandao — kumbukumbu zilizosubiri zitasawazishwa kiotomatiki",
    "Not detected": "Haijagunduliwa",
    "Bioacoustics can reliably screen colony states (queenlessness, swarm piping, agitation, fanning). It CANNOT directly diagnose AFB, EFB, Nosemosis, or Chalkbrood — physical brood inspection and mite washes remain mandatory.":
      "Uchambuzi wa sauti unaweza kuchunguza kwa uhakika hali ya kundi (ukosefu wa malkia, mlio wa kuhama, msukosuko, kupunga hewa). HAUWEZI kuthibitisha moja kwa moja AFB, EFB, Nosemosis, au Chalkbrood — ukaguzi halisi wa kizazi na kipimo cha kupe bado ni lazima.",
    "Confidence = bee-weighted probability of the winning state across quality-gated STFT windows, paired with SNR & abstention checks.":
      "Uhakika = uwezekano uliopimwa kwa sauti ya nyuki wa hali inayoongoza katika madirisha ya STFT yaliyopita kipimo cha ubora, pamoja na ukaguzi wa SNR.",
    "Good quality + above 70% — clear acoustic signature; verify against the hive's longitudinal baseline and physical check.":
      "Ubora mzuri + zaidi ya 70% — saini ya sauti iko wazi; thibitisha dhidi ya mwenendo wa kawaida wa mzinga na ukaguzi halisi.",
    "45–70% or Fair quality — indicative only; re-record 20–30 s at the hive entrance in calm weather.":
      "45–70% au ubora wa wastani — kiashiria cha awali pekee; rekodi tena kwa sekunde 20–30 kwenye mlango wa mzinga katika hali tulivu ya hewa.",
    "Inconclusive or Poor quality — clip had low SNR, clipping, mains hum, or predominantly non-bee audio; discard and re-record.":
      "Haijathibitika au ubora dhaifu — rekodi ilikuwa na kelele nyingi, kukatika kwa sauti, mvumo wa umeme, au sauti zisizo za nyuki; ifute na urekodi tena.",
    "On-device (browser Web Audio + STFT/YIN DSP) & synced Python backend":
      "Kwenye kifaa chako (Web Audio + STFT/YIN DSP) na mfumo wa nyuma uliosawazishwa",

    // ── 7. AcousticV3Extensions.tsx & bee-sound-ceba.ts ───────────────────
    "A. m. scutellata (East Africa)": "A. m. scutellata (Afrika Mashariki)",
    "A. m. monticola (Highland)": "A. m. monticola (Nyanda za Juu)",
    "A. m. ligustica (Italian)": "A. m. ligustica (Kiitaliano)",
    "A. m. carnica (Carniolan)": "A. m. carnica (Karniolan)",
    "Mixed / Unspecified": "Mchanganyiko / Haijabainishwa",
    "Kenyan Top-Bar": "Mzinga wa Mbao za Juu (KTBH)",
    "Log Hive": "Mzinga wa Gogo",
    "Flow Hive": "Mzinga wa Flow Hive",
    "Entrance (~10 cm)": "Mlangoni (~sm 10)",
    "Under Lid": "Chini ya Mfuniko",
    "Internal Brood": "Ndani ya Eneo la Kizazi",
    "Ambient (~1 m)": "Mazingira ya Nje (~m 1)",
    "Edge v4 Domain Conditioning & Provenance": "Mipangilio ya Mazingira na Chimbuko la Edge v4",
    "Honeybee subspecies": "Jamii ndogo ya nyuki wa asali",
    "Hive box type": "Aina ya mzinga",
    "Microphone placement": "Mahali pa kuweka kipaza sauti",
    "Temp °C": "Halijoto °C",
    "Ambient temperature Celsius": "Halijoto ya mazingira (°C)",
    "Ceba AI Multi-Modal Field Triage": "Uchunguzi wa Awali wa Shambani wa Ceba AI",
    "Analyzing...": "Inachambua...",
    "Analyze with Ceba AI": "Chambua kwa Ceba AI",
    "Peer-Reviewed Acoustic Biomarkers & Evidence Tiers": "Viashiria vya Sauti Vilivyothibitishwa Kisayansi na Madaraja ya Ushahidi",
    "Tier A: Acoustics · Tier B: Confounders · Tier C: Physical Check":
      "Daraja A: Sauti · Daraja B: Sababu za Nje · Daraja C: Ukaguzi Halisi",
    "OSBH 500/250 Hz": "OSBH 500/250 Hz",
    "≥0.60 queen-missing": "≥0.60 dalili ya kukosa malkia",
    "<0.60 normal": "<0.60 kawaida",
    "Wingbeat f0": "Mapigo ya Mabawa f0",
    "Ref 180–285 Hz": "Kiwango cha kawaida 180–285 Hz",
    "Harmonicity (HNR)": "Uwiano wa Sauti (HNR)",
    "≥6 dB clear lock": "≥6 dB mawimbi safi",
    "Noisy / broadband": "Kelele nyingi / mawimbi mapana",
    "Piping / Hissing": "Mlio wa Malkia / Mzomeo",
    "Michelsen 1986 SED": "Kipimo cha Michelsen 1986",
    "Verify Physical Finding (Active Learning Loop)": "Thibitisha Matokeo ya Ukaguzi Halisi (Mafunzo Endelevu ya AI)",
    "Label what you observed in the brood frames to calibrate future East African LOHO accuracy.":
      "Weka lebo ya ulichokiona kwenye masega ya kizazi ili kuongeza usahihi wa AI kwa Afrika Mashariki.",
    "Export Report (.md)": "Pakua Ripoti (.md)",
    "Download Markdown scientific acoustic report": "Pakua ripoti ya kisayansi ya sauti (Markdown)",
    "Noise / Non-Bee": "Kelele / Sio Nyuki",
    "Queen seen": "Malkia ameonekana",
    "Day-old eggs": "Mayai ya siku moja",
    "Swarm cells": "Seli za kuhama",
    "Pests / robbing": "Wadudu / wizi wa asali",
    "Optional physical inspection notes...": "Maelezo ya hiari ya ukaguzi halisi wa mzinga...",
    "Save Verified Ground Truth": "Hifadhi Uthibitisho Halisi",
    "Verified physical finding saved for LOHO model retraining!":
      "Uthibitisho halisi wa shambani umehifadhiwa kwa ajili ya kuboresha modeli ya AI!",
    "Offline: verification label queued locally and will auto-sync when online.":
      "Bila mtandao: uthibitisho umehifadhiwa kwenye kifaa na utasawazishwa mtandao ukirudi.",
    "Sign in to save verification labels.": "Ingia kwenye akaunti yako ili kuhifadhi lebo za uthibitisho.",
    "Scientific acoustic report downloaded (.md)": "Ripoti ya kisayansi ya sauti imepakuliwa (.md)",
    // Ceba Triage Questions & Cross-Hive Summaries
    "No sibling hives scanned in the last 24h for apiary-wide cross-checking.":
      "Hakuna mizinga jirani iliyochambuliwa katika saa 24 zilizopita kwa ulinganisho wa shamba zima.",
    "Was the phone held within ~10 cm of the hive entrance out of direct wind?":
      "Je, simu ilishikwa umbali wa ~sm 10 kutoka mlango wa mzinga bila upepo wa moja kwa moja?",
    "Wind and distance lower SNR below the 4 dB scientific gate.":
      "Upepo na umbali hushusha ubora wa sauti (SNR) chini ya kiwango cha kisayansi cha 4 dB.",
    "Are there solar inverters, generators, or AC lines nearby?":
      "Je, kuna vifaa vya umeme wa jua (inverter), jenereta, au nyaya za umeme karibu?",
    "50/60 Hz mains hum masks low-band wingbeat harmonics.":
      "Mvumo wa umeme wa 50/60 Hz hufunika sauti za chini za mapigo ya mabawa ya nyuki.",
    "Can you capture a steady 12–15 second clip during calm weather?":
      "Je, unaweza kurekodi kwa utulivu sekunde 12–15 wakati hali ya hewa ni tulivu?",
    "More 2-second STFT windows boost bee-weighted voting reliability.":
      "Madirisha mengi zaidi ya sekunde 2 huongeza usahihi wa utambuzi wa sauti ya nyuki.",
    "Are there peanut-shaped queen/swarm cells along the bottom edges of brood combs?":
      "Je, kuna seli za malkia zenye umbo la karanga kwenye kingo za chini za masega ya kizazi?",
    "Confirms active swarm preparation alongside queen piping.":
      "Hii huthibitisha maandalizi halisi ya kuhama kwa kundi pamoja na mlio wa malkia.",
    "Is the brood nest backfilled with nectar or are bees bearding heavily at the entrance?":
      "Je, eneo la kizazi limejaa mbochi au nyuki wamerundikana kwa wingi mlangoni?",
    "Congestion triggers swarm departure within 24–72 hours.":
      "Msongamano husababisha kundi kuhama ndani ya saa 24–72.",
    "Do you have a spare brood box/nuc ready to perform a preemptive colony split?":
      "Je, una sanduku la ziada au mzinga mdogo tayari kugawanya kundi mapema?",
    "Splitting preserves honey yield and prevents colony loss.":
      "Kugawanya kundi mapema huhifadhi mavuno ya asali na kuzuia kupoteza nyuki.",
    "Do you see single day-old upright eggs in the center brood frames?":
      "Je, unaona mayai mapya ya siku moja yaliyosimama wima kwenye masega ya kati ya kizazi?",
    "Presence of day-old eggs rules out queenlessness within the last 3 days.":
      "Uwepo wa mayai ya siku moja huthibitisha malkia alikuwepo ndani ya siku 3 zilizopita.",
    "Are there emergency queen cells drawn on the middle face of worker comb?":
      "Je, kuna seli za dharura za malkia zilizojengwa katikati ya sega la wafanyakazi?",
    "Emergency cells + elevated OSBH 500/250 Hz roar confirm queen loss.":
      "Seli za dharura pamoja na ongezeko la mlio wa OSBH 500/250 Hz huthibitisha kupotea kwa malkia.",
    "When you tap the hive wall, does the buzz stay sustained/wailing instead of dying down in 2s?":
      "Unapogonga ukuta wa mzinga, je, mvumo unaendelea kwa muda mrefu kama kilio badala ya kutulia ndani ya sekunde 2?",
    "Classic physical confirmation of the queenless acoustic roar.":
      "Huu ni uthibitisho wa kawaida wa shambani wa mvumo wa kundi lisilo na malkia.",
    "Are there signs of fighting at the entrance, safari ants, small hive beetles, or wax moths?":
      "Je, kuna dalili za mapigano mlangoni, siafu, wadudu wadogo wa mzinga (SHB), au nondo wa nta?",
    "Acute broadband hissing/stress is frequently triggered by external intruders.":
      "Mzomeo mkali na msongo wa ghafla mara nyingi husababishwa na wavamizi wa nje.",
    "Is ambient temperature above 31°C with bees lined up fanning at the entrance?":
      "Je, halijoto ya nje iko juu ya 31°C huku nyuki wakiwa wamejipanga wakipunga hewa mlangoni?",
    "Separates healthy thermoregulation from acute colony distress.":
      "Hutofautisha upoozaji wa kawaida wa mzinga na msongo mkali wa kundi.",
    "Have you run a 300-bee alcohol/sugar wash or checked brood cappings for pinholes?":
      "Je, umefanya kipimo cha nyuki 300 (pombe/sukari) au kukagua vifuniko vya kizazi kama vina vitundu vidogo?",
    "Acoustics alone cannot diagnose Varroa, AFB, EFB, or Nosema — physical verification is required.":
      "Sauti pekee haiwezi kuthibitisha Varroa, AFB, EFB, au Nosema — ukaguzi halisi wa mzinga unahitajika.",
    "Are returning foragers bringing steady pollen loads at the entrance?":
      "Je, nyuki wanaorudi kutoka malishoni wanaleta chavua kwa wingi mlangoni?",
    "Pollen intake confirms active brood rearing.":
      "Uingizaji wa chavua huthibitisha kulea kizazi kunaendelea vizuri.",
    "Are 70–80% of frames drawn and covered with bees?":
      "Je, 70–80% ya masega yamejengwa na kufunikwa na nyuki?",
    "Adding a super early prevents swarm pressure during Kenyan nectar flows.":
      "Kuongeza sanduku la juu mapema huzuia msukumo wa kuhama wakati wa msimu wa mbochi Kenya.",
    "Have you verified this healthy scan to strengthen this hive's diurnal baseline?":
      "Je, umethibitisha uchambuzi huu mzuri ili kuimarisha kipimo cha kawaida cha mzinga huu?",
    "Each verified scan sharpens future anomaly z-score detection.":
      "Kila uchambuzi uliothibitishwa huongeza usahihi wa kugundua mabadiliko ya ghafla baadaye.",

    // ── 8. VarroaSimulator.tsx & varroaBiophysics.ts ──────────────────────
    "Varroa Mite & Hive Health Forecast": "Utabiri wa Kupe wa Varroa na Afya ya Mzinga",
    "See how mites grow on bees and inside sealed brood, and test treatments before you apply them.":
      "Tazama jinsi kupe wanavyoongezeka juu ya nyuki na ndani ya kizazi kilichofunikwa kwa nta, na ujaribu tiba kabla ya kuzitumia.",
    "Pollination Planner": "Mpangaji wa Uchavushaji",
    "Save Run": "Hifadhi Kiigaji",
    "Varroa IPM simulation saved": "Matokeo ya kiigaji cha tiba ya Varroa yamehifadhiwa",
    "Current Mite Level": "Kiwango cha Sasa cha Kupe",
    "Stays in the safe zone (under 3%)": "Inabaki katika eneo salama (chini ya 3%)",
    "Hive Survival & Virus Risk": "Uhai wa Mzinga na Hatari ya Virusi",
    "Safe & Strong": "Salama na Imara",
    "Pollination Ready?": "Tayari kwa Uchavushaji?",
    "Yes — Ready": "Ndiyo — Tayari",
    "Not Yet": "Bado",
    "Needs under 2% mites & strong colony": "Inahitaji kupe chini ya 2% na kundi imara la nyuki",
    "Forecast Charts": "Chati za Utabiri",
    "Hive & Mite Test": "Mzinga na Kipimo cha Kupe",
    "Compare Plans": "Linganisha Mipango",
    "Mite Level Over Time (Best to Worst Case)": "Kiwango cha Kupe kwa Muda (Hali Bora hadi Mbaya Zaidi)",
    "Red 3% line = time to treat · Shaded band shows normal weather & brood variation":
      "Mstari mwekundu wa 3% = muda wa kutibu · Ukanda wenye kivuli unaonyesha mabadiliko ya kawaida ya hali ya hewa na kizazi",
    "3% Treat": "Tibu 3%",
    "Worst Case": "Hali Mbaya Zaidi",
    "Expected Mite %": "Asilimia Inayotarajiwa ya Kupe",
    "Best Case": "Hali Bora Zaidi",
    "Where Mites Are: On Bees vs. Hidden in Sealed Brood":
      "Mahali Kupe Walipo: Juu ya Nyuki dhidi ya Ndani ya Kizazi Kilichofunikwa",
    "Oxalic acid only kills mites on adult bees — mites inside wax cells stay protected until they hatch":
      "Asidi ya oksaliki huua kupe walio juu ya nyuki wakubwa pekee — kupe walio ndani ya seli za nta hubaki salama hadi nyuki watakapoanguliwa",
    "Hidden in Sealed Brood": "Wamejificha Ndani ya Kizazi Kilichofunikwa",
    "On Adult Bees": "Juu ya Nyuki Wakubwa",
    "Bee Colony Size vs. Deformed Wing Virus Risk (%)":
      "Ukubwa wa Kundi la Nyuki dhidi ya Hatari ya Virusi vya Mabawa Yaliyopinda (%)",
    "High mites spread wing virus that cuts bee lifespan in half — treat early before bees die off":
      "Kupe wengi hueneza virusi vya mabawa vinavyopunguza maisha ya nyuki kwa nusu — tibu mapema kabla nyuki hawajafa",
    "Adult Bees": "Nyuki Wakubwa",
    "Wing Virus Risk %": "Hatari ya Virusi vya Mabawa %",
    "How You Checked for Mites": "Njia Uliyotumia Kupima Kupe",
    "Alcohol / Soap Wash (300 bees)": "Kipimo cha Pombe / Sabuni (nyuki 300)",
    "Powdered Sugar Shake (300 bees)": "Kipimo cha Sukari ya Unga (nyuki 300)",
    "24-Hour Sticky Board Drop": "Ubao wa Gundi wa Saa 24",
    "Honeybee Subspecies / Stock": "Jamii ya Nyuki wa Asali",
    "Brood Rearing Intensity": "Kasi ya Uleaji wa Kizazi",
    "Drone Brood Share": "Sehemu ya Kizazi cha Nyuki Madume",
    "External Drift / Robbing": "Uhamiaji wa Kupe / Wizi wa Asali",
    "Ambient Temperature": "Halijoto ya Mazingira",
    "Starting Adult Bees / Horizon": "Idadi ya Awali ya Nyuki / Muda wa Utabiri",
    "Honey Supers On": "Masanduku ya Asali Yako Juu",
    "Enforces super-safe miticide rules": "Huzingatia sheria za dawa salama wakati masanduku ya asali yamewekwa",
    "Planned Treatments": "Tiba Zilizopangwa",
    "We check temperature safety, honey super safety, and whether the treatment reaches mites inside brood":
      "Tunakagua usalama wa halijoto, usalama wa masanduku ya asali, na kama tiba inafikia kupe ndani ya kizazi",
    "No treatments scheduled (Untreated Control). Tap Add to test an IPM protocol.":
      "Hakuna tiba iliyopangwa (Kundi Lisilotibiwa). Bonyeza Ongeza ili kujaribu mpango wa tiba ya IPM.",
    "Day": "Siku",
    "Remove treatment": "Ondoa tiba",
    "Kills mites on bees:": "Huua kupe juu ya nyuki:",
    "· Reaches sealed brood:": "· Hufikia kizazi kilichofunikwa:",
    "· Safe temp:": "· Halijoto salama:",
    "· Honey supers:": "· Masanduku ya asali:",
    "Safe": "Salama",
    "Remove first": "Ondoa kwanza",
    "Survives": "Linasalimika",
    "Peak Wash": "Kilele cha Kipimo",
    "Peak DWV": "Kilele cha DWV",
    "End Bees": "Nyuki wa Mwisho",
    "Apply Strategy to Simulator": "Tumia Mkakati Kwenye Kiigaji",
    // varroaBiophysics.ts treatments, subspecies & strategies
    "Oxalic Acid Vapor (Single)": "Mvuke wa Asidi ya Oksaliki (Mara Moja)",
    "Kills phoretic mites only; low total efficacy (<35%) when capped brood is abundant.":
      "Huua kupe walio juu ya nyuki pekee; ufanisi wa jumla ni mdogo (<35%) kizazi kilichofunikwa kikiwa kingi.",
    "Oxalic Acid Vapor (3× @ 5-day interval)": "Mvuke wa Asidi ya Oksaliki (Mara 3 kila baada ya siku 5)",
    "Hits emerging brood mites across an 11-day window; honey-super safe and zero resistance.":
      "Huua kupe wanaotoka kwenye kizazi ndani ya siku 11; ni salama na masanduku ya asali na haina usugu.",
    "Oxalic Acid Sugar Dribble": "Matone ya Asidi ya Oksaliki na Sukari",
    "Best used during a natural or induced brood break; limit to 1× per brood generation.":
      "Bora zaidi wakati hakuna kizazi; tumia mara 1 pekee kwa kizazi kimoja.",
    "Formic Acid Pads (14-day)": "Pedi za Asidi ya Fomiki (Siku 14)",
    "Penetrates wax cappings and honey-super safe, but DO NOT apply above 29.5°C (queen-kill risk).":
      "Hupenya vifuniko vya nta na ni salama na masanduku ya asali, lakini USITUMIE juu ya 29.5°C (hatari ya kumuua malkia).",
    "Thymol Gel / Wafers (28-day)": "Jeli / Vipande vya Thymol (Siku 28)",
    "Remove honey supers before use (aroma taint). Strong multi-week knockdown in warm climates.":
      "Ondoa masanduku ya asali kabla ya kutumia (hubadilisha harufu ya asali). Ufanisi mkubwa kwa wiki kadhaa katika hali ya joto.",
    "Amitraz Contact Strips (42-day)": "Vipande vya Amitraz (Siku 42)",
    "Covers 2+ full brood cycles; remove honey supers and rotate with organic acids to avoid resistance.":
      "Hufunika mizunguko 2+ ya kizazi; ondoa masanduku ya asali na ubadilishe na asidi za asili kuepuka usugu.",
    "Drone Trap + 14d Brood Break": "Mtego wa Kizazi cha Madume + Mapumziko ya Kizazi (Siku 14)",
    "Chemical-free IPM: traps high-fertility drone-brood mites and forces remaining mites phoretic.":
      "Tiba bila kemikali: hunasa kupe wengi kwenye kizazi cha madume na kuwaacha wengine wazi juu ya nyuki.",
    "A. m. scutellata (East African)": "A. m. scutellata (Nyuki wa Afrika Mashariki)",
    "Shorter 11.2d capping & stronger hygienic grooming slow mite doubling, but drought/drift still drives spikes.":
      "Muda mfupi wa siku 11.2 wa seli kufunikwa na usafi mkubwa hupunguza kasi ya kupe, lakini ukame na wizi wa asali bado husababisha ongezeko.",
    "A. m. ligustica / carnica (European)": "A. m. ligustica / carnica (Nyuki wa Ulaya)",
    "Standard 12.0d worker capping; mite population doubles every ~25–30 days during active brood rearing.":
      "Muda wa kawaida wa siku 12.0; idadi ya kupe huongezeka mara mbili kila baada ya siku ~25–30 wakati wa uleaji wa kizazi.",
    "VSH / Hygienic Selected Stock": "Jamii Teule ya Usafi (VSH)",
    "Varroa-Sensitive Hygiene uncapping interrupts reproduction and cuts foundress fertility ~38%.":
      "Usafi unaotambua Varroa (VSH) hufunua seli zilizoathirika na kupunguza uzazi wa kupe kwa ~38%.",
    "Untreated Control": "Bila Tiba (Kulinganisha)",
    "Baseline natural mite & DWV trajectory with zero intervention.":
      "Mwenendo wa asili wa kupe na DWV bila hatua yoyote ya tiba.",
    "Single OA Vapor (Day 45)": "Mvuke Mmoja wa Oksaliki (Siku ya 45)",
    "Shows why 1× Oxalic Acid fails when capped brood shields 65%+ of mites.":
      "Huonyesha kwa nini dozi 1 ya Oksaliki hushindwa wakati kizazi kilichofunikwa kinalinda zaidi ya 65% ya kupe.",
    "Organic OA 3× Series (Days 40 & 120)": "Mfululizo wa Oksaliki Asilia Mara 3 (Siku ya 40 na 120)",
    "Honey-super safe 3-pulse vaporization hitting emerging brood mites.":
      "Mvuke wa awamu 3 salama kwa masanduku ya asali unaoua kupe wanaotoka kwenye kizazi.",
    "Integrated IPM (Brood Break + OA + Formic)": "Mpango Jumuishi wa IPM (Mapumziko ya Kizazi + OA + Fomiki)",
    "Mechanical drone/brood break followed by organic acid rotation.":
      "Kudhibiti kizazi cha madume na mapumziko ya kizazi ikifuatiwa na mzunguko wa asidi za asili.",

    // ── 9. HiveHealthDashboard.tsx ────────────────────────────────────────
    "Strong (8–10 Frames Brood & Bees)": "Imara (Masega 8–10 ya Kizazi na Nyuki)",
    "Moderate (5–7 Frames)": "Wastani (Masega 5–7)",
    "Weak / Nucleus (<5 Frames)": "Dhaifu / Kundi Dogo (<Masega 5)",
    "Very Strong / Swarm-Prone (>10 Frames)": "Imara Sana / Tayari Kuhama (>Masega 10)",
    "Critical / Queenless (<3 Frames)": "Hatari / Bila Malkia (<Masega 3)",
    "Dedicated Honey Production": "Uzalishaji Maalum wa Asali",
    "Available for Pollination Contracts": "Linapatikana kwa Mikataba ya Uchavushaji",
    "Queen Rearing & Breeding": "Ufugaji na Uzalishaji wa Malkia",
    "Splits & Nucleus Production": "Ugawaji na Uzalishaji wa Makundi Mapya",
    "Under Quarantine / Medical Observation": "Chini ya Karantini / Uangalizi wa Tiba",
    "Wintering / Seasonal Rest": "Mapumziko ya Msimu / Baridi",
    "Camera access not available. Please allow camera permissions or enter serial code manually.":
      "Kamera haipatikani. Tafadhali ruhusu kamera au weka namba ya usajili ya kihisi kwa mkono.",
    "No valid QR code or barcode found in selected image":
      "Hakuna msimbo halali wa QR au msimbopau ulioonekana kwenye picha uliyochagua",
    "Align VitalSensor QR code within frame": "Lenga msimbo wa QR wa VitalSensor ndani ya fremu",
    "Initializing camera...": "Inaanzisha kamera...",
    "Camera Notice": "Taarifa ya Kamera",
    "Upload QR photo / image": "Pakia picha ya msimbo wa QR",
    "Switch to manual code": "Badili kuweka msimbo kwa mkono",
    "Hive Health & Colony Monitoring": "Afya ya Mzinga na Ufuatiliaji wa Kundi la Nyuki",
    "Verified Apiary": "Shamba la Nyuki Lililothibitishwa",
    "Apiary Owner": "Mmiliki wa Shamba la Nyuki",
    "Guest Beekeeper": "Mfugaji Mgeni",
    "Log Assessment": "Rekodi Tathmini",
    "Select Hive:": "Chagua Mzinga:",
    "All Hives (Apiary Overview)": "Mizinga Yote (Muhtasari wa Shamba la Nyuki)",
    "(0 hives registered in database)": "(Mizinga 0 imesajiliwa kwenye mfumo)",
    "Synchronize live GPS for Open-Meteo Weather": "Sawazisha GPS mubashara kwa Hali ya Hewa ya Open-Meteo",
    "Sync Live GPS": "Sawazisha GPS Mubashara",
    "Active Hive Focus": "Mzinga Unaoangaziwa",
    "All Apiary Colonies": "Makundi Yote ya Shamba la Nyuki",
    "Strength:": "Nguvu ya Kundi:",
    "Strong (8–10 Frames)": "Imara (Masega 8–10)",
    "Awaiting Hive Setup": "Inasubiri Usajili wa Mzinga",
    "Availability:": "Matumizi:",
    "Not Set": "Haijawekwa",
    "Change Sensor": "Badili Kihisi",
    "+ Pair VitalSensor": "+ Oanisha VitalSensor",
    "Health Index": "Kielelezo cha Afya",
    "From physical audit": "Kutokana na ukaguzi halisi",
    "Awaiting first audit": "Inasubiri ukaguzi wa kwanza",
    "Inspections": "Ukaguzi",
    "0 recorded": "0 zimerekodiwa",
    "0 archived": "0 zimehifadhiwa",
    "Varroa (Sensor)": "Kupe wa Varroa (Kihisi)",
    "0 Mites": "Kupe 0",
    "Sensor detected mites": "Kupe waliotambuliwa na kihisi",
    "Sensor active • Clean hive": "Kihisi kinafanya kazi • Mzinga safi",
    "Sensor required to detect": "Kihisi kinahitajika kutambua",
    "Asian Hornet Alert": "Tahadhari ya Dondora wa Asia",
    "0 Detected": "0 Wamegunduliwa",
    "Vespa velutina entrance alert": "Tahadhari ya Vespa velutina mlangoni",
    "Entrance sensor clear": "Kihisi cha mlangoni kiko salama",
    "In-Hive Data (Physical IoT Sensors)": "Takwimu za Ndani ya Mzinga (Vihisi Halisi vya IoT)",
    "✓ Active Hardware Link": "✓ Muunganisho Hai wa Kifaa",
    "0 Connected Sensors • No internal data": "Vihisi 0 Vimeunganishwa • Hakuna takwimu za ndani",
    "Brood Chamber": "Chumba cha Kizazi",
    "VitalSensor Core IoT Device": "Kifaa Kikuu cha IoT cha VitalSensor",
    "0 Connected • Sensor Required": "0 Imeunganishwa • Kihisi Kinahitajika",
    "In-Hive Humidity": "Unyevunyevu Ndani ya Mzinga",
    "In-Hive Sensor RH": "Unyevunyevu wa Kihisi Ndani ya Mzinga",
    "Colony Scale": "Mizani ya Kundi la Nyuki",
    "Live Scale Link": "Muunganisho Mubashara wa Mizani",
    "No Scale Data": "Hakuna Takwimu za Mizani",
    "VitalSensor Link": "Muunganisho wa VitalSensor",
    "1 Connected": "1 Imeunganishwa",
    "0 Connected": "0 Imeunganishwa",
    "Data streaming": "Takwimu zinatiririka",
    "Offline / Unpaired": "Haipo Mtandaoni / Haijaoanishwa",
    "Varroa Sensor Detection": "Utambuzi wa Kupe wa Varroa kwa Kihisi",
    "0 Mites (Clean)": "Kupe 0 (Mzinga Safi)",
    "VitalSensor optical & acoustic scan": "Uchambuzi wa picha na sauti wa VitalSensor",
    "Action Req": "Hatua Inahitajika",
    "Safe Colony": "Kundi Salama",
    "No Sensor": "Hakuna Kihisi",
    "Asian Hornet (Vespa velutina) Guard": "Mlinzi dhidi ya Dondora wa Asia (Vespa velutina)",
    "Entrance acoustic & optical sensor": "Kihisi cha sauti na picha mlangoni",
    "Predator Alert": "Tahadhari ya Mvamizi",
    "Entrance Safe": "Mlango Salama",
    "Ambient Apiary Weather (Open-Meteo Live API)":
      "Hali ya Hewa ya Nje ya Shamba la Nyuki (Open-Meteo Mubashara)",
    "Updated Live": "Imesasishwa Mubashara",
    "Outdoor Temp": "Halijoto ya Nje",
    "Ambient air": "Hewa ya mazingira",
    "Outdoor RH": "Unyevunyevu wa Nje",
    "Atmospheric RH": "Unyevunyevu wa angahewa",
    "Wind Speed": "Kasi ya Upepo",
    "Safe for flight": "Salama kwa kuruka kwa nyuki",
    "Sky Condition": "Hali ya Anga",
    "Syncing...": "Inasawazisha...",
    "Optimal foraging window": "Muda bora wa malisho ya nyuki",
    "Clear sky": "Anga safi",
    "Mainly clear": "Anga safi kiasi",
    "Overcast": "Mawingu mengi",
    "Light rain": "Mvua nyepesi",
    "Showers": "Manyunyu ya mvua",
    "Colony health trend": "Mwenendo wa afya ya kundi la nyuki",
    "Audited": "Imekaguliwa",
    "No colony health inspections logged yet for your apiary.":
      "Hakuna ukaguzi wa afya ya makundi ulioandikishwa bado kwa shamba lako la nyuki.",
    "Tap 'Log Assessment' above to record your first hive evaluation.":
      "Bonyeza 'Rekodi Tathmini' hapo juu kuandikisha tathmini yako ya kwanza ya mzinga.",
    "Weather context (14 days back - 7 days ahead)":
      "Muktadha wa hali ya hewa (siku 14 zilizopita – siku 7 zijazo)",
    "Synchronizing live microclimate timeline for apiary...":
      "Inasawazisha historia na utabiri wa hali ya hewa ya shamba la nyuki...",
    "Max °C": "Juu °C",
    "Min °C": "Chini °C",
    "Rain mm": "Mvua mm",
    "Peak": "Kilele",
    "Total": "Jumla",
    "Gusts": "Upepo Mkali",
    "Latest inspections": "Ukaguzi wa hivi karibuni",
    "No inspections logged yet.": "Hakuna ukaguzi ulioandikishwa bado.",
    "Latest sound analyses": "Uchambuzi wa sauti wa hivi karibuni",
    "Acoustic VitalSensor Link": "Muunganisho wa Sauti wa VitalSensor",
    "No sound analyses archived yet.": "Hakuna uchambuzi wa sauti uliohifadhiwa bado.",
    "Log Hive Assessment": "Rekodi Tathmini ya Mzinga",
    "Owner evaluation for Colony Strength, Availability & Health":
      "Tathmini ya mmiliki kuhusu Nguvu ya Kundi, Matumizi na Afya",
    "Apiary Owner / Inspector": "Mmiliki wa Shamba / Mkaguzi",
    "Colony Strength (Frames of Brood & Bees)": "Nguvu ya Kundi (Masega ya Kizazi na Nyuki)",
    "Owner Assessment": "Tathmini ya Mmiliki",
    "Colony Availability (Deployment Purpose)": "Matumizi ya Kundi la Nyuki",
    "Operational Status": "Hali ya Uendeshaji",
    "Assessment / Sensor Data Type": "Aina ya Tathmini / Takwimu za Kihisi",
    "Audit": "Ukaguzi",
    "Varroa Sensor": "Kihisi cha Varroa",
    "Hornet Sensor": "Kihisi cha Dondora",
    "Health Index (0–100%)": "Kielelezo cha Afya (0–100%)",
    "Sensor Detected Varroa Mites": "Kupe wa Varroa Waliotambuliwa na Kihisi",
    "VitalSensor Scan": "Uchambuzi wa VitalSensor",
    "Enter detected mite count": "Weka idadi ya kupe waliotambuliwa",
    "Sensor Detected Asian Hornets (Vespa velutina)": "Dondora wa Asia (Vespa velutina) Waliotambuliwa na Kihisi",
    "Entrance Guard": "Mlinzi wa Mlangoni",
    "Enter detected hornet count": "Weka idadi ya dondora waliotambuliwa",
    "Pair VitalSensor Serial (Optional)": "Oanisha Namba ya VitalSensor (Hiari)",
    "e.g. VS-KBZ-042": "mfano: VS-KBZ-042",
    "Leave empty if no physical sensor is attached": "Acha wazi ikiwa hakuna kihisi kilichofungwa",
    "Physical Observation Notes": "Maelezo ya Uchunguzi Halisi",
    "e.g. Queen actively laying on 6 frames, pollen stores plentiful":
      "mfano: Malkia anataga vizuri kwenye masega 6, hifadhi ya chavua ni nyingi",
    "Save Assessment": "Hifadhi Tathmini",
    "Scan & Pair VitalSensor Hardware": "Changanua na Oanisha Kifaa cha VitalSensor",
    "Scan device QR code or enter waterproof casing serial":
      "Changanua msimbo wa QR wa kifaa au weka namba ya usajili iliyo kwenye kifuniko kisichoingiza maji",
    "Live Camera Scan": "Changanua kwa Kamera",
    "Manual Serial Entry": "Weka Namba kwa Mkono",
    "Detected Sensor Hardware": "Kifaa cha Kihisi Kilichotambuliwa",
    "Rescan QR": "Changanua QR Tena",
    "Select Hive to Mount": "Chagua Mzinga wa Kufunga Kihisi",
    "VitalSensor Serial Number / QR Code": "Namba ya Usajili / Msimbo wa QR wa VitalSensor",
    "e.g. VS-KBZ-042 or scan QR": "mfano: VS-KBZ-042 au changanua QR",
    "Open Camera QR Scanner": "Fungua Kichanganuzi cha QR cha Kamera",
    "Serial code printed on the bottom of the waterproof sensor casing or encoded in QR label.":
      "Namba ya usajili iliyochapishwa chini ya kifuniko cha kihisi au ndani ya lebo ya QR.",
    "✓ In-Hive Hardware Verified": "✓ Kifaa cha Ndani ya Mzinga Kimethibitishwa",
    "⚠ Invalid or Mismatched Serial": "⚠ Namba ya Usajili Si Sahihi au Hailingani",
    "Unpair Sensor": "Tenganisha Kihisi",
    "Confirm Pairing": "Thibitisha Kuoanisha",
    "Location access denied. Add coordinates to your apiary to sync local weather.":
      "Ruhusa ya eneo imekataliwa. Weka majira ya GPS kwenye shamba lako la nyuki kusawazisha hali ya hewa.",
    "Geolocation not supported. Add coordinates to your apiary to sync local weather.":
      "GPS haipatikani kwenye kifaa hiki. Weka majira ya eneo kwenye shamba lako la nyuki kusawazisha hali ya hewa.",
    "Acoustic audit: stable queen flight pattern": "Ukaguzi wa sauti: mwenendo thabiti wa malkia na kuruka",
    "Physical hive verification": "Uthibitisho halisi wa mzinga",
    "Please enter a valid sensor serial code": "Tafadhali weka namba halali ya usajili ya kihisi",
    "Cannot pair device: serial does not match an In-Hive sensor.":
      "Haiwezekani kuoanisha kifaa: namba hailingani na kihisi cha ndani ya mzinga.",

    // ── 10. AlertsPage.tsx & cebaNotificationPrompt.ts ────────────────────
    "Predicted bees/min": "Utabiri wa nyuki/dakika",
    "Actual bees/min": "Idadi halisi ya nyuki/dakika",
    "Wind speed (km/h)": "Kasi ya upepo (km/h)",
    "Temperature (°C)": "Halijoto (°C)",
    "Precipitation (mm)": "Mvua (mm)",
    "Bloom intensity (%)": "Kiwango cha kuchanua kwa maua (%)",
    "Alerts & Notifications": "Tahadhari na Arifa",
    "Threshold rules for colony activity, weather, and bloom conditions":
      "Kanuni za mipaka ya tahadhari kwa shughuli za kundi, hali ya hewa, na kuchanua kwa maua",
    "Enable push": "Washa arifa za papo hapo",
    "Push active": "Arifa zimewashwa",
    "New rule": "Kanuni mpya",
    "Create alert rule": "Unda kanuni ya tahadhari",
    "Hive label": "Lebo ya mzinga",
    "Metric": "Kipimo",
    "Comparator": "Kilinganishi",
    "Below": "Chini ya",
    "Above": "Juu ya",
    "Equals": "Sawa na",
    "Threshold": "Kiwango cha mpaka",
    "Window (hours)": "Dirisha la muda (saa)",
    "Save rule": "Hifadhi kanuni",
    "No alert rules configured yet.": "Hakuna kanuni za tahadhari zilizowekwa bado.",
    "Test rule": "Jaribu kanuni",
    "Disable": "Zima",
    "Enable": "Washa",
    "Delete rule": "Futa kanuni",
    "Orchard Solar Time": "Saa ya Jua ya Shamba",
    "No events yet. All colony vitals are within target parameters.":
      "Hakuna matukio ya tahadhari bado. Vipimo vyote vya makundi ya nyuki viko katika hali salama.",
    "Acknowledge": "Thibitisha kupokea",
    "How alerts work:": "Jinsi tahadhari zinavyofanya kazi:",
    "Activity Forecaster writes daily forecast snapshots; opening the Forecaster or Alerts re-evaluates rules against the latest predictions, weather, and bloom conditions.":
      "Kikadiriaji cha Shughuli huandika utabiri wa kila siku; kufungua Utabiri au Tahadhari hukagua tena kanuni dhidi ya utabiri mpya, hali ya hewa na kuchanua kwa maua.",
    "Unable to load alert rules": "Imeshindwa kupakia kanuni za tahadhari",
    "Unable to load recent data events": "Imeshindwa kupakia matukio ya hivi karibuni",
    "Field alert sync interrupted": "Usawazishaji wa tahadhari za shambani umekatizwa",
    "Browser notifications not supported on this mobile device":
      "Arifa za kivinjari hazitumiki kwenye simu hii",
    "Browser push notifications enabled!": "Arifa za papo hapo za kivinjari zimewashwa!",
    "Could not save alert rule": "Imeshindwa kuhifadhi kanuni ya tahadhari",
    "Alert rule created successfully": "Kanuni ya tahadhari imeundwa kikamilifu",
    "Could not remove alert rule": "Imeshindwa kuondoa kanuni ya tahadhari",
    "Rule removed": "Kanuni imeondolewa",
    "Could not update rule status": "Imeshindwa kusasisha hali ya kanuni",
    "Could not acknowledge event": "Imeshindwa kuthibitisha tukio",
    "BeeYield Alert": "Tahadhari ya BeeYield",
    "Add Apiary Coordinates": "Weka Majira ya GPS ya Shamba la Nyuki",
    "Open Bloom Calendar": "Fungua Kalenda ya Kuchanua kwa Maua",
    "Run Sound Analysis": "Endesha Uchambuzi wa Sauti",
    "View Flight Forecast": "Tazama Utabiri wa Kuruka kwa Nyuki",
    "Inspect Hive Health": "Kagua Afya ya Mzinga",
    "Open My Apiaries": "Fungua Mashamba Yangu ya Nyuki",

    // ── 11. BeeDiseasesPage.tsx ───────────────────────────────────────────
    "Bee Diseases (Editable)": "Magonjwa ya Nyuki (Inayoweza Kuhaririwa)",
    "Export": "Hamisha CSV",
    "Import": "Ingiza CSV",
    "New Disease": "Ugonjwa Mpya",
    "“Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”":
      "“Nyuki ni walinzi wa bayoanuwai, washirika wasioonekana katika kilimo, na msingi wa uhai wa binadamu.”",
    "— Timothy Nduva, Founder & CEO": "— Timothy Nduva, Mwanzilishi na Mkurugenzi Mtendaji",
    "Search diseases, pathogens, symptoms...": "Tafuta magonjwa, vimelea, dalili...",
    "Type:": "Aina:",
    "Severity:": "Ukali:",
    "Parasitic": "Vimelea",
    "Bacterial": "Bakteria",
    "Viral": "Virusi",
    "Fungal": "Kuvu (Fangasi)",
    "Microsporidian": "Microsporidia",
    "Environmental": "Kimazingira",
    "Nutritional": "Lishe",
    "Genetic": "Kinasaba",
    "Predator": "Wavamizi",
    "Edit disease": "Hariri ugonjwa",
    "New disease": "Ugonjwa mpya",
    "Name *": "Jina *",
    "Pathogen *": "Kimelea / Kisababishi *",
    "Type": "Aina",
    "Severity": "Ukali",
    "Affected castes": "Makundi ya nyuki yanayoathirika",
    "Prevention": "Kinga",
    "Symptoms (pipe `|` separated)": "Dalili (tenganisha kwa alama `|`)",
    "Treatments (pipe `|` separated)": "Tiba (tenganisha kwa alama `|`)",
    "Save Disease": "Hifadhi Ugonjwa",
    "No diseases match.": "Hakuna magonjwa yanayolingana na utafutaji.",
    "DEFAULT": "CHAGUO-MSINGI",
    "Symptoms:": "Dalili:",
    "Treatments:": "Tiba:",
    "Prevention:": "Kinga:",
    "Affects:": "Huathiri:",
    "Notes:": "Maelezo:",
    "CSV format:": "Muundo wa CSV:",
    "name, pathogen, type, severity, symptoms, treatments, prevention, affected_castes, notes — symptoms/treatments use pipe `|` separator.":
      "name, pathogen, type, severity, symptoms, treatments, prevention, affected_castes, notes — dalili/tiba hutenganishwa kwa alama `|`.",
    "Delete Disease Record?": "Futa Kumbukumbu ya Ugonjwa?",
    "Name + pathogen required": "Jina na kimelea vinahitajika",
    "Updated": "Imesasishwa",
    "Added": "Imeongezwa",
    "Default rows can't be deleted": "Kumbukumbu za msingi haziwezi kufutwa",
    "Deleted": "Imefutwa",
    "No valid rows": "Hakuna safu halali za data",
    "Disease record deleted": "Kumbukumbu ya ugonjwa imefutwa",

    // ── 12. SyncTimeline.tsx ──────────────────────────────────────────────
    "Record sync timeline": "Ratiba ya usawazishaji wa kumbukumbu",
    "Every inspection and acoustic audit, and exactly what reached Shopify and QuickBooks.":
      "Kila ukaguzi na uchambuzi wa sauti, na kile kilichofika Shopify na QuickBooks.",
    "Acoustic": "Sauti",
    "Failures": "Zilizoshindwa",
    "Re-sync all failures": "Sawazisha tena zote zilizoshindwa",
    "Re-sync": "Sawazisha tena",
    "Loading records…": "Inapakia kumbukumbu…",
    "No records yet — log an inspection or run an acoustic audit and it will appear here.":
      "Hakuna kumbukumbu bado — rekodi ukaguzi au fanya uchambuzi wa sauti na utaonekana hapa.",
    "synced": "imesawazishwa",
    "failed": "imeshindwa",
    "skipped": "imerukwa",
    "not sent": "haijatumwa",
    "Not sent yet": "Haijatumwa bado",
    "Inspection — no issues recorded": "Ukaguzi — hakuna matatizo yaliyorekodiwa",
    "Shopify re-synced": "Shopify imesawazishwa tena",
    "QuickBooks re-synced": "QuickBooks imesawazishwa tena",
    "Re-sync failed": "Usawazishaji upya umeshindwa",
    "Nothing to retry": "Hakuna kitu cha kujaribu tena",
  },

  patterns: [
    // ── BeeVisionCVLab.tsx dynamic patterns ───────────────────────────────
    {
      regex: /^(\d+)\s+photo\(s\)\s+queued\s+offline$/i,
      replace: (m) => `Picha ${m[1]} ziko kwenye foleni bila mtandao`,
    },
    {
      regex: /^Active-Learning Ground Truth \((\d+)\s+pending\)$/i,
      replace: (m) => `Uthibitishaji wa Mafunzo ya AI (${m[1]} zinasubiri)`,
    },
    {
      regex: /^Score\s+(\d+(?:\.\d+)?)\/100\s*•\s*(\d+)\s*det\.$/i,
      replace: (m) => `Alama ${m[1]}/100 • ${m[2]} vilivyotambuliwa`,
    },
    {
      regex: /^Affected detections:\s*(.+)$/i,
      replace: (m) => `Vilivyoathirika: ${m[1]}`,
    },
    {
      regex: /^Behavior:\s*(.+)$/i,
      replace: (m) => `Tabia ya Kundi: ${m[1]}`,
    },
    {
      regex: /^Resolution-gated off at current camera distance:\s*(.+)$/i,
      replace: (m) => `Vipimo vilivyozimwa kwa umbali huu wa kamera: ${m[1]}`,
    },
    {
      regex: /^(\d+(?:\.\d+)?)\s+bees\/min$/i,
      replace: (m) => `nyuki ${m[1]}/dak`,
    },
    {
      regex: /^(\d+)\s+pollen tracks$/i,
      replace: (m) => `njia ${m[1]} za wabeba chavua`,
    },
    {
      regex: /^(\d+)\s+guard\/fan$/i,
      replace: (m) => `walinzi/wapunga hewa ${m[1]}`,
    },
    {
      regex: /^(\d+)s\s*\((\d+)\s*fr\)$/i,
      replace: (m) => `sek ${m[1]} (fremu ${m[2]})`,
    },
    {
      regex: /^Hive #([A-Z0-9]+)$/i,
      replace: (m) => `Mzinga #${m[1]}`,
    },

    // ── BeeVisionDotCanvas.tsx dynamic patterns ───────────────────────────
    {
      regex: /^Verified Comb Cell Segmentation \((\d+)\s+cells\)$/i,
      replace: (m) => `Mgawanyo Uliothibitishwa wa Seli za Sega (seli ${m[1]})`,
    },
    {
      regex: /^Brood Solidity:\s*(\d+(?:\.\d+)?)%$/i,
      replace: (m) => `Uthabiti wa Kizazi: ${m[1]}%`,
    },
    {
      regex: /^Optical Gate:\s*(PASS|WARN|N\/A)\s*\(Tenengrad\s+([^•]+)\s*•\s*Glare\s+([^%]+)%\)$/i,
      replace: (m) => {
        const status =
          m[1].toUpperCase() === "PASS"
            ? "IMEFAULU"
            : m[1].toUpperCase() === "WARN"
              ? "TAHADHARI"
              : "HAIPATIKANI";
        return `Ubora wa Picha: ${status} (Ukali ${m[2].trim()} • Mwanga Mkali ${m[3].trim()}%)`;
      },
    },
    {
      regex: /^Varroa ILE:\s*(\d+(?:\.\d+)?)%\s*\(n=(\d+),\s*95% CI\s*([\d.]+)[–-]([\d.]+)%\)$/i,
      replace: (m) => `Kiwango cha Varroa (ILE): ${m[1]}% (n=${m[2]}, 95% CI ${m[3]}–${m[4]}%)`,
    },

    // ── PhotoTriageView.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^Queen Spotted \((\d+)%\)$/i,
      replace: (m) => `Malkia Ameonekana (${m[1]}%)`,
    },
    {
      regex: /^Retinue:\s*(\d+)\s+workers$/i,
      replace: (m) => `Msafara wa Malkia: wafanyakazi ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+visible bees$/i,
      replace: (m) => `nyuki ${m[1]} wanaoonekana`,
    },
    {
      regex: /^Liebefeld Frame Estimate \(([^)]+)\):$/i,
      replace: (m) => `Kadirio la Sega la Liebefeld (${m[1]}):`,
    },
    {
      regex: /^(\d+)[–-](\d+)\s+bees$/i,
      replace: (m) => `nyuki ${m[1]}–${m[2]}`,
    },
    {
      regex: /^Varroa:\s*([\d.]+)\/100 bees$/i,
      replace: (m) => `Kupe wa Varroa: ${m[1]}/nyuki 100`,
    },
    {
      regex: /^SAHI Boxes \((\d+)\)$/i,
      replace: (m) => `Visanduku vya SAHI (${m[1]})`,
    },
    {
      regex: /^(\d+)\s+pending offline sync\s*·\s*Sync Now$/i,
      replace: (m) => `${m[1]} zinasubiri kusawazishwa · Sawazisha Sasa`,
    },
    {
      regex: /^Triage API returned HTTP (\d+)$/i,
      replace: (m) => `Huduma ya uchambuzi ilirudisha kosa la HTTP ${m[1]}`,
    },

    // ── FrameSensePanel.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^2 Comb cells:\s*(\d+)$/i,
      replace: (m) => `2 Seli za sega: ${m[1]}`,
    },
    {
      regex: /^3 Queen cells:\s*(\d+)\s+cell\s*\/\s*(\d+)\s+cup$/i,
      replace: (m) => `3 Seli za malkia: seli ${m[1]} / vikombe ${m[2]}`,
    },
    {
      regex: /^4 Bees:\s*(\d+)$/i,
      replace: (m) => `4 Nyuki: ${m[1]}`,
    },
    {
      regex: /^Brood:\s*([\d.]+)%$/i,
      replace: (m) => `Kizazi: ${m[1]}%`,
    },
    {
      regex: /^Reserves:\s*([\d.]+)%$/i,
      replace: (m) => `Hifadhi: ${m[1]}%`,
    },
    {
      regex: /^Empty:\s*([\d.]+)%$/i,
      replace: (m) => `Tupu: ${m[1]}%`,
    },
    {
      regex: /^Unread:\s*([\d.]+)%$/i,
      replace: (m) => `Isiyosomeka: ${m[1]}%`,
    },
    {
      regex: /^Clear \((\d+)\)$/i,
      replace: (m) => `Futa (${m[1]})`,
    },
    {
      regex: /^(\d+)\s+side\(s\)\s+weighted:\s*Brood\s+([\d.]+)%\s*•\s*Reserves\s+([\d.]+)%\s*•\s*Empty\s+([\d.]+)%\s*•\s*(\d+)\s+bees$/i,
      replace: (m) =>
        `Pande ${m[1]} zimepimwa: Kizazi ${m[2]}% • Hifadhi ${m[3]}% • Tupu ${m[4]}% • nyuki ${m[5]}`,
    },
    {
      regex: /^Unread \(covered by bees, glare, or blur\):\s*([\d.]+)%$/i,
      replace: (m) => `Sehemu isiyosomeka (imefunikwa na nyuki, mwanga mkali, au ukungu): ${m[1]}%`,
    },

    // ── SoundAnalysis.tsx & AcousticV3Extensions.tsx dynamic patterns ─────
    {
      regex: /^Recording\s+(\d+)s$/i,
      replace: (m) => `Inarekodi sek ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+offline queued\s*·\s*Sync$/i,
      replace: (m) => `${m[1]} kwenye foleni bila mtandao · Sawazisha`,
    },
    {
      regex: /^Synced (\d+) offline acoustic record\(s\)(?: to cloud)?$/i,
      replace: (m) => `Kumbukumbu ${m[1]} za sauti zimesawazishwa mtandaoni`,
    },
    {
      regex: /^Acoustic scan complete\s*[—-]\s*([A-Za-z]+)\s*\((\d+)%\)$/i,
      replace: (m) => {
        const states: Record<string, string> = {
          Healthy: "Mwenye Afya",
          Queenless: "Hana Malkia",
          Swarming: "Kuhama kwa Kundi",
          Stressed: "Mwenye Msongo",
          Inconclusive: "Haijathibitika",
        };
        return `Uchambuzi wa sauti umekamilika — ${states[m[1]] ?? m[1]} (${m[2]}%)`;
      },
    },
    {
      regex: /^Detected (\d+) Hz electrical mains hum; move away from power lines\/inverters and re-record\.$/i,
      replace: (m) =>
        `Mvumo wa umeme wa ${m[1]} Hz umegunduliwa; sogea mbali na nyaya za umeme au inverter kisha rekodi tena.`,
    },
    {
      regex: /^Tentative:\s*([A-Za-z]+)\s*\((\d+)%\)$/i,
      replace: (m) => {
        const states: Record<string, string> = {
          Healthy: "Mwenye Afya",
          Queenless: "Hana Malkia",
          Swarming: "Kuhama kwa Kundi",
          Stressed: "Mwenye Msongo",
        };
        return `Makadirio ya awali: ${states[m[1]] ?? m[1]} (${m[2]}%)`;
      },
    },
    {
      regex: /^([\d.]+)%\s+confidence$/i,
      replace: (m) => `Uhakika ${m[1]}%`,
    },
    {
      regex: /^Harmonic peak\s+(\d+(?:\.\d+)?)\s*Hz$/i,
      replace: (m) => `Kilele cha wimbi la sauti ${m[1]} Hz`,
    },
    {
      regex: /^Per-hive longitudinal baseline \((.+)\)$/i,
      replace: (m) => `Kipimo cha kawaida cha muda mrefu cha mzinga (${m[1]})`,
    },
    {
      regex: /^([\d.]+)σ\s*·\s*(\d+)\s+scans$/i,
      replace: (m) => `${m[1]}σ · chambuzi ${m[2]}`,
    },
    {
      regex: /^(\d+)\/(\d+)\s+scans$/i,
      replace: (m) => `chambuzi ${m[1]}/${m[2]}`,
    },
    {
      regex: /^\(base\s+(.+)\)$/i,
      replace: (m) => `(kawaida ${m[1]})`,
    },
    {
      regex: /^Marker\s*[—-]\s*(.+)$/i,
      replace: (m) => `Kiashiria — ${m[1]}`,
    },
    {
      regex: /^top risk:\s*(.+?)\s+(\d+)%$/i,
      replace: (m) => `hatari kuu: ${m[1]} ${m[2]}%`,
    },
    {
      regex: /^([\d.]+)s\s*·\s*(\d+)\s+windows$/i,
      replace: (m) => `sek ${m[1]} · madirisha ${m[2]}`,
    },
    {
      regex: /^([\d.]+)s\s*·\s*(\d+)\s+windows\s*@\s*(\d+)\s*Hz$/i,
      replace: (m) => `sek ${m[1]} · madirisha ${m[2]} @ ${m[3]} Hz`,
    },
    {
      regex: /^(\d+)\s+toot\s*·\s*(\d+)\s+quack\s*·\s*(\d+)%$/i,
      replace: (m) => `milio ya toot ${m[1]} · quack ${m[2]} · ${m[3]}%`,
    },
    {
      regex: /^Live Quality Coach:\s*(.+)$/i,
      replace: (m) => `Mwelekezi Mubashara wa Ubora wa Sauti: ${m[1]}`,
    },
    {
      regex: /^Ground-truth label \((.+)\) saved with this clip's 13-D acoustic feature vector\.$/i,
      replace: (m) => `Lebo ya uthibitisho halisi (${m[1]}) imehifadhiwa pamoja na sifa 13 za sauti ya rekodi hii.`,
    },
    {
      regex: /^(\d+)\s+sibling hive\(s\)\s+scanned in the last 24h \((\d+)\s+alert\(s\)\)\.$/i,
      replace: (m) => `Mizinga jirani ${m[1]} ilichambuliwa katika saa 24 zilizopita (tahadhari ${m[2]}).`,
    },
    {
      regex: /^Isolated colony event:\s*(\d+)\s+sibling hive\(s\)\s+scanned within 24h tested Healthy\s*[—-]\s*issue is likely internal to (.+)\.$/i,
      replace: (m) =>
        `Tukio la mzinga mmoja pekee: mizinga jirani ${m[1]} iliyochambuliwa ndani ya saa 24 ina afya njema — tatizo pengine liko ndani ya ${m[2]}.`,
    },
    {
      regex: /^Apiary-wide anomaly:\s*(\d+)\/(\d+)\s+sibling hives also showed acoustic alerts in the last 24h\s*[—-]\s*suspect environmental stressor \(heat, safari ants, robbing, wind, or nearby pesticide drift\)\.$/i,
      replace: (m) =>
        `Hali isiyo ya kawaida kwa shamba zima: mizinga jirani ${m[1]}/${m[2]} pia ilionyesha tahadhari za sauti ndani ya saa 24 — shuku sababu ya mazingira (joto kali, siafu, wizi wa asali, upepo, au viuatilifu vya karibu).`,
    },

    // ── VarroaSimulator.tsx & varroaBiophysics.ts dynamic patterns ────────
    {
      regex: /^Highest Mite Level \((\d+)d\)$/i,
      replace: (m) => `Kiwango cha Juu Zaidi cha Kupe (siku ${m[1]})`,
    },
    {
      regex: /^(\d+)\s+on bees\s*·\s*(\d+)\s+in brood$/i,
      replace: (m) => `${m[1]} juu ya nyuki · ${m[2]} ndani ya kizazi`,
    },
    {
      regex: /^Needs treatment by Day (\d+)$/i,
      replace: (m) => `Inahitaji tiba ifikapo Siku ya ${m[1]}`,
    },
    {
      regex: /^At Risk \(Day (\d+)\)$/i,
      replace: (m) => `Hatarini (Siku ya ${m[1]})`,
    },
    {
      regex: /^Wing virus risk (\d+)%\s*·\s*([\d,]+)\s+bees$/i,
      replace: (m) => `Hatari ya virusi vya mabawa ${m[1]}% · nyuki ${m[2]}`,
    },
    {
      regex: /^Treatments \((\d+)\)$/i,
      replace: (m) => `Tiba (${m[1]})`,
    },
    {
      regex: /^Mites Counted \((\d+)\s*=\s*([\d.]+)%\s+level\)$/i,
      replace: (m) => `Kupe Waliohesabiwa (${m[1]} = kiwango cha ${m[2]}%)`,
    },
    {
      regex: /^([\d.]+)\s+mites\/d$/i,
      replace: (m) => `kupe ${m[1]}/siku`,
    },
    {
      regex: /^Collapse Day (\d+)$/i,
      replace: (m) => `Kundi Linaanguka Siku ya ${m[1]}`,
    },
    {
      regex: /^Loaded "(.+)" into simulator$/i,
      replace: (m) => `Mkakati "${m[1]}" umepakiwa kwenye kiigaji`,
    },
    {
      regex: /^Ambient ([\d.]+)°C exceeds (.+) ceiling \(([\d.]+)°C\)\s*[—-]\s*high risk of queen loss & brood kill\.$/i,
      replace: (m) =>
        `Halijoto ya mazingira ${m[1]}°C imezidi kikomo cha ${m[2]} (${m[3]}°C) — hatari kubwa ya kumpoteza malkia na kuua kizazi.`,
    },
    {
      regex: /^Ambient ([\d.]+)°C is below (.+) effective minimum \(([\d.]+)°C\)\.$/i,
      replace: (m) => `Halijoto ya mazingira ${m[1]}°C iko chini ya kiwango cha chini cha ufanisi cha ${m[2]} (${m[3]}°C).`,
    },
    {
      regex: /^(.+) is NOT honey-super safe\s*[—-]\s*remove harvest supers before Day (\d+) to avoid honey residue\/taint\.$/i,
      replace: (m) =>
        `${m[1]} SI salama na masanduku ya asali — ondoa masanduku ya mavuno kabla ya Siku ya ${m[2]} kuepuka mabaki au kuharibu ladha ya asali.`,
    },
    {
      regex: /^Single (.+) on Day (\d+) cannot penetrate capped brood \(~(\d+)% of mites sealed\)\. Switch to OA Vapor 3× or pair with a brood break\.$/i,
      replace: (m) =>
        `Dozi moja ya ${m[1]} Siku ya ${m[2]} haiwezi kupenya kizazi kilichofunikwa (~${m[3]}% ya kupe wamejificha ndani). Badili kwenda Mvuke wa Oksaliki 3× au changanya na mapumziko ya kizazi.`,
    },

    // ── HiveHealthDashboard.tsx dynamic patterns ──────────────────────────
    {
      regex: /^Owner:\s*(.+)$/i,
      replace: (m) => `Mmiliki: ${m[1]}`,
    },
    {
      regex: /^Live GPS Synced\s*·\s*(.+)$/i,
      replace: (m) => `GPS Mubashara Imesawazishwa · ${m[1]}`,
    },
    {
      regex: /^Serial:\s*(.+)$/i,
      replace: (m) => `Namba ya Kihisi: ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+logged by owner$/i,
      replace: (m) => `${m[1]} zimerekodiwa na mmiliki`,
    },
    {
      regex: /^(\d+)\s+archived$/i,
      replace: (m) => `${m[1]} zimehifadhiwa`,
    },
    {
      regex: /^(\d+)\s+recorded$/i,
      replace: (m) => `${m[1]} zimerekodiwa`,
    },
    {
      regex: /^(\d+)\s+Mites$/i,
      replace: (m) => `Kupe ${m[1]}`,
    },
    {
      regex: /^(\d+)\s+Sighted$/i,
      replace: (m) => `${m[1]} Wameonekana`,
    },
    {
      regex: /^(\d+)\s+Hornets Detected$/i,
      replace: (m) => `Dondora ${m[1]} Wamegunduliwa`,
    },
    {
      regex: /^(\d+)%\s+Health$/i,
      replace: (m) => `Afya ${m[1]}%`,
    },
    {
      regex: /^Updated\s+(.+)$/i,
      replace: (m) => `Imesasishwa ${m[1]}`,
    },
    {
      regex: /^Outdoor atmospheric conditions across (.+)\s*•\s*Verified live weather feed$/i,
      replace: (m) => `Hali ya hewa ya nje katika ${m[1]} • Taarifa mubashara iliyothibitishwa`,
    },
    {
      regex: /^Apiary synced to live GPS:\s*(.+)$/i,
      replace: (m) => `Shamba la nyuki limesawazishwa na GPS mubashara: ${m[1]}`,
    },
    {
      regex: /^Logged (.+) assessment for (.+)$/i,
      replace: (m) => `Tathmini ya ${m[1]} imerekodiwa kwa ${m[2]}`,
    },
    {
      regex: /^Unpaired VitalSensor from (.+)$/i,
      replace: (m) => `Kihisi cha VitalSensor kimetenganishwa na ${m[1]}`,
    },
    {
      regex: /^VitalSensor (.+) paired to (.+)$/i,
      replace: (m) => `VitalSensor ${m[1]} imeoanishwa na ${m[2]}`,
    },
    {
      regex: /^Scanned VitalSensor code:\s*(.+)$/i,
      replace: (m) => `Msimbo wa VitalSensor umechanganuliwa: ${m[1]}`,
    },
    {
      regex: /^Valid sensor format recognized \((.+)\)\. Ready to mount\.$/i,
      replace: (m) => `Muundo halali wa kihisi umetambuliwa (${m[1]}). Tayari kufungwa mzingani.`,
    },
    {
      regex: /^Colony health evaluated as (.+)$/i,
      replace: (m) => `Afya ya kundi imetathminiwa kuwa ${m[1]}`,
    },
    {
      regex: /^(.+)\s*•\s*\[Sensor Active\]$/i,
      replace: (m) => `${m[1]} • [Kihisi Kinafanya Kazi]`,
    },
    {
      regex: /^(.+)\s*•\s*\[Manual \/ 0 Sensors\]$/i,
      replace: (m) => `${m[1]} • [Kwa Mkono / Vihisi 0]`,
    },
    {
      regex: /^(.+)\s+\(Currently (.+)\)$/i,
      replace: (m) => `${m[1]} (Kwa sasa ${m[2]})`,
    },
    {
      regex: /^(.+)\s+\(Unpaired\)$/i,
      replace: (m) => `${m[1]} (Haijaoanishwa)`,
    },

    // ── AlertsPage.tsx dynamic patterns ───────────────────────────────────
    {
      regex: /^Active rules \((\d+)\)$/i,
      replace: (m) => `Kanuni zinazofanya kazi (${m[1]})`,
    },
    {
      regex: /^Recent events \((\d+)\)$/i,
      replace: (m) => `Matukio ya hivi karibuni (${m[1]})`,
    },
    {
      regex: /^(\d+)h window$/i,
      replace: (m) => `dirisha la saa ${m[1]}`,
    },

    // ── BeeDiseasesPage.tsx dynamic patterns ──────────────────────────────
    {
      regex: /^(\d+)\s+diseases\s*·\s*CRUD \+ CSV\s*·\s*per-device \+ global defaults$/i,
      replace: (m) => `Magonjwa ${m[1]} · Hariri + CSV · data ya kifaa na msingi wa mfumo`,
    },
    {
      regex: /^Exported (\d+)$/i,
      replace: (m) => `Zimehamishwa ${m[1]}`,
    },
    {
      regex: /^Imported (\d+) diseases$/i,
      replace: (m) => `Magonjwa ${m[1]} yameingizwa`,
    },
    {
      regex: /^Delete "(.+)"\?$/i,
      replace: (m) => `Futa "${m[1]}"?`,
    },
    {
      regex: /^Are you sure you want to remove the record for "(.+)"\?$/i,
      replace: (m) => `Una uhakika unataka kuondoa kumbukumbu ya "${m[1]}"?`,
    },

    // ── SyncTimeline.tsx dynamic patterns ─────────────────────────────────
    {
      regex: /^Failures \((\d+)\)$/i,
      replace: (m) => `Zilizoshindwa (${m[1]})`,
    },
    {
      regex: /^Inspection\s*[—-]\s*(.+)$/i,
      replace: (m) => `Ukaguzi — ${m[1]}`,
    },
    {
      regex: /^Acoustic audit\s*[—-]\s*(\d+)%\s+confidence$/i,
      replace: (m) => `Uchambuzi wa sauti — uhakika ${m[1]}%`,
    },
    {
      regex: /^(\d+)\/(\d+)\s+record\(s\)\s+re-synced$/i,
      replace: (m) => `Kumbukumbu ${m[1]}/${m[2]} zimesawazishwa tena`,
    },
  ],
};
